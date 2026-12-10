"""Upload a CSV to ERP and exercise identification through the real n8n webhook."""
import base64
import csv
import hashlib
import io
import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import API
from quality.catalog import synthetic_isbn, clone_bibliography

pytestmark = [pytest.mark.integration, pytest.mark.erp, pytest.mark.orchestration,
              pytest.mark.services('directus','akeneo','onix-sync','medusa','erpnext','n8n','storefront')]


def test_csv_intake_routes_and_retries_through_real_n8n_and_erp(erp, directus, akeneo, onix_sync, source_books, store, medusa, fixture, wait_for):
    def provider_diagnostic(response, **_):
        if response.status_code >= 500:
            from urllib.parse import urlsplit
            try:
                errors = [{key: error.get('extensions', {}).get(key) for key in ('code', 'service', 'reason')}
                          for error in response.json().get('errors', [])]
            except (ValueError, AttributeError, TypeError):
                errors = [{'body_format': 'non-json'}]
            print(json.dumps({'provider': 'directus', 'method': response.request.method,
                'path': urlsplit(response.url).path, 'status': response.status_code, 'errors': errors}), flush=True)
        return response
    # Observe real failures without replaying writes, changing limits or hiding errors.
    directus.session.hooks['response'].append(provider_diagnostic)
    label = 'QUALITY INTAKE EDITORIAL'
    isbn = synthetic_isbn(901760001)
    existing = erp.json('/api/resource/Celesa Publisher', params={'filters':json.dumps({'name':label})})['data']
    if not existing:
        erp.json('/api/resource/Celesa Publisher', method='POST', json={
            'publisher_name':label, 'destinations':[{'bookstore_id':'literaria'}, {'bookstore_id':'filosofica'}]})
    stream = io.StringIO(newline='')
    header = ['EAN','DESCRIPCION','AUTOR','EDITORIAL','PRECIO NETO','PRECIO S/IVA','COLECCION','MATERIA','IDIOMA','FECHA_EDICION','REFERENCIA_EDI','PAGINAS','ENCUADERNACION']
    writer = csv.writer(stream, delimiter=';')
    writer.writerow(header)
    writer.writerow([isbn,'Niñez: primera carga controlada','PIÑERO, ANTONIO',label,'10,00','20,00','','','', '', '', '100','Rústica'])
    data = stream.getvalue().encode('cp1252')
    receipt = erp.json('/api/resource/Celesa Receipt',method='POST',json={})['data']['name']
    uploaded = erp.json('/api/method/upload_file',method='POST',
        data={'doctype':'Celesa Receipt','docname':receipt,'is_private':'1'},
        files={'file':('editorial.csv',data,'text/csv')})['message']
    erp.json('/api/resource/Celesa Receipt/'+receipt,method='PUT',json={'source_file':uploaded['file_url']})
    webhook = API('http://n8n:5678',headers={'Authorization':'Bearer quality-celesa-local-only'})
    payload = {'receipt':receipt,'sha256':hashlib.sha256(data).hexdigest(),
               'csv_base64':base64.b64encode(data).decode()}
    # The persistent dispatch sets the immutable original hash before notifying n8n.
    def identified(row):
        assert row['data'].get('source_hash') == payload['sha256'], row['data']
    wait_for(lambda:erp.json('/api/resource/Celesa Receipt/'+receipt), identified, timeout=180)
    def authenticated_endpoint(response):
        assert response.status_code in (401,403), response.status_code
    wait_for(lambda:API('http://n8n:5678').session.post(webhook.url+'/webhook/celesa-intake-v1',json=payload),authenticated_endpoint,timeout=90)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _:webhook.json('/webhook/celesa-intake-v1',method='POST',expected=202,json=payload),range(2)))
    assert all(response for response in responses)

    def observe():
        return erp.json('/api/resource/Celesa Receipt/'+receipt)
    def complete(response):
        assert response['data']['status'] == 'Aplicado', response
    applied = wait_for(observe, complete, timeout=180)
    rows = json.loads(applied['data']['result_json'])['batches']
    assert {r['bookstore_id'] for r in rows} == {'literaria','filosofica'}
    assert len({r['import'] for r in rows}) == 2
    for row in rows:
        batch = erp.json('/api/resource/Celesa Import/'+row['import'])['data']
        assert not batch['complete_catalog'] and not batch['activate_commerce']
        assert batch['status'] == 'Importado'
    # Duplicate delivery after success reuses the exact native batches.
    webhook.json('/webhook/celesa-intake-v1',method='POST',expected=202,json=payload)
    assert json.loads(observe()['data']['result_json'])['batches'] == rows
    for store_id, code in [('literaria',isbn),('filosofica','filosofica-'+isbn)]:
        item = erp.json('/api/resource/Item/'+code)['data']
        assert item['custom_bookstore_id'] == store_id

    # The native commerce outbox must request bibliography for a new ISBN.
    # A queued request is distinct from the controlled completed-book case below.
    def pending_case(code, publisher, title, imports):
        def matches(response):
            pending=response['data']
            assert len(pending)==1,pending
            row=pending[0]
            assert row['isbn13']==code and row['publisher']==publisher,row
            assert row['source_title']==title and row['extraction_status']=='pending',row
            assert row['erp_import'] in imports,row
            assert row['source_metadata']['EAN']==code,row
            assert row['source_metadata']['EDITORIAL']==publisher,row
            assert row['source_metadata']['ENCUADERNACION']=='Rústica',row
            if code == isbn:
                assert row['source_metadata']['AUTOR']=='PIÑERO, ANTONIO',row
        return wait_for(lambda:directus.json('/items/pending_books',params={
            'filter[isbn13][_eq]':code,'limit':2}),matches,timeout=180)['data'][0]
    pending=pending_case(isbn,label,'Niñez: primera carga controlada',{row['import'] for row in rows})
    # Two destination offers retain one bibliographic request by ISBN.
    assert pending['erp_item_code'] in {isbn,'filosofica-'+isbn}

    def upload_again(content, private='1'):
        name = erp.json('/api/resource/Celesa Receipt',method='POST',json={})['data']['name']
        file = erp.json('/api/method/upload_file',method='POST',
            data={'doctype':'Celesa Receipt','docname':name,'is_private':private},
            files={'file':('editorial.csv',content,'text/csv')})['message']
        erp.json('/api/resource/Celesa Receipt/'+name,method='PUT',json={'source_file':file['file_url']})
        return name

    def await_receipt(name, state):
        def check(response):
            assert response['data']['status'] == state, response['data']
        return wait_for(lambda:erp.json('/api/resource/Celesa Receipt/'+name),check,timeout=180)['data']

    # Unknown publishers and invalid ISBNs are held before creating any batch.
    before = erp.json('/api/resource/Celesa Import',params={'limit_page_length':1000})['data']
    for bad in [data.replace(label.encode(),b'QUALITY UNKNOWN EDITORIAL'), data.replace(isbn.encode(),b'123'),
                data.replace(isbn.encode(),b'<img/src=x>')]:
        held=await_receipt(upload_again(bad),'Bloqueado')
        assert held.get('last_error')
    invalid_receipt=held['name']
    public_file=await_receipt(upload_again(data,private='0'),'Bloqueado')
    assert 'privado' in public_file['last_error'],public_file
    invalid_policy='QUALITY INVALID POLICY'
    exists=erp.json('/api/resource/Celesa Publisher',params={'filters':json.dumps({'name':invalid_policy})})['data']
    if not exists:
        erp.json('/api/resource/Celesa Publisher',method='POST',json={'publisher_name':invalid_policy,
            'destinations':[{'bookstore_id':'literaria','activate_commerce':1}]})
    rejected=await_receipt(upload_again(data.replace(label.encode(),invalid_policy.encode())),'Bloqueado')
    assert 'confirma' in rejected['last_error'], rejected
    after = erp.json('/api/resource/Celesa Import',params={'limit_page_length':1000})['data']
    assert {r['name'] for r in after} == {r['name'] for r in before}

    # A later catalogue withdraws absent Celesa offers and preserves curated metadata.
    erp.json('/api/resource/Item/'+isbn,method='PUT',json={'item_name':'Título curado de QA'})
    old_offer=erp.json('/api/resource/Book Supplier Offer/CELESA-'+isbn)['data']
    other_isbn=synthetic_isbn(901760002)
    partial=data.replace(isbn.encode(),other_isbn.encode())
    await_receipt(upload_again(partial),'Aplicado')
    retained=erp.json('/api/resource/Book Supplier Offer/CELESA-'+isbn)['data']
    assert old_offer['availability'] == 'Disponible'
    assert retained['availability'] == 'No disponible'
    assert retained['last_import'] == old_offer['last_import']
    changed=data.replace('Niñez: primera carga controlada'.encode('cp1252'),b'Titulo desde proveedor')
    await_receipt(upload_again(changed),'Aplicado')
    assert erp.json('/api/resource/Item/'+isbn)['data']['item_name']=='Título curado de QA'

    # Establish both offers as available before testing a new withdrawal. The
    # earlier full catalogues have already withdrawn each other's omissions.
    both=data+partial.split(b'\r\n',1)[1]
    await_receipt(upload_again(both),'Aplicado')
    assert erp.json('/api/resource/Book Supplier Offer/CELESA-'+other_isbn)['data']['availability']=='Disponible'

    # Data errors are isolated, including ISBNs and quoted physical line numbers.
    # A valid ISBN rejected for price remains present and must not be withdrawn.
    accepted_isbn=synthetic_isbn(901760004)
    mixed_rows=io.StringIO(newline='');csv_rows=csv.writer(mixed_rows,delimiter=';')
    csv_rows.writerow(header)
    csv_rows.writerow([accepted_isbn,'Válido con salto\nde línea','Autor QA',label,'10,00','20,00','','','','','','100','Rústica'])
    csv_rows.writerow(['<img/src=x>','ISBN incorrecto','Autor QA',label,'10,00','20,00','','','','','','100','Rústica'])
    csv_rows.writerow([isbn,'Precio incorrecto','Autor QA',label,'precio-invalido','20,00','','','','','','100','Rústica'])
    mixed_content=mixed_rows.getvalue().encode('cp1252')
    mixed_applied=await_receipt(upload_again(mixed_content),'Aplicado')
    mixed_report=json.loads(mixed_applied['result_json'])
    assert mixed_report['counts']=={'received_rows':3,'valid_rows':1,'rejected_rows':2}
    assert mixed_report['issues'][0]['line']==4
    assert mixed_report['issues'][0]['isbn_original']=='<img/src=x>'
    assert {r['isbn'] for r in mixed_report['withdrawals']}=={other_isbn}
    assert erp.json('/api/resource/Book Supplier Offer/CELESA-'+isbn)['data']['availability']=='Disponible'
    assert erp.json('/api/resource/Item/'+accepted_isbn)['data']['custom_bookstore_id']=='literaria'
    for row in mixed_report['batches']:
        native=erp.json('/api/resource/Celesa Import/'+row['import'])['data']
        assert native['valid_rows']==1 and native['error_rows']==0
    # The original immutable hash is retained, and a duplicate upload reuses batches
    # without repeating a previous availability snapshot against newer offers.
    repeated=await_receipt(upload_again(mixed_content),'Aplicado')
    repeated_report=json.loads(repeated['result_json'])
    assert repeated['source_hash']==hashlib.sha256(mixed_content).hexdigest()
    assert repeated_report['batches']==mixed_report['batches']
    assert repeated_report['availability_reused_from']==mixed_applied['name']
    assert repeated_report['withdrawn_offers']==0
    mixed_error_receipt=mixed_applied['name']
    # Refreshing an already-applied receipt is read-only even after a later
    # catalogue added another offer. It must not replay the older withdrawals.
    old=erp.json('/api/method/bookstore_imports.celesa_intake.process_receipt',method='POST',json={
        'name':receipt,'publishers':[label],'sha256':hashlib.sha256(data).hexdigest()})['message']
    assert old['status']=='Aplicado'
    assert erp.json('/api/resource/Book Supplier Offer/CELESA-'+accepted_isbn)['data']['availability']=='Disponible'

    # A mixed file is routed by the ERP publisher table, including a verified alias.
    second_label='QUALITY SECOND EDITORIAL'
    found=erp.json('/api/resource/Celesa Publisher',params={'filters':json.dumps({'name':second_label})})['data']
    if not found:
        erp.json('/api/resource/Celesa Publisher',method='POST',json={'publisher_name':second_label,
            'aliases':'Quality Second Alias','destinations':[{'bookstore_id':'literaria'}]})
    second_isbn=synthetic_isbn(901760003)
    mixed=io.StringIO(newline='');mixed.write(data.decode('cp1252'))
    csv.writer(mixed,delimiter=';').writerow([second_isbn,'Segunda editorial','Autor QA','Quality Second Alias','10,00','20,00','','','','','','100','Rústica'])
    mixed_result=json.loads(await_receipt(upload_again(mixed.getvalue().encode('cp1252')),'Aplicado')['result_json'])
    assert {(r['publisher'],r['bookstore_id']) for r in mixed_result['batches']}=={
        (label,'literaria'),(label,'filosofica'),(second_label,'literaria')}
    pending_case(second_isbn,'Quality Second Alias','Segunda editorial',
                 {row['import'] for row in mixed_result['batches'] if row['publisher']==second_label})
    erp.json('/api/resource/Celesa Publisher/'+second_label,method='PUT',json={'destinations':[]})
    missing=await_receipt(upload_again(data.replace(label.encode(),second_label.encode())),'Bloqueado')
    assert 'librerías' in missing['last_error']
    erp.json('/api/resource/Celesa Publisher/'+second_label,method='PUT',json={'destinations':[{'bookstore_id':'literaria'}]})

    # Controlled bibliography is prepared through the real catalog API. The CSV
    # then supplies the commercial data; no call to Medusa creates the product.
    public_isbn=synthetic_isbn(int(time.time()*1000)%10**9)
    public_title='Primera carga pública '+public_isbn
    book=directus.json('/items/books',method='POST',json={'identity_key':'QUALITY-'+public_isbn,
        'record_reference':public_isbn,'isbn13':public_isbn,'catalog_status':'draft'})['data']
    clone_bibliography(directus,source_books[0]['id'],book['id'],public_isbn,public_title)
    directus.json('/items/pending_books',method='POST',json={'isbn13':public_isbn,'publisher':'QUALITY PUBLIC EDITORIAL',
        'book_id':book['id'],'extraction_status':'completed','source_title':public_title,
        'result_message':'Bibliografía sintética controlada preparada para el gate; no es extracción de una web real.'})
    onix_sync.json('/sync/products',method='POST',json={'isbns':[public_isbn]})
    assert akeneo.json('/api/rest/v1/products/'+public_isbn)['enabled'] is True
    public_label='QUALITY PUBLIC EDITORIAL'
    public_config={'publisher_name':public_label,'destinations':[{'bookstore_id':'literaria','confirm_availability':1,
        'activate_commerce':1,'use_catalog_pvp':1,'lead_days':15,'apply_costs':1,
        'default_import_eur':0,'default_import_cop':5000}]}
    known=erp.json('/api/resource/Celesa Publisher',params={'filters':json.dumps({'name':public_label})})['data']
    if known:
        erp.json('/api/resource/Celesa Publisher/'+public_label,method='PUT',json=public_config)
    else:
        erp.json('/api/resource/Celesa Publisher',method='POST',json=public_config)
    public_csv=data.replace(isbn.encode(),public_isbn.encode()).replace(label.encode(),public_label.encode())
    public_receipt=upload_again(public_csv)
    await_receipt(public_receipt,'Aplicado')
    def verified(response):
        result=json.loads(response['data']['result_json'])
        verification=result.get('verification',{})
        assert verification.get('status')=='confirmed', result
        assert len(verification['reports'])==1
        assert set(verification['reports'][0]['stages'].values())=={'confirmed'}
    verified_result=wait_for(lambda:erp.json('/api/resource/Celesa Receipt/'+public_receipt),verified,timeout=420)
    proof=json.loads(verified_result['data']['result_json'])
    expected=proof['verification_cases'][0]['expected_price_cop']
    assert expected>5000
    public=store.json('/store/products',params={'q':public_isbn,'region_id':fixture['region_id'],
        'fields':'id,handle,title,*variants,*variants.calculated_price'})['products']
    product=next(p for p in public if any(v['sku']==public_isbn for v in p['variants']))
    assert product['title']==public_title
    # Repricing an existing book must wait for the new source calculation, not
    # acknowledge the old Item Price / old storefront while the worker converges.
    repriced_receipt=upload_again(public_csv.replace(b'20,00',b'22,00'))
    repriced=await_receipt(repriced_receipt,'Aplicado')
    new_price=json.loads(repriced['result_json'])['verification_cases'][0]['expected_price_cop']
    assert new_price>expected
    updated=wait_for(lambda:erp.json('/api/resource/Celesa Receipt/'+repriced_receipt),verified,timeout=420)
    assert json.loads(updated['data']['result_json'])['verification_cases'][0]['expected_price_cop']==new_price
    assert_browser_flow(product['handle'],public_title,public_isbn,repriced_receipt,mixed_error_receipt,new_price)
    # Withdraw the previously public Celesa variant through a later original.
    next_isbn=synthetic_isbn(901760005)
    withdrawal=await_receipt(upload_again(public_csv.replace(b'20,00',b'22,00').replace(public_isbn.encode(),next_isbn.encode())),'Aplicado')
    withdrawal_report=json.loads(withdrawal['result_json'])
    assert public_isbn in {r['isbn'] for r in withdrawal_report['withdrawals']}
    assert erp.json('/api/resource/Book Supplier Offer/CELESA-'+public_isbn)['data']['availability']=='No disponible'
    # A Celesa-only book without availability becomes draft under the existing
    # publication policy. Prove that its original product/variant survives with
    # no backorder and zero stock; a public-only query cannot inspect that draft.
    def unavailable(response):
        persisted=response['product']
        assert persisted['id']==product['id'] and persisted['title']==public_title
        assert persisted['status']=='draft',persisted
        assert persisted['metadata']['catalog_sync_status']=='awaiting_availability'
        matches=[v for v in persisted['variants'] if v.get('sku')==public_isbn]
        assert len(matches)==1,persisted
        variant=matches[0]
        assert variant['allow_backorder'] is False and variant['manage_inventory'] is True,variant
        links=variant['inventory_items']
        assert len(links)==1,links
        inventory=medusa.json('/admin/inventory-items/'+links[0]['inventory_item_id'])['inventory_item']
        assert inventory['metadata']['erpnext_supplier_available'] is False,inventory
        levels=medusa.json('/admin/inventory-items/'+inventory['id']+'/location-levels')['inventory_levels']
        assert levels and all(level['stocked_quantity']==0 for level in levels),levels
    wait_for(lambda:medusa.json('/admin/products/'+product['id'],params={
        'fields':'id,title,status,metadata,*variants,*variants.inventory_items'}),unavailable,timeout=180)
    public_after=store.json('/store/products',params={'q':public_isbn,'fields':'id,*variants'})
    assert not any(v.get('sku')==public_isbn for p in public_after['products'] for v in p['variants']),public_after



def assert_browser_flow(handle,title,isbn,receipt,invalid_receipt=None,price_cop=None):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(args=['--no-sandbox'])
        try:
            context=browser.new_context(ignore_https_errors=True,locale='es-CO')
            page=context.new_page()
            errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.goto('https://storefront-tls:8443/co/producto/'+handle)
            from playwright.sync_api import expect
            expect(page.get_by_role('heading',level=1)).to_have_text(title,timeout=15000)
            expect(page.locator('body')).to_contain_text(isbn)
            expect(page.locator('body')).to_contain_text('15 días hábiles')
            if price_cop:
                expect(page.locator('body')).to_contain_text(f'{price_cop:,.0f}'.replace(',','.'))
            page.screenshot(path='.local-quality/reports/celesa-first-public.png',full_page=True)
            # Native Desk exposes one attachment field; editorial and destination policy
            # are stored in their own configuration, never required on the receipt.
            assert page.request.post('http://erpnext:8080/api/method/login',headers={'Host':'frontend'},
                form={'usr':'Administrator','pwd':'Quality-ERPNext-local-2026!'}).ok
            page.goto('http://erpnext:8080/desk/celesa-receipt/'+receipt)
            expect(page.locator('[data-fieldname="source_file"]').first).to_be_visible(timeout=30000)
            expect(page.get_by_text('Adjunta el CSV de Celesa y guarda.',exact=False)).to_be_visible()
            expect(page.locator('[data-fieldname="summary"]')).to_contain_text('Verificación confirmada (muestra)')
            assert not page.locator('[data-fieldname="bookstore_id"]').count()
            assert not page.locator('[data-fieldname="catalog_publisher"]').count()
            page.screenshot(path='.local-quality/reports/celesa-receipt.png',full_page=True)
            if invalid_receipt:
                page.goto('http://erpnext:8080/desk/celesa-receipt/'+invalid_receipt)
                summary=page.locator('[data-fieldname="summary"]')
                expect(summary).to_contain_text('<img/src=x>')
                expect(summary).to_contain_text('Rechazadas: 2')
                expect(summary).to_contain_text('Filas rechazadas (no aplicadas)')
                assert not summary.locator('img').count()
            assert not errors, errors
        finally:
            browser.close()

import datetime,json,time
from pathlib import Path
from urllib.parse import urljoin
import pytest
from quality.catalog import synthetic_isbn,clone_bibliography

pytestmark=[pytest.mark.integration,pytest.mark.erp]



def verify_expired_commerce_session(directus):
    """Use the production client against real Directus, with an expired QA JWT.

    The signing secret is only the disposable Compose fixture. Nothing is mocked
    and this function cannot use a production origin or credentials.
    """
    import base64, hashlib, hmac, sys
    from urllib.error import HTTPError
    from urllib.request import Request, urlopen
    from conftest import ROOT
    assert directus.url == 'http://directus:8055'
    scripts = str(ROOT / 'apps/inventario/scripts')
    if scripts not in sys.path: sys.path.insert(0, scripts)
    from commerce_api import API
    client = API(directus.url)
    client.login('/auth/login', 'admin@example.com', 'Quality-Directus-local-2026!')
    header, encoded, signature = client.token.split('.')
    signing_key = b'quality-directus-secret-local-only'
    encode = lambda data: base64.urlsafe_b64encode(data).decode().rstrip('=')
    assert hmac.compare_digest(signature, encode(hmac.digest(signing_key, (header+'.'+encoded).encode(), hashlib.sha256)))
    claims = json.loads(base64.urlsafe_b64decode(encoded+'==='))
    claims.update(iat=int(time.time())-120, exp=int(time.time())-60)
    encoded = encode(json.dumps(claims,separators=(',',':')).encode())
    expired = header+'.'+encoded+'.'+encode(hmac.digest(signing_key,(header+'.'+encoded).encode(),hashlib.sha256))
    path = '/items/books?limit=1&fields=id'
    try:
        with urlopen(Request(directus.url+path,headers={'Authorization':'Bearer '+expired}),timeout=40):
            raise AssertionError('Directus accepted an expired token')
    except HTTPError as error:
        assert error.code == 401
        assert json.loads(error.read())['errors'][0]['extensions']['code'] == 'TOKEN_EXPIRED'
    client.token = expired
    heartbeats = []
    client.heartbeat = lambda: heartbeats.append(True)
    assert client.call(path)['data']
    assert client.token != expired
    assert len(heartbeats) == 3, 'Lease must renew before rejected request, login and replay'


def list_erp(erp,doctype,filters,fields):
    return erp.json('/api/resource/'+doctype,params={'filters':json.dumps(filters),'fields':json.dumps(fields),'limit_page_length':100})['data']


@pytest.mark.services('erpnext','directus','medusa')
def test_erp_native_item_creates_one_pending_book_and_inventory_without_inventing_bibliography(erp,directus,medusa,wait_for):
    verify_expired_commerce_session(directus)
    isbn=synthetic_isbn(int(time.time()*1000)%10**9)
    code='QUALITY-ERP-'+isbn
    erp.json('/api/resource/Item',method='POST',json={'item_code':code,'item_name':code,'item_group':'Pruebas Contrato','stock_uom':'Nos','is_stock_item':1,'custom_commerce_enabled':1,'custom_commerce_isbn':isbn,'custom_commerce_mode':'stock'})
    try:
        def pending(result):
            assert len(result['data'])==1
            assert result['data'][0]['catalog_status']=='draft' and not result['data'][0]['title']
        result=wait_for(lambda:directus.json('/items/books',params={'filter[isbn13][_eq]':isbn}),pending,timeout=120)
        identifier=result['data'][0]['id']
        def placeholder(result):
            assert len(result['products'])==1 and result['products'][0]['status']=='draft'
        product=wait_for(lambda:medusa.json('/admin/products',params={'handle':isbn}),placeholder,timeout=120)['products'][0]
        erp.json('/api/resource/Item/'+code,method='PUT',json={'description':'Reintento del mismo dato'})
        wait_for(lambda:directus.json('/items/books',params={'filter[isbn13][_eq]':isbn}),lambda r:None if len(r['data'])==1 and r['data'][0]['id']==identifier else (_ for _ in ()).throw(AssertionError()))
        assert medusa.json('/admin/products',params={'handle':isbn})['products'][0]['id']==product['id']
    finally:erp.json('/api/resource/Item/'+code,method='PUT',json={'custom_commerce_enabled':0,'disabled':1})


@pytest.mark.catalog
@pytest.mark.orchestration
@pytest.mark.services('erpnext','directus','n8n','akeneo','onix-sync','medusa')
def test_erp_prices_and_inventory_reach_both_bookstores_through_n8n(
        erp, directus, akeneo, onix_sync, medusa, store, fixture, source_books, wait_for):
    from conftest import API, STATE
    from quality.extras import ERP_INVENTORY_QA_TOKEN
    from test_local_journey import apply_local_import

    hook = '/webhook/erpnext-book-inventory-v1'
    anonymous = API('http://n8n:5678')
    relay = API(anonymous.url, ERP_INVENTORY_QA_TOKEN)
    anonymous_reply = anonymous.session.post(anonymous.url + hook, json={}, timeout=10)
    assert anonymous_reply.status_code in (401, 403)
    for wrong in (
        {'bookstore_id': 'segundazo-libros', 'snapshot_kind': 'standard', 'snapshot': {}},
        {'bookstore_id': 'filosofica', 'snapshot_kind': 'local', 'snapshot': {}},
        {'bookstore_id': 'literaria', 'snapshot_kind': 'standard',
         'snapshot': {'bookstore_id': 'filosofica', 'book_condition': 'new'}},
    ):
        relay.request(hook, method='POST', expected=422, json=wrong)

    filos_config = json.loads((STATE/'erp-inventory-public-fixture.json').read_text())
    filosofica = API('http://medusa:9000', headers={'x-publishable-api-key': filos_config['filosofica_publishable_key']})
    warehouse = 'Pruebas Contrato - PIL'
    company = 'Pruebas Integracion Libreria'
    today = datetime.date.today().isoformat()
    seed = time.time_ns() % 10**9
    books = []

    def erp_create(doctype, body):
        return erp.json('/api/resource/' + doctype, method='POST', json=body)['data']

    def erp_submit(doc):
        return erp.json('/api/method/frappe.client.submit', method='POST', json={'doc': doc})['message']

    def products(book, status='published'):
        rows = medusa.json('/admin/products', params={
            'handle': book['sku'], 'fields': 'id,status,metadata,*variants,*sales_channels',
        })['products']
        assert len(rows) == 1 and rows[0]['status'] == status, rows
        return rows[0]

    def public(api, product_id):
        return api.json('/store/products/' + product_id, params={
            'region_id': fixture['region_id'],
            'fields': 'id,*variants,*variants.calculated_price,+variants.inventory_quantity,+variants.metadata',
        })['product']

    def check_offer(row, sku, stock, price):
        variants = [variant for variant in row['variants'] if variant['sku'] == sku]
        assert len(variants) == 1
        variant = variants[0]
        assert variant['inventory_quantity'] == stock
        assert variant['calculated_price']['calculated_amount'] == price
        return variant

    try:
        for offset, (bookstore, stock, price) in enumerate((('filosofica', 4, 47000), ('literaria', 3, 31000))):
            isbn = synthetic_isbn((seed + offset) % 10**9)
            code = f'QUALITY-N8N-{bookstore.upper()}-{isbn}'
            is_filosofica = bookstore == 'filosofica'
            sku = f'filosofica-{isbn}' if is_filosofica else isbn
            source = directus.json('/items/books', method='POST', json={
                'identity_key': code, 'record_reference': isbn, 'isbn13': isbn, 'catalog_status': 'draft',
            })['data']
            book = {'isbn': isbn, 'sku': sku, 'code': code, 'source': source['id'],
                    'bookstore': bookstore, 'stock': stock, 'price': price}
            books.append(book)
            clone_bibliography(directus, source_books[0]['id'], source['id'], isbn, code)
            onix_sync.json('/sync/products', method='POST', json={'isbns': [isbn]})
            assert akeneo.json('/api/rest/v1/products/' + isbn)['enabled']

            item = erp_create('Item', {
                'item_code': code, 'item_name': code, 'item_group': 'Pruebas Contrato', 'stock_uom': 'Nos',
                'is_stock_item': 1, 'custom_bookstore_id': bookstore, 'custom_book_condition': 'new',
                'custom_store_isbn' if is_filosofica else 'custom_commerce_isbn': isbn,
                'custom_commerce_enabled': 0, 'custom_commerce_mode': 'stock',
                'custom_commerce_lead_days': 1 if is_filosofica else -1,
            })
            book['created_erp_item'] = True
            if is_filosofica:
                assert item['custom_store_sku'] == sku
            erp_submit(erp_create('Book Commerce Price', {
                'item_code': code, 'currency': 'COP', 'unit_cost': price, 'exchange_rate': 1, 'import_unit_cost': 0,
                'margin_percent': 0, 'rounding': 1, 'landed_unit_cost': price, 'suggested_price': price,
                'valid_from': today, 'valid_until': '2099-01-01',
            }))
            erp_submit(erp_create('Stock Entry', {
                'stock_entry_type': 'Material Receipt', 'company': company, 'custom_bookstore_id': bookstore,
                'items': [{'item_code': code, 'qty': stock, 't_warehouse': warehouse, 'basic_rate': 1000}],
            }))

        filos, lit = books
        for book in books:
            erp.json('/api/resource/Item/' + book['code'], method='PUT', json={'custom_commerce_enabled': 1})

        # ERPNext sends a real invalid lead time. Flow 07 forwards it to Medusa;
        # the response has to abort this item without advancing the durable cursor.
        log_path = Path('/erp-logs/commerce-relay.log')

        def read_commerce_log():
            if not log_path.exists():
                return []
            return [
                json.loads(line) for line in log_path.read_text().splitlines()
                if line.startswith('{"status": "commerce_') and line.endswith('}')
            ]

        def rejected_and_resumed(rows):
            errors = [
                idx for idx, row in enumerate(rows) if row['status'] == 'commerce_item_error'
                and row.get('item_code') == lit['code'] and row.get('message') == 'POST ' + hook + ' HTTP 422'
            ]
            assert len(errors) >= 2, 'El worker no recibió y reintentó el rechazo 422 real'
            first, next_error = errors[:2]
            rejected = rows[first]
            published_key = (filos['bookstore'], filos['code'])
            rejected_key = (lit['bookstore'], lit['code'])
            # Other suites can leave confirmed items between these two books.
            assert any(
                row['status'] == 'commerce_resume'
                and published_key <= (row['after_bookstore'], row['after_item']) < rejected_key
                and row['confirmed_prefix'] == rejected['processed']
                and row['total'] == rejected['total']
                for row in rows[first + 1:next_error]
            )

        wait_for(read_commerce_log, rejected_and_resumed, timeout=120)
        assert medusa.json('/admin/inventory-items', params={'sku': lit['sku']})['inventory_items'] == []
        erp.json('/api/resource/Item/' + lit['code'], method='PUT', json={'custom_commerce_lead_days': 1})

        def channel_visible(product):
            # The product can be visible before Medusa exposes its channel link.
            assert product['sales_channels'], 'Medusa aún no expone el canal de venta del producto'

        for book, same_store, other_store in ((filos, filosofica, store), (lit, store, filosofica)):
            product = wait_for(lambda: products(book), channel_visible, timeout=120)
            book['product'] = product
            assert product['metadata']['bookstore_id'] == book['bookstore']
            assert product['metadata']['directus_book_id'] == book['source']
            assert len(product['sales_channels']) == 1
            channel = product['sales_channels'][0]['id']
            assert (channel == filos_config['filosofica_sales_channel_id']) == (book is filos)
            wait_for(lambda: public(same_store, product['id']),
                     lambda row: check_offer(row, book['sku'], book['stock'], book['price']))
            assert not other_store.json('/store/products', params={'id': product['id']})['products']

        # The reviewed ERP CSV creates an actual local balance and activates the
        # second snapshot without creating a separate product or touching Filosófica.
        local_location = medusa.json('/admin/stock-locations', method='POST', json={
            'name': 'quality-erp-relay-local-' + lit['isbn'],
            'metadata': {'supply_type': 'local', 'erpnext_warehouse': warehouse},
        })['stock_location']['id']
        medusa.json(f'/admin/stock-locations/{local_location}/sales-channels', method='POST',
                    json={'add': [lit['product']['sales_channels'][0]['id']]})
        local_price, local_stock = 52000, 2
        approval = apply_local_import(erp, lit['isbn'], warehouse, local_stock, local_price)
        local_sku = 'literaria-local-' + lit['isbn']

        def local_offer(result):
            variant = check_offer(result, local_sku, local_stock, local_price)
            assert variant['metadata']['erpnext_local_approval'] == approval

        wait_for(lambda: public(store, lit['product']['id']), local_offer, timeout=120)
        assert products(lit)['id'] == lit['product']['id']
        check_offer(public(filosofica, filos['product']['id']), filos['sku'], filos['stock'], filos['price'])
    finally:
        for book in books:
            if book.get('created_erp_item'):
                erp.json('/api/resource/Item/' + book['code'], method='PUT', json={'custom_commerce_enabled': 0})
            directus.json('/items/books/' + book['source'], method='PATCH', json={'catalog_status': 'draft', 'active': False})
            if book.get('product'):
                medusa.json('/admin/products/' + book['product']['id'], method='POST', json={'status': 'draft'})


@pytest.mark.catalog
@pytest.mark.services('erpnext','directus','n8n','akeneo','onix-sync','medusa','storefront')
def test_full_chain_to_purchase_reservation_fulfillment_and_idempotency(erp,directus,akeneo,medusa,customer,store,fixture,source_books,wait_for,page):
    isbn=synthetic_isbn((int(time.time()*1000)+51)%10**9);code='QUALITY-FULL-'+isbn
    product_id=None;source=None
    item={'item_code':code,'item_name':code,'item_group':'Pruebas Contrato','stock_uom':'Nos','is_stock_item':1,'custom_commerce_enabled':1,'custom_commerce_isbn':isbn,'custom_commerce_mode':'stock','custom_commerce_lead_days':1}
    erp.json('/api/resource/Item',method='POST',json=item)
    def create(doctype,body):return erp.json('/api/resource/'+doctype,method='POST',json=body)['data']
    def submit(doc):return erp.json('/api/method/frappe.client.submit',method='POST',json={'doc':doc})['message']
    try:
        def pending(r):assert len(r['data'])==1
        source=wait_for(lambda:directus.json('/items/books',params={'filter[isbn13][_eq]':isbn}),pending,timeout=120)['data'][0]
        title='Compra integrada '+isbn
        clone_bibliography(directus,source_books[0]['id'],source['id'],isbn,title)
        def enabled(p):assert p['enabled'] and p['values']['onix_title'][0]['data']==title
        wait_for(lambda:akeneo.json('/api/rest/v1/products/'+isbn),enabled,timeout=120)
        today=datetime.date.today().isoformat()
        price=create('Book Commerce Price',{'item_code':code,'currency':'COP','unit_cost':12000,'exchange_rate':1,'import_unit_cost':3000,'margin_percent':0,'rounding':1,'landed_unit_cost':15000,'suggested_price':15000,'valid_from':today,'valid_until':'2099-01-01'})
        submit(price)
        submit(create('Stock Entry',{'stock_entry_type':'Material Receipt','company':'Pruebas Integracion Libreria','items':[{'item_code':code,'qty':3,'t_warehouse':'Pruebas Contrato - PIL','basic_rate':1000}]}))
        def published(r):
            assert len(r['products'])==1 and r['products'][0]['status']=='published'
            assert r['products'][0]['metadata']['directus_book_id']==source['id']
        p=wait_for(lambda:medusa.json('/admin/products',params={'handle':isbn,'fields':'id,status,metadata,*variants,*variants.prices'}),published,timeout=120)['products'][0]
        product_id=p['id'];variant=p['variants'][0]['id']
        def stock_quantity(expected):
            def check(r):
                v=r['product']['variants'][0]
                assert v['inventory_quantity']==expected and v['calculated_price']['calculated_amount']==15000
            return check
        def public():return store.json('/store/products/'+product_id,params={'region_id':fixture['region_id'],'fields':'id,title,*variants,*variants.calculated_price,+variants.inventory_quantity'})
        wait_for(public,stock_quantity(3))
        # Anonymous catalog responses revalidate after 30s; a browser must reload
        # to observe the refreshed result, just as the customer would.
        def visit_search():
            page.goto('https://storefront-tls:8443/busqueda?q='+isbn)
        def visible(_):assert page.locator('.book-row').filter(has_text=title).count()==1
        wait_for(visit_search,visible,timeout=90)
        product_link=page.locator('.book-row').filter(has_text=title).locator('.book-row__link')
        product_url=urljoin(page.url,product_link.get_attribute('href'))
        product_link.click()
        from playwright.sync_api import expect
        # The detail query has its own 30s anonymous cache. A prefetched draft
        # can still be absent after the listing has revalidated; observe real
        # reloads until both the fiche and its stock have propagated.
        def visit_product():page.goto(product_url)
        def product_visible(_):
            expect(page.get_by_role('heading',level=1)).to_have_text(title)
            expect(page.locator('.pdp__stock')).to_have_text('En stock · 3 disponibles')
        wait_for(visit_product,product_visible,timeout=90)
        address={'first_name':'Prueba','last_name':'Integración','address_1':'Calle 1','city':'Bogotá','country_code':'co','postal_code':'110111'}
        cart=customer.json('/store/carts',method='POST',json={'region_id':fixture['region_id'],'email':'buyer@example.com','shipping_address':address,'billing_address':address})['cart']
        customer.json(f"/store/carts/{cart['id']}/line-items",method='POST',json={'variant_id':variant,'quantity':1})
        options=customer.json('/store/shipping-options',params={'cart_id':cart['id']})['shipping_options'];assert options
        customer.json(f"/store/carts/{cart['id']}/shipping-methods",method='POST',json={'option_id':options[0]['id']})
        payment=customer.json('/store/payment-collections',method='POST',json={'cart_id':cart['id']})['payment_collection']
        customer.json('/store/payment-collections/'+payment['id']+'/payment-sessions',method='POST',json={'provider_id':'pp_system_default'})
        completed=customer.json(f"/store/carts/{cart['id']}/complete",method='POST');assert completed['type']=='order';order=completed['order']
        def one_sales_order(rows):assert len(rows)==1 and rows[0]['docstatus']==1
        sales=lambda:list_erp(erp,'Sales Order',{'custom_medusa_order_id':order['id']},['name','docstatus'])
        wait_for(sales,one_sales_order,timeout=120)
        bins=lambda:list_erp(erp,'Bin',{'item_code':code,'warehouse':'Pruebas Contrato - PIL'},['actual_qty','reserved_stock'])
        def reserved(rows):assert rows[0]['actual_qty']==3 and rows[0]['reserved_stock']==1
        wait_for(bins,reserved);wait_for(public,stock_quantity(2))
        location=next(l for l in medusa.json('/admin/stock-locations')['stock_locations'] if l['name']=='warehouse-co')
        medusa.json('/admin/orders/'+order['id']+'/fulfillments',method='POST',json={'location_id':location['id'],'items':[{'id':order['items'][0]['id'],'quantity':1}],'no_notification':True})
        def delivered(rows):assert rows[0]['actual_qty']==2 and rows[0]['reserved_stock']==0
        wait_for(bins,delivered,timeout=120);wait_for(public,stock_quantity(2))
        # Observe real subsequent worker cycles; do not claim a mocked retry.
        time.sleep(7)
        one_sales_order(sales());delivered(bins());stock_quantity(2)(public())
    finally:
        erp.json('/api/resource/Item/'+code,method='PUT',json={'custom_commerce_enabled':0})
        if source:directus.json('/items/books/'+source['id'],method='PATCH',json={'catalog_status':'draft','active':False})
        if product_id:medusa.json('/admin/products/'+product_id,method='POST',json={'status':'draft'})

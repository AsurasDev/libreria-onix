"""Real inventory, PIM, product and channel isolation for two copies of one ISBN."""
import pytest
from conftest import API

pytestmark=[pytest.mark.integration,pytest.mark.catalog]

@pytest.mark.orchestration
@pytest.mark.services('directus','akeneo','onix-sync','medusa','n8n')
def test_two_used_copies_do_not_replace_literaria(medusa,store,onix_sync,source_books,fixture,wait_for):
    source=source_books[0]
    onix_sync.json('/sync/products',method='POST',json={'isbns':[source['isbn13']]})
    original=medusa.json('/admin/products/'+fixture['books'][0]['product_id'],params={'fields':'id,thumbnail,metadata,*variants'})['product']
    location=next(l for l in medusa.json('/admin/stock-locations')['stock_locations'] if l['name']=='warehouse-co')
    webhook=API('http://n8n:5678',headers={'Authorization':'Bearer quality-segundazo-local-only'})
    anonymous=API('http://n8n:5678')
    assert anonymous.session.post(anonymous.url+'/webhook/segundazo-inventory-v1',json={},timeout=30).status_code>=400
    copies=[]
    try:
        for i in range(2):
            snapshot={'bookstore_id':'segundazo-libros','book_condition':'used','sku':f'segundazo-quality-copy-{i}',
                'isbn':source['isbn13'],'item_code':f'QUALITY-USED-{i}','location_id':location['id'],
                'stocked_quantity':1,'mode':'stock','approved_price':25000+i*5000,'price_approval':'quality-approved',
                'lead_days':0,'supplier_available':False,'condition_description':f'Ejemplar {i}: marcas de lectura.',
                'inventory_images':[{'file_id':f'quality-upload-{i}','url':source['cover']}]}
            webhook.json('/webhook/segundazo-inventory-v1',method='POST',json=snapshot)
            def ready(response):
                assert len(response['products'])==1
                assert response['products'][0]['metadata']['catalog_sync_status']=='ready'
            response=wait_for(lambda:medusa.json('/admin/products',params={'handle':snapshot['sku'],'fields':'id,handle,thumbnail,metadata,*variants,*sales_channels'}),ready)
            product=response['products'][0];copies.append(product)
            assert product['id']!=original['id']
            assert product['variants'][0]['sku']==snapshot['sku']
            assert product['variants'][0]['allow_backorder'] is False
            assert product['metadata']['condition_description']==snapshot['condition_description']
            assert [c['id'] for c in product['sales_channels']]==['sc_quality_segundazo']
            # Retries address the same copy, never another variant with the ISBN.
            webhook.json('/webhook/segundazo-inventory-v1',method='POST',json=snapshot)
            assert medusa.json('/admin/products',params={'handle':snapshot['sku']})['count']==1
            assert not store.json('/store/products',params={'id':product['id']})['products']
            used_headers={'x-publishable-api-key':'pk_'+'1'*64}
            public=store.json('/store/products/'+product['id'],headers=used_headers,params={'region_id':fixture['region_id'],'fields':'id,metadata,*variants,*variants.calculated_price,+variants.inventory_quantity'})['product']
            assert public['variants'][0]['calculated_price']['calculated_amount']==snapshot['approved_price']
            assert public['variants'][0]['inventory_quantity']==1
            assert not store.json('/store/products',headers=used_headers,params={'id':original['id']})['products']
        assert copies[0]['id']!=copies[1]['id']
        after=medusa.json('/admin/products/'+original['id'],params={'fields':'id,thumbnail,metadata,*variants'})['product']
        assert after['thumbnail']==original['thumbnail']
        assert after['variants'][0]['id']==original['variants'][0]['id']
    finally:
        for product in copies:medusa.json('/admin/products/'+product['id'],method='POST',json={'status':'draft'})

@pytest.mark.erp
@pytest.mark.services('directus','akeneo','onix-sync','medusa','erpnext')
def test_erp_accepts_two_copies_with_shared_isbn_and_owns_uploaded_photos(erp,source_books,medusa,wait_for,store,fixture,onix_sync):
    import base64
    import time
    onix_sync.json('/sync/products', method='POST', json={'isbns': [source_books[0]['isbn13']]})
    codes=[]
    try:
        for i in range(2):
            code=f'QUALITY-COPY-{int(time.time()*1000)}-{i}';codes.append(code)
            item=erp.json('/api/resource/Item',method='POST',json={
                'item_code':code,'item_name':code,'item_group':'Pruebas Contrato','stock_uom':'Nos','is_stock_item':1,
                'custom_bookstore_id':'segundazo-libros','custom_book_condition':'used',
                'custom_copy_isbn':source_books[0]['isbn13'],'custom_commerce_mode':'stock',
            })['data']
            assert item['custom_copy_sku'].startswith('segundazo-')
            # The native upload belongs to the inventory item, without an editorial source.
            png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6mUAAAAASUVORK5CYII=')
            uploaded=erp.json('/api/method/upload_file',method='POST',
                data={'doctype':'Item','docname':code,'is_private':'0'},files={'file':(f'{code}.png',png,'image/png')})['message']
            saved=erp.json('/api/resource/Item/'+code,method='PUT',json={
                'custom_copy_cover':uploaded['file_url'],'custom_condition_description':'Cubierta con marcas.',
                'custom_copy_images':[{'image':uploaded['file_url']}],
            })['data']
            price = erp.json('/api/resource/Book Commerce Price', method='POST', json={
                'item_code': code, 'currency': 'COP', 'unit_cost': 25000, 'exchange_rate': 1,
                'import_unit_cost': 0, 'margin_percent': 0, 'rounding': 1, 'landed_unit_cost': 25000,
                'suggested_price': 25000, 'valid_from': '2020-01-01', 'valid_until': '2099-01-01'})['data']
            stock = erp.json('/api/resource/Stock Entry', method='POST', json={
                'stock_entry_type': 'Material Receipt', 'custom_bookstore_id': 'segundazo-libros',
                'company': 'Pruebas Integracion Libreria',
                'items': [{'item_code': code, 'qty': 1, 't_warehouse': 'Pruebas Contrato - PIL',
                           'basic_rate': 1000}]})['data']
            for doc in (price, stock):
                erp.json('/api/method/frappe.client.submit', method='POST', json={'doc': doc})
            assert saved['custom_copy_cover']==uploaded['file_url']
            assert saved['custom_condition_description']=='Cubierta con marcas.'
            assert saved['custom_copy_isbn']==source_books[0]['isbn13']
            assert not saved.get('custom_commerce_isbn')
            erp.json('/api/resource/Item/'+code,method='PUT',json={'custom_commerce_enabled':1})
            def arrived(response):
                assert len(response['inventory_items'])==1
                meta=response['inventory_items'][0]['metadata']
                assert meta['bookstore_id']=='segundazo-libros' and meta['book_condition']=='used'
                assert meta['isbn']==source_books[0]['isbn13']
                assert meta['inventory_images'][0]['url'].endswith(uploaded['file_url'])
                assert meta['condition_description']=='Cubierta con marcas.'
            inventory=wait_for(lambda:medusa.json('/admin/inventory-items',params={'sku':saved['custom_copy_sku'],'fields':'id,sku,metadata'}),arrived,timeout=120)
            # Frappe may deduplicate equal file contents: verify the actual owning
            # File record, rather than assuming the upload response keeps its ID.
            file_id=inventory['inventory_items'][0]['metadata']['inventory_images'][0]['file_id']
            owned_file=erp.json('/api/resource/File/'+file_id)['data']
            assert owned_file['attached_to_doctype']=='Item' and owned_file['attached_to_name']==code
            assert owned_file['file_url']==uploaded['file_url'] and not owned_file['is_private']
            sku = saved['custom_copy_sku']
            def published(response):
                assert len(response['products']) == 1 and response['products'][0]['status'] == 'published'
            product = wait_for(lambda: medusa.json('/admin/products', params={'handle': sku}), published)['products'][0]
            query = {'id': product['id']}
            used_key = {'x-publishable-api-key': fixture['segundazo_publishable_key']}
            assert [p['id'] for p in store.json('/store/products', params=query, headers=used_key)['products']] == [product['id']]
            assert store.json('/store/products', params=query)['products'] == []
        first=erp.json('/api/resource/Item/'+codes[0])['data']
        second=erp.json('/api/resource/Item/'+codes[1])['data']
        assert first['custom_copy_sku']!=second['custom_copy_sku']
    finally:
        for code in codes:erp.json('/api/resource/Item/'+code,method='PUT',json={'disabled':1,'custom_commerce_enabled':0})

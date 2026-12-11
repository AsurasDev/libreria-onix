import datetime,json,time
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

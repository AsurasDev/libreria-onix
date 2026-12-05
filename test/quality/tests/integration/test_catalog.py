import time
import pytest
from quality.catalog import synthetic_isbn,clone_bibliography

pytestmark=[pytest.mark.integration,pytest.mark.catalog]

@pytest.mark.services('directus','akeneo','onix-sync')
def test_directus_akeneo_pair_preserves_isbn_and_marketing(directus,akeneo,onix_sync,source_books):
    b=source_books[0]
    original=b['title'];changed=original+' · integración'
    try:
        directus.json('/items/books/'+b['id'],method='PATCH',json={'title':changed})
        onix_sync.json('/sync/products',method='POST',json={'isbns':[b['isbn13']]})
        product=akeneo.json('/api/rest/v1/products/'+b['isbn13'])
        assert product['identifier']==b['isbn13'] and product['enabled'] is True
        assert product['values']['onix_title'][0]['data']==changed
    finally:
        directus.json('/items/books/'+b['id'],method='PATCH',json={'title':original})
        onix_sync.json('/sync/products',method='POST',json={'isbns':[b['isbn13']]})


@pytest.mark.services('directus','akeneo','onix-sync','medusa','storefront')
def test_new_book_crosses_directus_akeneo_native_inventory_medusa_and_storefront(directus,akeneo,onix_sync,medusa,store,source_books,fixture,wait_for,page):
    isbn=synthetic_isbn(int(time.time()*1000)%10**9)
    book=directus.json('/items/books',method='POST',json={'identity_key':'QUALITY-'+isbn,'record_reference':isbn,'isbn13':isbn,'catalog_status':'draft'})['data']
    product_id=None
    title='Libro de integración '+isbn
    try:
        supply_path='/items/book_supplies'
        supply_params={'filter[book_id][_eq]':source_books[0]['id'],'fields':'id,prices','sort':'id'}
        original_supplies=directus.json(supply_path,params=supply_params)['data']
        assert original_supplies and original_supplies[0]['prices']
        clone_bibliography(directus,source_books[0]['id'],book['id'],isbn,title)
        assert directus.json(supply_path,params=supply_params)['data']==original_supplies, 'Clonar no puede mover precios del libro original'
        onix_sync.json('/sync/products',method='POST',json={'isbns':[isbn]})
        assert akeneo.json('/api/rest/v1/products/'+isbn)['enabled'] is True
        location=next(l for l in medusa.json('/admin/stock-locations')['stock_locations'] if l['name']=='warehouse-co')
        medusa.json('/admin/inventory-items',method='POST',json={'sku':isbn,'title':isbn,'requires_shipping':True,'location_levels':[{'location_id':location['id'],'stocked_quantity':3}]})
        def check(result):
            assert len(result['products'])==1
            p=result['products'][0]
            assert p['status']=='published' and p['metadata']['catalog_sync_status']=='ready'
            assert p['metadata']['directus_book_id']==book['id'] and p['title']==title
        result=wait_for(lambda:medusa.json('/admin/products',params={'handle':isbn,'fields':'id,title,status,metadata,*variants,*variants.prices'}),check)
        product=result['products'][0];product_id=product['id']
        public_params={'region_id':fixture['region_id'],'fields':'id,title,*variants,*variants.calculated_price,+variants.inventory_quantity'}
        def public_ready(result):assert result['product']['id']==product_id
        public=wait_for(lambda:store.json('/store/products/'+product_id,params=public_params),public_ready)['product']
        assert public['variants'][0]['calculated_price']['calculated_amount']>0
        assert public['variants'][0]['inventory_quantity']==3
        # Anonymous catalog responses revalidate after 30s; a browser must reload
        # to observe the refreshed result, just as the customer would.
        def visit_search():
            page.goto('https://storefront-tls:8443/busqueda?q='+isbn)
        def visible(_):assert page.locator('.book-row').filter(has_text=title).count()==1
        wait_for(visit_search,visible,timeout=90)
        page.locator('.book-row').filter(has_text=title).locator('.book-row__link').click()
        from playwright.sync_api import expect
        # The saturated full gate can complete the client navigation just after
        # Playwright's 5 s default; keep the exact heading assertion and allow
        # the same bounded window used by the surrounding service convergence.
        expect(page.get_by_role('heading',level=1)).to_have_text(title,timeout=15000)
        expect(page.locator('.pdp__stock')).to_have_text('En stock · 3 disponibles')
    finally:
        directus.json('/items/books/'+book['id'],method='PATCH',json={'catalog_status':'draft','active':False})
        onix_sync.json('/sync/products',method='POST',json={'isbns':[isbn]})
        if product_id:medusa.json('/admin/products/'+product_id,method='POST',json={'status':'draft'})

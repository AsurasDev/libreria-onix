import json
from pathlib import Path
import pytest
from jsonschema import Draft202012Validator, FormatChecker
from conftest import API, ROOT

pytestmark=[pytest.mark.contracts,pytest.mark.smoke]

@pytest.mark.services('directus')
def test_directus_schema_and_full_content(directus):
    fields={f['field']:f for f in directus.json('/fields/books')['data']}
    assert fields['isbn13']['schema']['is_unique'] is True
    assert fields['content']['type']=='text'
    assert fields['title']['schema']['is_nullable'] is True
    assert any(c['value']=='draft' for c in fields['catalog_status']['meta']['options']['choices'])
    anonymous=API(directus.url)
    anonymous.request('/items/books?fields=content&limit=1',expected=403)
    anonymous.request('/items/book_content_chunks?limit=1',expected=403)

@pytest.mark.services('medusa')
def test_admin_authentication_and_input_boundaries(medusa):
    anonymous=API(medusa.url)
    for path in ['/admin/book-content/search?q=tinta','/admin/products/none/content','/admin/erpnext/snapshot']:
        anonymous.request(path,method='POST' if 'snapshot' in path else 'GET',expected=401,**({'json':{}} if 'snapshot' in path else {}))
    medusa.request('/admin/book-content/search?q=ab',expected=400)
    medusa.request('/admin/book-content/search?q=tinta&limit=21',expected=400)
    medusa.request('/admin/book-content/search?q=tinta&offset=-1',expected=400)
    medusa.request('/admin/erpnext/snapshot',method='POST',json={'isbn':'invalid'},expected=422)

@pytest.mark.services('medusa','directus')
def test_book_content_json_contract(medusa):
    result=medusa.json('/admin/book-content/search',params={'q':'BRÚJULA de tinta','limit':1})
    schema=json.loads((ROOT/'test/quality/schemas/content-search.json').read_text())
    Draft202012Validator(schema,format_checker=FormatChecker()).validate(result)
    assert result['results'] and 'brújula de tinta' in result['results'][0]['excerpt']
    assert 'content' not in result['results'][0]

@pytest.mark.services('medusa')
def test_store_prices_availability_and_catalog_visibility(store,fixture):
    regions=store.json('/store/regions')['regions']
    assert any(r['currency_code']=='cop' and any(c['iso_2']=='co' for c in r['countries']) for r in regions)
    b=fixture['books'][0]
    p=store.json('/store/products/'+b['product_id'],params={'region_id':fixture['region_id'],'fields':'id,title,metadata,*variants.calculated_price'})['product']
    assert p['title']==b['title'] and p['metadata']['directus_book_id']==b['id']
    assert p['variants'][0]['calculated_price']['currency_code']=='cop'
    assert p['variants'][0]['calculated_price']['calculated_amount']==b['price']
    assert 'content' not in p['metadata']
    store.request('/store/products',params={'handle':'quality-draft'})
    assert not store.json('/store/products',params={'handle':'quality-draft'})['products']

@pytest.mark.services('medusa')
def test_cart_rejects_fractional_quantity_and_foreign_customer(store,customer,fixture):
    cart=store.json('/store/carts',method='POST',json={'region_id':fixture['region_id']})['cart']
    store.request(f"/store/carts/{cart['id']}/line-items",method='POST',json={'variant_id':fixture['books'][0]['variant_id'],'quantity':1.5},expected=400)
    store.request(f"/store/carts/{cart['id']}/complete",method='POST',expected=401)
    customer.request('/admin/book-content/search?q=tinta',expected=401)

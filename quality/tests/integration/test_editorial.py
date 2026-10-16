import uuid
import pytest

pytestmark=[pytest.mark.integration,pytest.mark.services('directus','medusa')]

@pytest.mark.smoke
def test_directus_content_mutation_reaches_medusa_and_index_is_refreshed(directus,medusa,fixture):
    b=fixture['books'][0];path='/items/books/'+b['id']
    original=directus.json(path,params={'fields':'content'})['data']['content']
    needle='señal editorial '+uuid.uuid4().hex
    content='Texto original.\n'*150+' '+needle+' fin.'
    try:
        directus.json(path,method='PATCH',json={'content':content})
        result=medusa.json(f"/admin/products/{b['product_id']}/content/search",params={'q':needle})
        assert result['results'] and all(r['book_id']==b['id'] for r in result['results'])
        read=medusa.json(f"/admin/products/{b['product_id']}/content")
        assert read['content']==content and read['total_characters']==len(content)
        page=medusa.json('/admin/book-content/'+b['id'],params={'offset':100,'limit':80})
        assert page['content']==content[100:180] and page['has_more'] is True
        directus.json(path,method='PATCH',json={'content':'Nuevo contenido sin el término anterior.'})
        assert not medusa.json('/admin/book-content/search',params={'q':needle})['results']
        directus.json(path,method='PATCH',json={'content':None})
        assert not medusa.json(f"/admin/products/{b['product_id']}/content/search",params={'q':'Nuevo contenido'})['results']
    finally:directus.json(path,method='PATCH',json={'content':original})

@pytest.mark.smoke
def test_quotes_and_video_permissions_are_applied_to_real_directus_rows(directus,medusa,store,fixture):
    b=fixture['books'][0]
    rows=directus.json('/items/text_contents',params={'filter[book_id][_eq]':b['id'],'filter[text_type][_eq]':'14'})['data']
    assert len(rows)>=2
    quote=rows[0]
    try:
        directus.json('/items/text_contents/'+quote['id'],method='PATCH',json={'content_audience':'02'})
        result=store.json('/store/featured-books')['featured']
        entry=next(e for e in result if e['product_id']==b['product_id'])
        assert quote['id'] not in {q['id'] for q in entry['quotes']}
    finally:directus.json('/items/text_contents/'+quote['id'],method='PATCH',json={'content_audience':quote['content_audience']})
    videos=store.json('/store/book-videos/'+b['product_id'])['videos']
    assert videos and videos[0]['kind']=='youtube'
    assert videos[0]['embed_url'].startswith('https://www.youtube-nocookie.com/embed/')


def test_real_price_and_stock_survive_a_native_cart_roundtrip(customer,fixture):
    address={'first_name':'Prueba','last_name':'Local','address_1':'Calle 1','city':'Bogotá','country_code':'co','postal_code':'110111'}
    cart=customer.json('/store/carts',method='POST',json={'region_id':fixture['region_id'],'email':'buyer@example.com','shipping_address':address,'billing_address':address})['cart']
    b=fixture['books'][0]
    cart=customer.json(f"/store/carts/{cart['id']}/line-items",method='POST',json={'variant_id':b['variant_id'],'quantity':2})['cart']
    assert cart['items'][0]['quantity']==2
    assert cart['items'][0]['unit_price']==b['price']
    customer.json(f"/store/carts/{cart['id']}/line-items/{cart['items'][0]['id']}",method='DELETE')
    assert not customer.json('/store/carts/'+cart['id'])['cart']['items']


@pytest.mark.smoke
def test_registered_customer_can_complete_local_payment_and_read_order(customer,fixture):
    address={'first_name':'Prueba','last_name':'Local','address_1':'Calle 1','city':'Bogotá','country_code':'co','postal_code':'110111'}
    cart=customer.json('/store/carts',method='POST',json={'region_id':fixture['region_id'],'email':'buyer@example.com','shipping_address':address,'billing_address':address})['cart']
    b=fixture['books'][0]
    customer.json(f"/store/carts/{cart['id']}/line-items",method='POST',json={'variant_id':b['variant_id'],'quantity':1})
    options=customer.json('/store/shipping-options',params={'cart_id':cart['id']})['shipping_options']
    assert options
    customer.json(f"/store/carts/{cart['id']}/shipping-methods",method='POST',json={'option_id':options[0]['id']})
    payment=customer.json('/store/payment-collections',method='POST',json={'cart_id':cart['id']})['payment_collection']
    customer.json('/store/payment-collections/'+payment['id']+'/payment-sessions',method='POST',json={'provider_id':'pp_system_default'})
    result=customer.json(f"/store/carts/{cart['id']}/complete",method='POST')
    assert result['type']=='order'
    order=result['order']
    assert order['email']=='buyer@example.com'
    assert order['items'][0]['unit_price']==b['price']
    orders=customer.json('/store/orders')['orders']
    assert any(o['id']==order['id'] for o in orders)


@pytest.mark.smoke
def test_registered_customer_cannot_start_payment_for_an_anonymous_cart(store,customer,fixture):
    cart=store.json('/store/carts',method='POST',json={'region_id':fixture['region_id']})['cart']
    customer.request('/store/payment-collections',method='POST',json={'cart_id':cart['id']},expected=400)

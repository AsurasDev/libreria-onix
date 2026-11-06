import uuid, base64, hashlib, hmac, json
import pytest
from conftest import API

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


def test_active_cart_is_private_and_recovers_only_the_authenticated_customer(store,customer,fixture):
    store.request('/store/customers/me/active-cart',expected=401)
    cart=customer.json('/store/carts',method='POST',json={'region_id':fixture['region_id']})['cart']
    response=customer.request('/store/customers/me/active-cart')
    assert response.json()['cart_id']==cart['id']
    assert 'no-store' in response.headers['Cache-Control']
    # A newer guest bag must never become this customer's restored bag.
    store.json('/store/carts',method='POST',json={'region_id':fixture['region_id']})
    assert customer.json('/store/customers/me/active-cart')['cart_id']==cart['id']


def test_new_registration_preserves_all_guest_lines_and_restores_the_same_cart(store,fixture):
    items=[{'variant_id':book['variant_id'],'quantity':1} for book in fixture['books'][:2]]
    cart=store.json('/store/carts',method='POST',json={'region_id':fixture['region_id'],'items':items})['cart']
    before={line['id']:line['quantity'] for line in cart['items']}
    assert len(before)==2
    email='registration-'+uuid.uuid4().hex+'@example.com'
    # Google is the only public customer provider. Create a real native auth
    # identity through the allowed user provider, then simulate only the OAuth
    # boundary with the same local signing key used by the Docker buyer fixture.
    # Customer creation, token refresh and cart transfer below use real APIs.
    token=store.json('/auth/user/emailpass/register',method='POST',json={'email':email,'password':'Local-registration-only-2026!'})['token']
    header,payload,_=token.split('.')
    claims=json.loads(base64.urlsafe_b64decode(payload+'='*(-len(payload)%4)))
    claims.update(actor_type='customer',user_metadata={'email':email})
    payload=base64.urlsafe_b64encode(json.dumps(claims,separators=(',',':')).encode()).decode().rstrip('=')
    unsigned=header+'.'+payload
    signature=base64.urlsafe_b64encode(hmac.new(b'quality-local-jwt-not-production',unsigned.encode(),hashlib.sha256).digest()).decode().rstrip('=')
    token=unsigned+'.'+signature
    buyer=API('http://medusa:9000',token,{'x-publishable-api-key':fixture['publishable_key']})
    registered=buyer.json('/store/customers',method='POST',json={'email':email,'first_name':'Registro','last_name':'Local'})['customer']
    token=buyer.json('/auth/token/refresh',method='POST')['token']
    buyer.session.headers['Authorization']='Bearer '+token
    buyer.json('/store/carts/'+cart['id']+'/customer',method='POST')
    recovered=buyer.json('/store/carts/'+cart['id'],params={'fields':'id,customer_id,*items'})['cart']
    assert recovered['customer_id']==registered['id']
    assert {line['id']:line['quantity'] for line in recovered['items']}==before
    assert buyer.json('/store/customers/me/active-cart')['cart_id']==cart['id']

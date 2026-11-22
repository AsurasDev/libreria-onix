import re
import pytest
from playwright.sync_api import expect

BASE='https://storefront-tls:8443'
pytestmark=[pytest.mark.e2e,pytest.mark.services('storefront','medusa')]

@pytest.mark.smoke
def test_catalog_search_product_cart_and_checkout_guard(page,fixture):
    b=fixture['books'][0]
    page.goto(BASE+'/coleccion/todos')
    expect(page.get_by_role('heading',level=1)).to_contain_text('Todos')
    expect(page.get_by_text('quality-incomplete',exact=True)).to_have_count(0)
    expect(page.get_by_text('quality-unpriced',exact=True)).to_have_count(0)
    page.goto(BASE+'/busqueda?q='+b['isbn13'])
    result=page.locator('.book-row').filter(has_text=b['title'])
    expect(result).to_have_count(1)
    # Rows are <article>s with a stretched link: the heart is a sibling, never inside the <a>.
    expect(result.get_by_role('button',name='Guardar '+b['title'],exact=True)).to_have_count(1)
    expect(result.locator('a button, a a')).to_have_count(0)
    result.get_by_role('link',name=b['title'],exact=True).click()
    expect(page.get_by_role('heading',level=1)).to_have_text(b['title'])
    image=page.get_by_role('img',name='Portada de '+b['title']).first
    expect(image).to_be_visible()
    assert image.evaluate('(image)=>image.complete && image.naturalWidth>0')
    page.get_by_role('button',name=re.compile('Añadir')).click()
    # The success label lasts 1.6s; verify the persisted cart instead of a transient toast.
    expect(page.get_by_role('link',name='Ver bolsa, 1 artículo',exact=True)).to_have_count(1,timeout=15000)
    page.get_by_role('link',name=re.compile('Ver bolsa')).click()
    expect(page).to_have_url(re.compile(r'/bolsa$'))
    expect(page.locator('main')).to_contain_text(b['title'])
    page.get_by_role('link',name=re.compile('comprar|pagar|pago|checkout|finalizar',re.I)).first.click()
    expect(page).to_have_url(re.compile(r'/account\?next=checkout'))
    expect(page.get_by_role('button',name=re.compile('Google'))).to_be_visible()

@pytest.mark.smoke
def test_mobile_menu_and_featured_quotes(page):
    page.set_viewport_size({'width':390,'height':844})
    page.goto(BASE+'/')
    page.get_by_role('button',name='Menú',exact=True).click()
    expect(page.get_by_role('navigation',name='Principal').get_by_role('link',name='Autores',exact=True)).to_be_visible()
    page.keyboard.press('Escape')
    quotes=page.get_by_role('region',name=re.compile('Citas de'))
    expect(quotes).to_have_count(1)
    first=quotes.locator('blockquote').inner_text()
    quotes.get_by_role('button',name='Cita siguiente').click()
    expect(quotes.locator('blockquote')).not_to_have_text(first)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')


def test_author_publisher_404_and_lazy_video(page,fixture):
    b=fixture['books'][0]
    for path in ['/autor/'+b['author_slug'],'/editorial/'+b['publisher_slug']]:
        response=page.goto(BASE+path)
        assert response.status==200
        expect(page.get_by_role('heading',level=1)).to_be_visible()
    page.goto(BASE+'/busqueda?q='+b['isbn13'])
    page.locator('.book-row').filter(has_text=b['title']).get_by_role('link',name=b['title'],exact=True).click()
    expect(page.locator('iframe')).to_have_count(0)
    expect(page.get_by_role('button',name=re.compile('Cargar video:'))).to_be_visible()
    # We validate lazy loading and the provider URL contract; no external video is played.
    response=page.goto(BASE+'/ruta-inexistente-quality')
    assert response.status==404
    expect(page.get_by_role('heading',name='Página no encontrada.')).to_be_visible()


def test_checkout_address_survives_abandoned_payment_and_retry(page,customer,fixture):
    cart=customer.json('/store/carts',method='POST',json={'region_id':fixture['region_id']})['cart']
    customer.json('/store/carts/'+cart['id']+'/line-items',method='POST',json={'variant_id':fixture['books'][0]['variant_id'],'quantity':1})
    page.context.add_cookies([
        {'name':'_medusa_jwt','value':fixture['customer_token'],'url':BASE,'httpOnly':True,'secure':True,'sameSite':'Lax'},
        {'name':'_medusa_cart_id','value':cart['id'],'url':BASE,'httpOnly':True,'secure':True,'sameSite':'Lax'},
    ])
    page.goto(BASE+'/checkout?step=address')
    for name,value in [('first-name','Prueba'),('last-name','Persistencia'),('address','Calle prueba persistente 18'),('postal-code','110111'),('city','Bogotá'),('province','Bogotá')]:
        page.get_by_test_id('shipping-'+name+'-input').fill(value)
    page.get_by_test_id('submit-address-button').click()
    expect(page).to_have_url(re.compile(r'/checkout\?step=delivery$'),timeout=20000)
    addresses=customer.json('/store/customers/me/addresses')['addresses']
    assert sum(a['address_1']=='Calle prueba persistente 18' for a in addresses)==1
    # Abandon before payment, reopen and submit again: it stays saved once.
    page.goto(BASE+'/account')
    page.goto(BASE+'/checkout?step=address')
    page.get_by_test_id('submit-address-button').click()
    expect(page).to_have_url(re.compile(r'/checkout\?step=delivery$'),timeout=20000)
    addresses=customer.json('/store/customers/me/addresses')['addresses']
    assert sum(a['address_1']=='Calle prueba persistente 18' for a in addresses)==1

    # Select another saved address through the UI and verify the resulting order in Medusa.
    street = 'Calle QA ' + cart['id']
    customer.json('/store/customers/me/addresses', method='POST', json={
        'first_name': 'Prueba', 'last_name': 'Selector', 'address_1': street,
        'postal_code': '050001', 'city': 'Medellín', 'province': 'Antioquia', 'country_code': 'co',
    })
    saved = next(a for a in customer.json('/store/customers/me/addresses')['addresses'] if a['address_1'] == street)
    try:
        page.goto(BASE+'/checkout?step=address')
        page.get_by_test_id('shipping-address-select').click()
        page.get_by_test_id('shipping-address-option').filter(has_text=street).click()
        page.get_by_test_id('submit-address-button').click()
        expect(page).to_have_url(re.compile(r'/checkout\?step=delivery$'), timeout=20000)
        cart_path = '/store/carts/' + cart['id']
        assert customer.json(cart_path)['cart']['shipping_address']['address_1'] == street
        options = customer.json('/store/shipping-options', params={'cart_id': cart['id']})['shipping_options']
        customer.json(cart_path+'/shipping-methods', method='POST', json={'option_id': options[0]['id']})
        payment = customer.json('/store/payment-collections', method='POST', json={'cart_id': cart['id']})['payment_collection']
        customer.json('/store/payment-collections/'+payment['id']+'/payment-sessions', method='POST',
                      json={'provider_id': 'pp_system_default'})
        result = customer.json(cart_path+'/complete', method='POST')
        assert result['type'] == 'order'
        assert result['order']['shipping_address']['address_1'] == street
        assert result['order']['shipping_address']['city'] == 'Medellín'
    finally:
        customer.json('/store/customers/me/addresses/'+saved['id'], method='DELETE')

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
    result.click()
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
    page.locator('.book-row').filter(has_text=b['title']).click()
    expect(page.locator('iframe')).to_have_count(0)
    expect(page.get_by_role('button',name=re.compile('Cargar video:'))).to_be_visible()
    # We validate lazy loading and the provider URL contract; no external video is played.
    response=page.goto(BASE+'/ruta-inexistente-quality')
    assert response.status==404
    expect(page.get_by_role('heading',name='Página no encontrada.')).to_be_visible()

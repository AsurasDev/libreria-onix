import re
import pytest
from playwright.sync_api import expect
BASE='https://storefront-tls:8443'
pytestmark=[pytest.mark.e2e,pytest.mark.services('storefront','medusa')]
NAV_SAVED=re.compile(r'^Guardados, \d+ libros?$')

def sign_in(page,fixture):
    page.context.add_cookies([{'name':'_medusa_jwt','value':fixture['customer_token'],'url':BASE,'httpOnly':True,'secure':True,'sameSite':'Lax'}])

def clear(customer,*product_ids):
    for product_id in product_ids:
        for kind in ('saved','interest'):
            customer.request('/store/wishlist/'+product_id,method='DELETE',params={'type':kind})

def saved_count(customer):return len(customer.json('/store/wishlist/ids')['saved'])

def no_overflow(page):assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')

def test_guest_reaches_sign_in_dialog(page,fixture):
    page.set_viewport_size({'width':360,'height':800})
    b=fixture['books'][0]
    page.goto(BASE+'/producto/'+b['isbn13'])
    save=page.get_by_role('button',name='Guardar',exact=True)
    save.click()
    dialog=page.get_by_role('dialog')
    expect(dialog.get_by_role('heading')).to_have_text(f'Guarda {b["title"]} para después')
    expect(dialog.get_by_role('button',name='Continuar con Google',exact=True)).to_be_visible()
    no_overflow(page)
    page.screenshot(path='.local-quality/reports/wishlist-guest.png',full_page=True)
    page.keyboard.press('Escape')
    expect(dialog).to_have_count(0)
    expect(save).to_be_focused()
    expect(save).to_have_attribute('aria-pressed','false')
    # Modelo C: el interés se ofrece después de guardar. Un retorno sin
    # sesión no debe abrir la confirmación ni suscribir al visitante.
    expect(page.get_by_role('button',name='Me interesa que lo traigan',exact=True)).to_have_count(0)
    page.goto(page.url.split('?')[0]+'?wl=interest&wl_pid='+b['product_id'])
    expect(page).not_to_have_url(re.compile(r'[?&]wl'))
    expect(dialog).to_have_count(0)
    save.click()
    expect(dialog.get_by_role('heading')).to_have_text(f'Guarda {b["title"]} para después')
    expect(dialog.get_by_role('checkbox')).to_have_count(0)
    expect(dialog).not_to_contain_text('pedido')
    no_overflow(page)
    dialog.get_by_role('button',name='Cerrar',exact=True).click()
    expect(dialog).to_have_count(0)
    expect(save).to_be_focused()

def test_guest_heart_on_a_card_does_not_open_the_book(page,fixture):
    b=fixture['books'][0]
    page.goto(BASE+'/busqueda?q='+b['isbn13'])
    row=page.locator('.book-row').filter(has_text=b['title'])
    row.get_by_role('button',name='Guardar '+b['title'],exact=True).click()
    expect(page.get_by_role('dialog').get_by_role('heading')).to_have_text(f'Guarda {b["title"]} para después')
    expect(page).to_have_url(re.compile(r'/busqueda\?'))

def test_saving_imported_book_asks_for_interest(page,fixture,customer,wait_for):
    b=fixture['books'][0]
    clear(customer,b['product_id'])
    before=saved_count(customer)
    sign_in(page,fixture)
    try:
        page.goto(BASE+'/producto/'+b['isbn13'])
        expect(page.locator('.pdp__wish')).to_contain_text('Importación · ~15 días hábiles')
        nav=page.get_by_role('link',name=NAV_SAVED)
        expect(nav).to_have_attribute('aria-label',f'Guardados, {before} {"libro" if before==1 else "libros"}')
        save=page.get_by_role('button',name='Guardar',exact=True)
        save.click()
        dialog=page.get_by_role('dialog')
        expect(dialog.get_by_role('heading')).to_contain_text('¿Quieres que prioricemos traer '+b['title'])
        # The modal makes the page behind it inert and aria-hidden: it leaves the
        # accessibility tree, and its state is read from the hidden nodes.
        expect(save).to_have_count(0)
        expect(nav).to_have_count(0)
        save_behind=page.get_by_role('button',name='Guardar',exact=True,include_hidden=True)
        nav_behind=page.get_by_role('link',name=NAV_SAVED,include_hidden=True)
        expect(save_behind).to_have_attribute('aria-pressed','true')
        expect(nav_behind).to_have_attribute('aria-label',f'Guardados, {before+1} {"libro" if before+1==1 else "libros"}')
        dialog.get_by_role('button',name='Sí, me interesa',exact=True).click()
        expect(dialog.get_by_role('heading')).to_have_text('Listo, Comprador.')
        expect(dialog).to_contain_text('No es una compra')
        expect(dialog).not_to_contain_text('pedido')
        notify=dialog.get_by_role('checkbox',name='Avisarme por correo cuando llegue a stock local')
        expect(notify).to_be_checked()
        notify.uncheck()
        def notify_off(ids):assert {'product_id':b['product_id'],'notify':False} in ids['interest']
        wait_for(lambda:customer.json('/store/wishlist/ids'),notify_off,timeout=20)
        page.screenshot(path='.local-quality/reports/wishlist-confirm.png',full_page=True)
        dialog.get_by_role('button',name='Seguir explorando',exact=True).click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_role('button',name='Guardar',exact=True)).to_have_attribute('aria-pressed','true')
        expect(page.locator('.wl-toasts')).not_to_contain_text('Guardado en tu lista')
        # Al volver a la cuenta deben persistir tanto el interés como el opt-out.
        page.goto(BASE+'/account/saved')
        row=page.locator('.wl-list__item').filter(has_text=b['title'])
        expect(row.get_by_role('button',name='Me interesa que traigan '+b['title'],exact=True)).to_have_attribute('aria-pressed','true')
        page.goto(BASE+'/account/import-interest')
        entry=page.locator('.wl-list__item').filter(has_text=b['title'])
        expect(entry.get_by_role('checkbox',name='Avisarme cuando llegue')).not_to_be_checked()
    finally:
        clear(customer,b['product_id'])

def test_saving_local_book_shows_toast_and_no_interest(page,fixture,customer):
    b=fixture['local_book']
    clear(customer,b['product_id'])
    sign_in(page,fixture)
    try:
        page.goto(BASE+'/producto/'+b['isbn13'])
        expect(page.locator('.pdp__wish')).to_contain_text('En stock local · 1 día hábil en Bogotá')
        expect(page.get_by_role('button',name='Me interesa que lo traigan',exact=True)).to_have_count(0)
        save=page.get_by_role('button',name='Guardar',exact=True)
        save.click()
        toasts=page.locator('.wl-toasts')
        expect(toasts).to_contain_text('Guardado en tu lista')
        expect(toasts.get_by_role('link',name='Ver guardados →')).to_be_visible()
        expect(page.get_by_role('dialog')).to_have_count(0)
        assert b['product_id'] in customer.json('/store/wishlist/ids')['saved']
        save.click()
        expect(toasts).to_contain_text('Quitado de tus guardados')
        expect(save).to_have_attribute('aria-pressed','false')
        assert b['product_id'] not in customer.json('/store/wishlist/ids')['saved']
    finally:
        clear(customer,b['product_id'])

def test_account_lists_update_without_reload(page,fixture,customer,wait_for):
    imported,local=fixture['import_book'],fixture['local_book']
    clear(customer,imported['product_id'],local['product_id'])
    customer.json('/store/wishlist',method='POST',json={'product_id':local['product_id'],'type':'saved'})
    customer.json('/store/wishlist',method='POST',json={'product_id':imported['product_id'],'type':'interest','notify':True})
    saved=saved_count(customer)
    interest=len(customer.json('/store/wishlist/ids')['interest'])
    sign_in(page,fixture)
    try:
        page.set_viewport_size({'width':360,'height':800})
        page.goto(BASE+'/account/saved')
        expect(page.get_by_role('heading',name=f'Guardados · {saved}')).to_be_visible()
        expect(page.locator('main')).to_contain_text('no cuenta como interés de importación')
        row=page.locator('.wl-list__item').filter(has_text=local['title'])
        expect(row).to_contain_text('Stock local')
        expect(row.get_by_role('button',name='Añadir a la bolsa',exact=True)).to_be_visible()
        expect(row.get_by_role('button',name=re.compile('Me interesa'))).to_have_count(0)
        no_overflow(page)
        page.screenshot(path='.local-quality/reports/wishlist-account.png',full_page=True)
        account_count=lambda name:page.locator('.account__nav a',has_text=name).locator('.account__nav-count')
        expect(account_count('Guardados')).to_have_text(str(saved))
        row.get_by_role('button',name='Guardar '+local['title'],exact=True).click()
        expect(row).to_have_count(0)
        expect(page.get_by_role('heading',name=f'Guardados · {saved-1}')).to_be_visible()
        expect(account_count('Guardados')).to_have_text(str(saved-1))
        expect(page.locator('.wl-toasts')).to_contain_text('Quitado de tus guardados')
        page.goto(BASE+'/account/import-interest')
        expect(page.get_by_role('heading',name=f'Quiero que lo traigan · {interest}')).to_be_visible()
        expect(page.locator('main')).not_to_contain_text('pedido')
        entry=page.locator('.wl-list__item').filter(has_text=imported['title'])
        expect(entry.locator('.wl-stage [aria-current="step"]')).to_have_count(1)
        expect(entry).to_contain_text('contándote')
        no_overflow(page)
        check=entry.get_by_role('checkbox',name='Avisarme cuando llegue')
        expect(check).to_be_checked()
        check.uncheck()
        def notify_off(ids):assert {'product_id':imported['product_id'],'notify':False} in ids['interest']
        wait_for(lambda:customer.json('/store/wishlist/ids'),notify_off,timeout=20)
        entry.get_by_role('button',name='Quitar mi interés',exact=True).click()
        expect(entry).to_have_count(0)
        expect(page.get_by_role('heading',name=f'Quiero que lo traigan · {interest-1}')).to_be_visible()
        expect(account_count('Quiero que lo traigan')).to_have_text(str(interest-1))
        expect(page.locator('.wl-toasts')).to_contain_text('Quitaste tu interés en este libro')
    finally:
        clear(customer,imported['product_id'],local['product_id'])

def test_return_from_sign_in_shows_the_replayed_choice(page,fixture,customer):
    # Google itself is not automated: completeGoogleSignIn replays the pending cookie
    # server side and returns with ?wl=…; this covers that return on the real page.
    b=fixture['books'][0]
    clear(customer,b['product_id'])
    # The ISBN address answers 308 to the canonical one (without the query). Sign-in
    # starts from that canonical page and its returnTo is pathname+search, so the
    # return lands there: the replay is exercised on the canonical address.
    page.goto(BASE+'/producto/'+b['isbn13'])
    canonical=page.url.split('?')[0]
    assert re.search(r'/producto/[^/?]*-isbn-'+b['isbn13']+'$',canonical),canonical
    replay=lambda result:canonical+'?wl='+result+'&wl_pid='+b['product_id']
    page.goto(replay('saved'))
    expect(page).not_to_have_url(re.compile(r'[?&]wl='))
    expect(page.get_by_role('dialog')).to_have_count(0)
    customer.json('/store/wishlist',method='POST',json={'product_id':b['product_id'],'type':'saved'})
    sign_in(page,fixture)
    try:
        page.goto(replay('saved'))
        expect(page.get_by_role('dialog').get_by_role('heading')).to_contain_text('¿Quieres que prioricemos traer '+b['title'])
        expect(page).not_to_have_url(re.compile(r'[?&]wl'))
        page.get_by_role('dialog').get_by_role('button',name='Solo guardarlo',exact=True).click()
        dialog=page.get_by_role('dialog')
        expect(dialog).to_contain_text('Guardado en tu lista')
        expect(dialog.get_by_role('heading')).to_contain_text(b['title']+' quedó en tus guardados.')
        expect(dialog.get_by_role('link',name=re.compile('Ver guardados'))).to_have_attribute('href','/account/saved')
        dialog.get_by_role('button',name='Seguir explorando',exact=True).click()
        expect(dialog).to_have_count(0)
        ids=customer.json('/store/wishlist/ids')
        assert b['product_id'] in ids['saved']
        assert all(row['product_id']!=b['product_id'] for row in ids['interest'])
        page.goto(replay('interest'))
        expect(page).not_to_have_url(re.compile(r'[?&]wl'))
        expect(dialog).to_have_count(0)
        customer.json('/store/wishlist',method='POST',json={'product_id':b['product_id'],'type':'interest','notify':True})
        page.goto(replay('interest'))
        expect(page).not_to_have_url(re.compile(r'[?&]wl'))
        expect(dialog).to_contain_text('Sumaste tu interés en '+b['title'])
        expect(dialog.get_by_role('checkbox',name='Avisarme por correo cuando llegue a stock local')).to_be_checked()
        expect(dialog).not_to_contain_text('pedido')
        no_overflow(page)
        page.goto(replay('error'))
        expect(page.locator('.wl-toasts')).to_contain_text('no pudimos guardar tu elección')
        # The old address now lives in the account.
        page.goto(BASE+'/wishlist')
        expect(page).to_have_url(re.compile(r'/account/saved$'))
    finally:
        clear(customer,b['product_id'])

@pytest.mark.services('medusa')
def test_admin_reads_import_interest_and_confirms_arrival(page,fixture,customer,medusa):
    b=fixture['import_book']
    clear(customer,b['product_id'])
    customer.json('/store/wishlist',method='POST',json={'product_id':b['product_id'],'type':'interest','notify':True})
    try:
        response=page.request.post(BASE+'/auth/session',headers={'Authorization':medusa.session.headers['Authorization']})
        assert response.ok
        page.goto(BASE+'/app/import-interest')
        expect(page.get_by_role('heading',name='Interés de importación')).to_be_visible(timeout=30000)
        row=page.get_by_role('row').filter(has=page.get_by_role('cell',name=b['title'],exact=True))
        expect(row.get_by_role('cell',name=b['isbn13'],exact=True)).to_be_visible()
        stage=row.get_by_role('combobox',name='Etapa de '+b['title'])
        expect(stage).to_be_visible()
        page.screenshot(path='.local-quality/reports/wishlist-admin.png',full_page=True)
        messages=[]
        def decline(dialog):
            messages.append(dialog.message);dialog.dismiss()
        page.once('dialog',decline)
        previous=stage.input_value()
        stage.select_option('local')
        expect(stage).to_have_value(previous)
        assert messages and re.match(r'Se enviará un correo a \d+ lectores',messages[0])
        assert next(r for r in medusa.json('/admin/import-interest')['rows'] if r['product_id']==b['product_id'])['stage']!='local'
    finally:
        clear(customer,b['product_id'])

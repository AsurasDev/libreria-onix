"""Regresiones prioritarias de cuenta y diálogos (issues #4 y #10).

#4: Buscar -> Guardar sin sesión abría un segundo diálogo, pero los dos atrapaban
Tab (el foco quedaba siempre en «Cerrar»), Escape cerraba ambos y la página quedaba
con overflow hidden. Evidencia: .local-quality/functional-audit-20261101/reports/
focused-final-results.json (nested-modal-keyboard).

#10: retrieveCustomer/listCustomerAddresses usaban force-cache con el bearer como
clave; con el JWT ya expirado (Medusa responde 401) la tienda seguía mostrando el
perfil y las direcciones guardadas en caché.

Todo corre contra la tienda, Medusa y PostgreSQL reales del Compose. El token corto
se firma en memoria con el JWT_SECRET QA-only declarado en compose.yaml, a partir de
las claims del comprador ficticio; no se modifican fixtures en disco.
"""
import base64
import hashlib
import hmac
import json
import time
import uuid

import pytest
from playwright.sync_api import expect

BASE = 'https://storefront-tls:8443'
pytestmark = [pytest.mark.e2e, pytest.mark.smoke, pytest.mark.services('storefront', 'medusa')]

# Secreto exclusivo del Compose de calidad (test/quality/compose.yaml); nunca el productivo.
QA_JWT_SECRET = b'quality-local-jwt-not-production'
SHORT_TOKEN_SECONDS = 20


def b64url(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()


def short_customer_token(fixture_token, lifetime):
    """Mismas claims que el token del comprador ficticio, con iat/exp de pocos segundos."""
    claims = json.loads(base64.urlsafe_b64decode(fixture_token.split('.')[1] + '=' * (-len(fixture_token.split('.')[1]) % 4)))
    now = int(time.time())
    claims.update(iat=now, exp=now + lifetime)
    head = b64url(json.dumps({'alg': 'HS256', 'typ': 'JWT'}, separators=(',', ':')).encode())
    body = b64url(json.dumps(claims, separators=(',', ':')).encode())
    signature = hmac.new(QA_JWT_SECRET, f'{head}.{body}'.encode(), hashlib.sha256).digest()
    return f'{head}.{body}.{b64url(signature)}', claims['exp']


def active_element(page):
    return page.evaluate('''() => {
      const el = document.activeElement
      const dialog = el && el.closest('[role=dialog]')
      return {label: el && (el.getAttribute('aria-label') || el.textContent.trim()),
              dialog: dialog ? dialog.className : null}
    }''')


@pytest.mark.parametrize('width,height', [(1280, 900), (390, 844)])
def test_issue4_nested_search_and_save_dialogs_keep_one_keyboard_owner(page, fixture, width, height):
    page.set_viewport_size({'width': width, 'height': height})
    book = fixture['books'][0]
    page.goto(BASE + '/')
    opener = page.locator('button[aria-label="Buscar"]:visible')
    opener.click()
    search = page.locator('.search[role=dialog]')
    expect(search).to_be_visible()
    search.locator('input').first.fill(book['isbn13'])
    heart = search.get_by_role('button', name='Guardar ' + book['title'], exact=True)
    heart.click()

    wish = page.locator('.wish-modal__panel[role=dialog]')
    expect(wish.get_by_role('heading')).to_have_text(f'Guarda {book["title"]} para después')
    expect(page.locator('[role=dialog]')).to_have_count(2)
    expect(search).to_have_attribute('inert', '')
    expect(wish.get_by_role('button', name='Cerrar', exact=True)).to_be_focused()

    # Tab recorre el diálogo superior; no queda clavado en «Cerrar».
    sequence = []
    for _ in range(3):
        page.keyboard.press('Tab')
        sequence.append(active_element(page))
    assert all('wish-modal__panel' in (step['dialog'] or '') for step in sequence), sequence
    labels = [step['label'] for step in sequence]
    # El diálogo de acceso ofrece Google y Cerrar. Dos vueltas comprueban
    # que Tab y Mayús+Tab no escapen al buscador que sigue detrás.
    assert labels == ['Continuar con Google', 'Cerrar', 'Continuar con Google'], labels
    for label in ('Cerrar', 'Continuar con Google', 'Cerrar'):
        page.keyboard.press('Shift+Tab')
        active = active_element(page)
        assert 'wish-modal__panel' in active['dialog'] and active['label'] == label, active

    # Escape cierra solo el superior: el buscador sigue abierto, usable y con foco en el corazón.
    page.keyboard.press('Escape')
    expect(wish).to_have_count(0)
    expect(search).to_be_visible()
    expect(search).not_to_have_attribute('inert', '')
    expect(heart).to_be_focused()
    assert page.evaluate('document.body.style.overflow') == 'hidden'
    page.keyboard.press('Shift+Tab')
    assert 'search' in (active_element(page)['dialog'] or ''), 'el buscador vuelve a manejar Tab'

    # Escape cierra el último: página restaurada, sin inert, scroll libre y foco en el botón Buscar.
    page.keyboard.press('Escape')
    expect(page.locator('[role=dialog]')).to_have_count(0)
    expect(opener).to_be_focused()
    assert page.evaluate('document.body.style.overflow') == ''
    assert page.evaluate("document.querySelectorAll('[inert]').length") == 0
    assert page.evaluate("document.querySelector('nav.nav').closest('[aria-hidden=true]') === null")
    page.mouse.wheel(0, 400)
    page.wait_for_function('scrollY > 0', timeout=5000)

    # Un nuevo ciclo no hereda listeners: un solo Escape cierra un solo diálogo.
    opener.click()
    expect(search).to_be_visible()
    page.keyboard.press('Escape')
    expect(search).to_have_count(0)
    assert page.evaluate('document.body.style.overflow') == ''


def test_issue10_expired_session_never_serves_cached_profile_or_addresses(page, fixture, customer, store, wait_for):
    me = customer.json('/store/customers/me')['customer']
    marker = f'Calle QA sesion {uuid.uuid4().hex[:10]}'
    customer.request('/store/customers/me/addresses', method='POST', json={
        'first_name': 'Comprador', 'last_name': 'QA', 'address_1': marker, 'city': 'Bogotá',
        'country_code': 'co', 'phone': '3000000000',
    })
    addresses = customer.json('/store/customers/me/addresses?limit=100')['addresses']
    address_id = next(a['id'] for a in addresses if a['address_1'] == marker)
    try:
        token, expires_at = short_customer_token(fixture['customer_token'], SHORT_TOKEN_SECONDS)
        short = {'x-publishable-api-key': fixture['publishable_key'], 'Authorization': 'Bearer ' + token}
        store.request('/store/customers/me', headers=short)  # válido para el backend real ahora
        page.context.add_cookies([{'name': '_medusa_jwt', 'value': token, 'url': BASE,
                                   'httpOnly': True, 'secure': True, 'sameSite': 'Lax'}])

        # Con sesión válida se ven los datos privados (y la versión vieja los dejaba en caché).
        page.goto(BASE + '/account/profile')
        expect(page.locator('input[name=email]')).to_have_value(me['email'])
        page.goto(BASE + '/account/addresses')
        expect(page.get_by_text(marker)).to_be_visible()
        assert time.time() < expires_at, 'El recorrido válido debe terminar antes de que expire el token corto'

        # Expiración real: el backend ya rechaza el token.
        time.sleep(max(0, expires_at - time.time()) + 1)
        wait_for(lambda: store.request('/store/customers/me', headers=short, expected=401), lambda _: None, timeout=15)

        for path in ('/account/profile', '/account/addresses', '/account/orders', '/account/saved', '/account/import-interest', '/account'):
            response = page.goto(BASE + path)
            assert response.status == 200, f'{path}: HTTP {response.status} (debe pedir login, no 404)'
            expect(page.get_by_test_id('login-page')).to_be_visible()
            expect(page.get_by_test_id('google-sign-in-button')).to_be_enabled()
            html = page.content()
            assert me['email'] not in html, f'{path} filtra el correo con sesión expirada'
            assert marker not in html, f'{path} filtra direcciones con sesión expirada'
            expect(page.locator('input[name=email]')).to_have_count(0)

        # Los accesos públicos siguen funcionando con la cookie expirada.
        book = fixture['books'][0]
        response = page.goto(BASE + '/producto/' + book['isbn13'])
        assert response.status == 200
        expect(page.get_by_text(book['title']).first).to_be_visible()
    finally:
        customer.request('/store/customers/me/addresses/' + address_id, method='DELETE')

"""Regresiones de cuenta (issues #7, #12 y #13) contra tienda y Medusa reales.

#7: el callback de Google redirigía con ?error=… pero el login no mostraba nada y se
perdía next=checkout. No se contacta a Google: se llega al callback real con el
error que Google devuelve (access_denied) o sin code/state.
#12: address_name del formulario no llegaba a add/updateCustomerAddress.
#13: if (phone) impedía borrar el celular intencionalmente.

Los formularios se localizan por name (otra corrección ajusta sus etiquetas) y la
persistencia se lee de la API store de Medusa con el comprador ficticio.
"""
import re
import uuid

import pytest
from playwright.sync_api import expect

BASE = 'https://storefront-tls:8443'
pytestmark = [pytest.mark.e2e, pytest.mark.smoke, pytest.mark.services('storefront', 'medusa')]


def sign_in(page, fixture):
    page.context.add_cookies([{'name': '_medusa_jwt', 'value': fixture['customer_token'], 'url': BASE,
                               'httpOnly': True, 'secure': True, 'sameSite': 'Lax'}])


def addresses(customer):
    return customer.json('/store/customers/me/addresses?limit=100&fields=%2Baddress_name')['addresses']


def test_issue7_google_callback_errors_are_announced_and_keep_checkout(page):
    # Código conocido desde el callback real: texto fijo, accesible y con reintento.
    page.goto(BASE + '/auth/google/callback?error=server_error&error_description=leak-token-XYZ')
    expect(page).to_have_url(re.compile(r'/account\?error=google_auth_failed$'))
    alert = page.get_by_role('alert').filter(has_text='Google')
    expect(alert).to_contain_text('Google no pudo confirmar tu identidad')
    expect(page.get_by_test_id('google-sign-in-button')).to_be_enabled()
    assert 'leak-token-XYZ' not in page.content()

    # Cancelación durante un login iniciado desde el pago: vuelve con next=checkout.
    page.context.add_cookies([{'name': '_login_destination', 'value': 'checkout', 'url': BASE,
                               'httpOnly': True, 'secure': True, 'sameSite': 'Lax'}])
    page.goto(BASE + '/auth/google/callback?error=access_denied&code=SECRET-CODE-123&state=SECRET-STATE-456')
    expect(page).to_have_url(re.compile(r'/account\?error=google_cancelled&next=checkout$'))
    expect(page.get_by_test_id('login-error')).to_contain_text('Cancelaste el inicio de sesión con Google')
    expect(page.locator('.account-auth')).to_contain_text('Para comprar necesitas una cuenta')
    expect(page.get_by_test_id('google-sign-in-button')).to_be_enabled()
    html = page.content()
    assert 'SECRET-CODE-123' not in html and 'SECRET-STATE-456' not in html and 'SECRET' not in page.url

    # Código desconocido o inyectado: ningún mensaje reflejado.
    page.goto(BASE + '/account?error=%3Cscript%3Ealert(1)%3C%2Fscript%3E')
    expect(page.get_by_test_id('login-page')).to_be_visible()
    expect(page.get_by_test_id('login-error')).to_have_count(0)
    assert '<script>alert(1)' not in page.content()


def test_issue12_13_address_label_persists_and_phone_can_be_cleared(page, fixture, customer, wait_for):
    tag = uuid.uuid4().hex[:8]
    existing = f'Carrera QA {tag} # 1-2'
    created = f'Avenida QA {tag} # 3-4'
    customer.request('/store/customers/me/addresses', method='POST', json={
        'first_name': 'Comprador', 'last_name': 'QA', 'address_1': existing, 'address_2': 'Apto 101',
        'city': 'Bogotá', 'province': 'Bogotá D.C.', 'postal_code': '110111', 'country_code': 'co',
        'phone': '3001234567',
    })
    try:
        sign_in(page, fixture)
        page.goto(BASE + '/account/addresses')

        # Edición: nueva etiqueta y celular vacío; el resto se conserva.
        card = page.locator('.address-card').filter(has_text=existing)
        card.get_by_role('button', name='Editar', exact=True).click()
        # The address text becomes an input value while editing, so the text
        # filter no longer identifies the card. Resolve the single open form.
        form = page.locator('form.address-form')
        expect(form).to_have_count(1)
        expect(form.locator('input[name=phone]')).to_have_value('3001234567')
        form.locator('input[name=address_name]').fill(f'Oficina {tag}')
        form.locator('input[name=phone]').fill('')
        form.locator('button[type=submit]').click()

        def edited(rows):
            row = next((a for a in rows if a['address_1'] == existing), None)
            assert row is not None, 'Falta la dirección editada'
            assert row['address_name'] == f'Oficina {tag}', row['address_name']
            assert not row['phone'], row['phone']
            assert (row['first_name'], row['last_name'], row['address_2'], row['city'], row['province'], row['postal_code']) == \
                ('Comprador', 'QA', 'Apto 101', 'Bogotá', 'Bogotá D.C.', '110111')
        wait_for(lambda: addresses(customer), edited, timeout=30)

        # Alta: la etiqueta del formulario también se guarda.
        page.goto(BASE + '/account/addresses')
        expect(page.locator('.address-card').filter(has_text=existing)).to_contain_text(f'Oficina {tag}')
        page.locator('button.address-card--new').click()
        form = page.locator('form.address-form').last
        for name, value in (('address_name', f'Casa {tag}'), ('first_name', 'Comprador'), ('last_name', 'QA'),
                            ('address_1', created), ('city', 'Medellín'), ('phone', '3109876543')):
            form.locator(f'input[name={name}]').fill(value)
        form.locator('button[type=submit]').click()

        def added(rows):
            row = next((a for a in rows if a['address_1'] == created), None)
            assert row is not None, 'El alta todavía no se ha propagado'
            assert row['address_name'] == f'Casa {tag}', row['address_name']
            assert row['phone'] == '3109876543'
        wait_for(lambda: addresses(customer), added, timeout=30)
    finally:
        for row in addresses(customer):
            if tag in (row['address_1'] or ''):
                customer.request('/store/customers/me/addresses/' + row['id'], method='DELETE')

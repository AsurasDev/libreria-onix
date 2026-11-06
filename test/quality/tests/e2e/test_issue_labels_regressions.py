"""Regresión de la issue #11: etiquetas de perfil y direcciones asociadas.

Cada etiqueta visible debe nombrar su campo (get_by_label) y llevar el foco
al pulsarla. En direcciones pueden convivir el formulario de edición y el de
alta: los id deben ser únicos por instancia y cada etiqueta apuntar a su
propio formulario. No guarda formularios: basta la asociación real del DOM.
"""
import base64
import hashlib
import hmac
import json
import re
import uuid

import pytest
from playwright.sync_api import expect

from conftest import API

BASE = 'https://storefront-tls:8443'
pytestmark = [pytest.mark.e2e, pytest.mark.smoke, pytest.mark.services('storefront', 'medusa')]

PROFILE_FIELDS = [('Nombre', 'first_name'), ('Apellido', 'last_name'), ('Correo', 'email'), ('Celular', 'phone')]
ADDRESS_FIELDS = [
    ('Etiqueta', 'address_name'), ('Nombre', 'first_name'), ('Apellido', 'last_name'),
    ('Dirección', 'address_1'), ('Apto / Interior', 'address_2'), ('Ciudad', 'city'),
    ('Departamento', 'province'), ('Código postal', 'postal_code'), ('Celular', 'phone'),
]

ASSOCIATION = '''(form) => {
  const labels = Array.from(form.querySelectorAll('label'));
  return labels.map(l => ({text: l.textContent.trim(), control: l.control ? l.control.name : null,
    sameForm: !!l.control && l.control.form === form, htmlFor: l.htmlFor}));
}'''
UNIQUE_IDS = '''() => { const ids = Array.from(document.querySelectorAll('[id]')).map(e => e.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i); }'''


@pytest.fixture
def buyer(fixture):
    """Fresh fictitious customer (local Compose only), with one saved address."""
    email = 'labels-' + uuid.uuid4().hex + '@example.com'
    store = API('http://medusa:9000', headers={'x-publishable-api-key': fixture['publishable_key']})
    # Google is the only public customer provider: as in test_editorial, create a
    # native identity and sign only the OAuth boundary with the local QA key.
    token = store.json('/auth/user/emailpass/register', method='POST', json={'email': email, 'password': 'Local-registration-only-2026!'})['token']
    header, payload, _ = token.split('.')
    claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
    claims.update(actor_type='customer', user_metadata={'email': email})
    payload = base64.urlsafe_b64encode(json.dumps(claims, separators=(',', ':')).encode()).decode().rstrip('=')
    unsigned = header + '.' + payload
    signature = base64.urlsafe_b64encode(hmac.new(b'quality-local-jwt-not-production', unsigned.encode(), hashlib.sha256).digest()).decode().rstrip('=')
    client = API('http://medusa:9000', unsigned + '.' + signature, {'x-publishable-api-key': fixture['publishable_key']})
    client.json('/store/customers', method='POST', json={'email': email, 'first_name': 'Etiqueta', 'last_name': 'Ficticia', 'phone': '3000000000'})
    token = client.json('/auth/token/refresh', method='POST')['token']
    client.session.headers['Authorization'] = 'Bearer ' + token
    address = client.json('/store/customers/me/addresses', method='POST', json={
        'address_name': 'Casa QA', 'first_name': 'Etiqueta', 'last_name': 'Ficticia', 'address_1': 'Calle 1 # 2-3',
        'city': 'Bogotá', 'province': 'Bogotá D.C.', 'postal_code': '110111', 'country_code': 'co', 'phone': '3000000000',
    })['customer']['addresses'][0]
    yield {'email': email, 'token': token, 'address': address}
    client.request('/store/customers/me/addresses/' + address['id'], method='DELETE')


def sign_in(page, token):
    page.context.add_cookies([{'name': '_medusa_jwt', 'value': token, 'url': BASE, 'httpOnly': True, 'secure': True, 'sameSite': 'Lax'}])


def assert_labels(form, fields, skip_focus=()):
    associations = form.evaluate(ASSOCIATION)
    assert [(a['text'], a['control']) for a in associations] == fields, associations
    assert all(a['sameForm'] and a['htmlFor'] for a in associations), associations
    for text, name in fields:
        control = form.get_by_label(text, exact=True)
        expect(control).to_have_count(1)
        expect(control).to_have_attribute('name', name)
        if text in skip_focus:
            continue
        form.locator('label', has_text=re.compile('^' + re.escape(text) + '$')).click()
        expect(control).to_be_focused()


def test_profile_labels_name_and_focus_their_fields(page, buyer):
    sign_in(page, buyer['token'])
    page.goto(BASE + '/account/profile')
    form = page.locator('.account-profile form')
    expect(form).to_be_visible()
    assert_labels(form, PROFILE_FIELDS, skip_focus=('Correo',))
    expect(page.get_by_label('Nombre', exact=True)).to_have_value('Etiqueta')
    expect(page.get_by_label('Apellido', exact=True)).to_have_value('Ficticia')
    email = page.get_by_label('Correo', exact=True)
    expect(email).to_have_value(buyer['email'])
    expect(email).to_be_disabled()
    expect(page.get_by_label('Nombre', exact=True)).to_have_attribute('required', '')
    assert page.evaluate(UNIQUE_IDS) == []


@pytest.mark.parametrize('width,height', [(1280, 900), (390, 844)])
def test_address_edit_and_new_forms_keep_separate_labels(page, buyer, width, height):
    page.set_viewport_size({'width': width, 'height': height})
    sign_in(page, buyer['token'])
    page.goto(BASE + '/account/addresses')
    card = page.locator('.address-card').filter(has_text='Casa QA')
    card.get_by_role('button', name='Editar', exact=True).click()
    page.get_by_role('button', name='Agregar dirección').click()
    forms = page.locator('form.address-form')
    expect(forms).to_have_count(2)
    # The display label becomes an input value while editing.
    edit, new = forms.first, forms.last
    expect(edit).to_have_count(1)

    for form in (edit, new):
        assert_labels(form, ADDRESS_FIELDS)
    assert page.evaluate(UNIQUE_IDS) == []
    # Same visible label in both forms: page-wide lookup finds one field per form.
    expect(page.get_by_label('Etiqueta', exact=True)).to_have_count(2)

    expect(edit.get_by_label('Etiqueta', exact=True)).to_have_value(buyer['address']['address_name'])
    expect(edit.get_by_label('Dirección', exact=True)).to_have_value(buyer['address']['address_1'])
    expect(new.get_by_label('Etiqueta', exact=True)).to_have_value('')
    expect(new.get_by_label('Etiqueta', exact=True)).to_have_attribute('placeholder', 'Casa, Oficina…')
    for text in ('Nombre', 'Apellido', 'Dirección', 'Ciudad'):
        expect(new.get_by_label(text, exact=True)).to_have_attribute('required', '')

    # Typing through the label of the new form must not touch the edit form.
    new.locator('label', has_text=re.compile('^Ciudad$')).click()
    page.keyboard.type('Medellín')
    expect(new.get_by_label('Ciudad', exact=True)).to_have_value('Medellín')
    expect(edit.get_by_label('Ciudad', exact=True)).to_have_value(buyer['address']['city'])

    new.get_by_role('button', name='Cancelar', exact=True).click()
    expect(forms).to_have_count(1)
    assert_labels(edit, ADDRESS_FIELDS)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), "El formulario no debe desbordar horizontalmente"

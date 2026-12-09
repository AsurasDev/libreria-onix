from uuid import uuid4

import pytest
from conftest import API
from quality.catalog import synthetic_isbn

pytestmark=[pytest.mark.integration,pytest.mark.orchestration,pytest.mark.services('directus','akeneo','onix-sync','n8n')]


def test_directus_hook_reaches_n8n_and_akeneo_without_manual_destination_sync(directus,akeneo,source_books,wait_for):
    b=source_books[0]
    original=b['title'];changed=original+' · evento automático'
    webhook=API('http://n8n:5678')

    def probe_webhook():
        webhook.request('/healthz/readiness')
        return webhook.session.post(
            webhook.url + '/webhook/onix-directus-akeneo-v1',
            json={'event': 'items.update', 'collection': 'books'},
            timeout=30,
        )

    def check_registered(response):
        assert response.status_code not in (404, 503), 'n8n aún no atiende el webhook ONIX'

    response = wait_for(probe_webhook, check_registered)
    assert response.status_code >= 400, 'n8n aceptó un evento sin firma'

    isbn = synthetic_isbn(uuid4().int % 10**9)
    product_path = f'/api/rest/v1/products/{isbn}'
    akeneo.request(product_path, expected=404)
    draft = directus.json('/items/books', method='POST', json={
        'identity_key': f'erpnext:{isbn}',
        'record_reference': isbn,
        'isbn13': isbn,
        'catalog_status': 'draft',
        'product_form': 'BB',
        'active': False,
    })['data']
    try:
        def check_draft(product):
            assert product['identifier'] == isbn
            assert product['enabled'] is False
            assert product['values']['onix_product_form'][0]['data'] == 'BB'

        wait_for(lambda: akeneo.json(product_path), check_draft)
    finally:
        directus.request(f"/items/books/{draft['id']}", method='DELETE', expected=204)
        deleted = akeneo.session.delete(akeneo.url + product_path, timeout=30)
        assert deleted.status_code in (204, 404), f'Limpieza del borrador en Akeneo: HTTP {deleted.status_code}'

    try:
        directus.json('/items/books/'+b['id'],method='PATCH',json={'title':changed})
        def check(product):assert product['values']['onix_title'][0]['data']==changed
        wait_for(lambda:akeneo.json('/api/rest/v1/products/'+b['isbn13']),check)
    finally:
        directus.json('/items/books/'+b['id'],method='PATCH',json={'title':original})
        def restored(product):assert product['values']['onix_title'][0]['data']==original
        wait_for(lambda:akeneo.json('/api/rest/v1/products/'+b['isbn13']),restored)

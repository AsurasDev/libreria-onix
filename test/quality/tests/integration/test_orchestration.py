import pytest
from conftest import API

pytestmark=[pytest.mark.integration,pytest.mark.orchestration,pytest.mark.services('directus','akeneo','onix-sync','n8n')]


def test_directus_hook_reaches_n8n_and_akeneo_without_manual_destination_sync(directus,akeneo,source_books,wait_for):
    b=source_books[0]
    original=b['title'];changed=original+' · evento automático'
    webhook=API('http://n8n:5678')
    response=webhook.session.post(webhook.url+'/webhook/onix-directus-akeneo-v1',json={'event':'items.update','collection':'books'},timeout=30)
    assert response.status_code>=400, 'n8n aceptó un evento sin firma'
    try:
        directus.json('/items/books/'+b['id'],method='PATCH',json={'title':changed})
        def check(product):assert product['values']['onix_title'][0]['data']==changed
        wait_for(lambda:akeneo.json('/api/rest/v1/products/'+b['isbn13']),check)
    finally:
        directus.json('/items/books/'+b['id'],method='PATCH',json={'title':original})
        def restored(product):assert product['values']['onix_title'][0]['data']==original
        wait_for(lambda:akeneo.json('/api/rest/v1/products/'+b['isbn13']),restored)

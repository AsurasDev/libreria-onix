import os
from uuid import uuid4

import psycopg
import pytest
from conftest import API, STATE
from quality.catalog import clone_bibliography, synthetic_isbn

pytestmark=[pytest.mark.integration,pytest.mark.orchestration,pytest.mark.services('directus','akeneo','onix-sync','n8n')]


def test_directus_hook_reaches_n8n_and_akeneo_without_manual_destination_sync(directus,akeneo,source_books,wait_for,request):
    handoff = os.environ.get('QUALITY_THEMA_RESTART')
    if handoff:
        medusa = request.getfixturevalue('medusa') if os.environ['QUALITY_THEMA_RESTART_MEDUSA'] == '1' else None
        verify_thema_restart(directus, akeneo, request.getfixturevalue('onix_sync'), medusa,
                             source_books[0], wait_for, STATE/handoff)
        return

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
        'active': False,
    })['data']
    try:
        def check_draft(product):
            assert product['identifier'] == isbn
            assert product['enabled'] is False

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


def verify_thema_restart(directus, akeneo, onix_sync, medusa, sentinel, wait_for, handoff):
    isbn = synthetic_isbn(uuid4().int % 10**9)
    title = f'Materia tras reinicio {isbn}'
    flow = '/flows/6016979c-1c81-4e0c-a647-84120eb16d7c'
    product_path = f'/api/rest/v1/products/{isbn}'
    sentinel_path = f"/api/rest/v1/products/{sentinel['isbn13']}"
    assert directus.json(flow)['data']['status'] == 'active'

    # Set up a separate catalog product. The real Directus subject is the only
    # source mutation once the signed event hook has been restored.
    directus.json(flow, method='PATCH', json={'status': 'inactive'})
    try:
        book = directus.json('/items/books', method='POST', json={
            'identity_key': f'quality-thema-restart:{isbn}', 'record_reference': isbn,
            'isbn13': isbn, 'catalog_status': 'draft',
        })['data']
        clone_bibliography(directus, sentinel['id'], book['id'], isbn, title)
        onix_sync.json('/sync/products', method='POST', json={'isbns': [isbn]})
    finally:
        directus.json(flow, method='PATCH', json={'status': 'active'})

    # Directus reloads its listeners asynchronously after PATCH /flows.
    # Prove delivery on this disposable ISBN before sending the one-shot subject.
    probe_title = title + ' · flujo disponible'

    def read_probe():
        product = akeneo.json(product_path)
        if product['values']['onix_title'][0]['data'] != probe_title:
            directus.json('/items/books/' + book['id'], method='PATCH',
                          json={'isbn13': isbn, 'title': probe_title})
        return product

    def probe_arrived(product):
        assert product['values']['onix_title'][0]['data'] == probe_title

    wait_for(read_probe, probe_arrived, timeout=25)
    directus.json('/items/books/' + book['id'], method='PATCH', json={'isbn13': isbn, 'title': title})

    def restored(product):
        assert product['values']['onix_title'][0]['data'] == title

    def general_queue_idle(health):
        queue = health['queue']
        assert queue['running'] is False and queue['pending'] == 0

    wait_for(lambda: akeneo.json(product_path), restored)
    wait_for(lambda: onix_sync.json('/health'), general_queue_idle)

    def akeneo_subjects(product):
        return sorted(product['values']['onix_thema'][0]['data'])

    def medusa_product(handle):
        matches = medusa.json('/admin/products', params={
            'handle': handle, 'fields': 'id,status,updated_at,metadata',
        })['products']
        assert len(matches) == 1
        return matches[0]

    def medusa_ready(product, subjects):
        assert product['status'] == 'published' and product['metadata']['catalog_sync_status'] == 'ready'
        assert product['metadata']['directus_book_id'] == book['id']
        assert sorted(product['metadata']['subjects']) == subjects

    target_before = akeneo.json(product_path)
    sentinel_before = akeneo.json(sentinel_path)
    initial_codes = akeneo_subjects(target_before)
    code = 'FL'  # An existing Akeneo option, absent from the cloned source book.
    assert code not in initial_codes
    expected_codes = sorted([*initial_codes, code])
    inventory = None
    projected = None
    try:
        if medusa:
            sentinel_medusa = medusa_product(sentinel['isbn13'])
            location = next(row for row in medusa.json('/admin/stock-locations')['stock_locations']
                            if row['name'] == 'warehouse-co')
            inventory = medusa.json('/admin/inventory-items', method='POST', json={
                'sku': isbn, 'title': isbn, 'requires_shipping': True,
                'location_levels': [{'location_id': location['id'], 'stocked_quantity': 3}],
            })['inventory_item']
            projected = wait_for(lambda: medusa_product(isbn), lambda row: medusa_ready(row, initial_codes))

        def queue_ready(health):
            assert health['thema_sync']['ready'] is True

        wait_for(lambda: onix_sync.json('/health'), queue_ready)
        with psycopg.connect('host=directus-db dbname=quality user=quality password=quality',
                             autocommit=True, connect_timeout=10) as db:
            db.execute("SELECT pg_advisory_lock(hashtext('onix-sync'), hashtext('thema-projection'))")
            subject = directus.json('/items/book_subjects', method='POST', json={
                'book_id': book['id'], 'scheme_identifier': '93', 'scheme_version': '1.6',
                'subject_code': code, 'is_main': False,
            })['data']
            source_rows = directus.json('/items/book_subjects', params={
                'filter[book_id][_eq]': book['id'], 'fields': 'id,subject_code',
            })['data']
            assert sorted(row['subject_code'] for row in source_rows) == expected_codes
            assert subject['id'] in {row['id'] for row in source_rows}

            def pending():
                return db.execute(
                    'SELECT isbn, attempts, generation, next_attempt_at FROM onix_sync.thema_queue ORDER BY isbn',
                ).fetchall()

            def check_pending(rows):
                assert [row[:2] for row in rows] == [(isbn, 0)], 'Solo debe quedar encolado el ISBN afectado por la materia'

            before_restart = wait_for(pending, check_pending)
            assert akeneo.json(product_path) == target_before
            (handoff/'subject.new').write_text(subject['id'])
            (handoff/'subject.new').rename(handoff/'subject')

            def restarted(path):
                assert path.exists()

            restart_result = wait_for(lambda: handoff/'restarted', restarted, timeout=130)
            assert restart_result.read_text() == 'ok', 'El proceso de onix-sync no se reinició'
            assert pending() == before_restart, 'El reinicio cambió el trabajo guardado en PostgreSQL'
            assert akeneo.json(product_path) == target_before

        def akeneo_recovered(product):
            assert product['identifier'] == isbn
            assert akeneo_subjects(product) == expected_codes

        def queue_drained(health):
            assert health['thema_sync']['ready'] is True and health['thema_sync']['pending'] == 0

        wait_for(lambda: akeneo.json(product_path), akeneo_recovered)
        wait_for(lambda: onix_sync.json('/health'), queue_drained)
        assert akeneo.json(sentinel_path) == sentinel_before

        if medusa:
            medusa.json('/admin/inventory-items/' + inventory['id'], method='POST', json={'title': isbn + ' reconciliado'})
            current = wait_for(lambda: medusa_product(isbn), lambda row: medusa_ready(row, expected_codes))
            assert current['id'] == projected['id']
            assert medusa_product(sentinel['isbn13']) == sentinel_medusa
        destinations = 'Akeneo y Medusa' if medusa else 'Akeneo'
        print(f'El ISBN {isbn} conservó su fila tras reiniciar y recibió {expected_codes} en {destinations}. '
              f'El ISBN de control {sentinel["isbn13"]} conservó sus datos.')
    finally:
        if projected:
            medusa.request('/admin/products/' + projected['id'], method='DELETE')
        if inventory:
            medusa.request('/admin/inventory-items/' + inventory['id'], method='DELETE')
        directus.request('/items/books/' + book['id'], method='DELETE', expected=204)
        deleted = akeneo.session.delete(akeneo.url + product_path, timeout=30)
        assert deleted.status_code in (204, 404), f'Limpieza de Akeneo: HTTP {deleted.status_code}'

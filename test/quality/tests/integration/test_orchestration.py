import hashlib
import hmac
import json
import os
import re
import time
from uuid import uuid4

import psycopg
import pytest
from conftest import API, STATE
from quality.catalog import clone_bibliography, synthetic_isbn

pytestmark=[pytest.mark.integration,pytest.mark.orchestration,pytest.mark.services('directus','akeneo','onix-sync','n8n')]
MEDUSA_DB = 'host=medusa-db dbname=quality user=quality password=quality'
AKENEO_INBOX_LOCK = "hashtext('medusa'), hashtext('akeneo-product-update-inbox')"


def akeneo_signed_delivery(secret, body, expected, *, signed_body=None, direct_to_medusa=False, timestamp=None):
    timestamp = str(int(time.time()) if timestamp is None else timestamp)
    exact_body = body if signed_body is None else signed_body
    signature = hmac.new(secret.encode(), timestamp.encode() + b'.' + exact_body, hashlib.sha256).hexdigest()
    if direct_to_medusa:
        url, path = 'http://medusa:9000', '/admin/akeneo/webhook'
    else:
        url, path = 'http://n8n:5678', '/webhook/akeneo-medusa-events-v1'
    return API(url).request(path, method='POST', expected=expected, data=body, headers={
        'Content-Type': 'application/json',
        'X-Akeneo-Request-Timestamp': timestamp,
        'X-Akeneo-Request-Signature': signature,
    })


def akeneo_receipts(isbn):
    with psycopg.connect(MEDUSA_DB, connect_timeout=10) as db:
        return db.execute(
            'SELECT event_id::text, status, attempts FROM public.akeneo_product_update_inbox '
            'WHERE isbn = %s ORDER BY created_at, event_id',
            (isbn,),
        ).fetchall()


def test_directus_hook_reaches_n8n_and_akeneo_without_manual_destination_sync(directus,akeneo,source_books,wait_for,request):
    handoff = os.environ.get('QUALITY_THEMA_RESTART')
    if handoff:
        medusa = request.getfixturevalue('medusa') if os.environ['QUALITY_THEMA_RESTART_MEDUSA'] == '1' else None
        verify_thema_restart(directus, akeneo, request.getfixturevalue('onix_sync'), medusa,
                             source_books[0], wait_for, STATE/handoff,
                             os.environ.get('QUALITY_AKENEO_NATIVE_WEBHOOK_SECRET'))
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


def verify_thema_restart(directus, akeneo, onix_sync, medusa, sentinel, wait_for, handoff, native_secret=None):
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
            'handle': handle, 'fields': 'id,title,status,updated_at,metadata,variants.id,variants.sku',
        })['products']
        assert len(matches) == 1
        return matches[0]

    def medusa_ready(product, subjects):
        assert product['status'] == 'published' and product['metadata']['catalog_sync_status'] == 'ready'
        assert product['metadata']['directus_book_id'] == book['id']
        assert sorted(product['metadata']['subjects']) == subjects

    def unchanged_product_fields(product):
        return {**{key: product[key] for key in ('id', 'title', 'status', 'variants')},
                'metadata': {key: value for key, value in product['metadata'].items()
                             if key not in {'subjects', 'genre', 'collection_slug'}}}

    target_before = akeneo.json(product_path)
    sentinel_before = akeneo.json(sentinel_path)
    initial_codes = akeneo_subjects(target_before)
    code = 'FL'  # An existing Akeneo option, absent from the cloned source book.
    assert code not in initial_codes
    expected_codes = sorted([*initial_codes, code])
    inventory = None
    projected = None
    inbox_lock = None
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

        if native_secret:
            assert medusa is not None
            # Exact shape used by Akeneo's Test URL, separate from the native
            # product event emitted by the Akeneo process later in this case.
            akeneo_signed_delivery(native_secret + '-invalid', b'', 401)
            assert akeneo_signed_delivery(native_secret, b'', 200).json() == {'ok': True}
            rejected_id = str(uuid4())
            rejected = json.dumps({'events': [{
                'action': 'product.updated', 'event_id': rejected_id,
                'data': {'resource': {'identifier': isbn}},
            }]}).encode()
            invalid_signature = akeneo_signed_delivery(native_secret + '-invalid', rejected, 401)
            assert invalid_signature.json() == {'message': 'Firma de Akeneo inválida.'}
            expired_signature = akeneo_signed_delivery(native_secret, rejected, 401, timestamp=int(time.time()) - 600)
            assert expired_signature.json() == invalid_signature.json()

            # The native key grants access to n8n only. Medusa accepts a separate credential.
            direct_signature = akeneo_signed_delivery(native_secret, rejected, 401, direct_to_medusa=True)
            assert direct_signature.json() == {'message': 'Unauthorized webhook'}
            wrong_token = API('http://medusa:9000', token=native_secret).request(
                '/admin/akeneo/webhook', method='POST', expected=401, data=rejected,
                headers={'Content-Type': 'application/json'},
            )
            assert wrong_token.json() == direct_signature.json()
            assert all(row[0] != rejected_id for row in akeneo_receipts(isbn))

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
            if native_secret:
                def earlier_deliveries_processed(rows):
                    assert all(status not in {'pending', 'running'} for _, status, _ in rows)

                # The host has drained the sender while onix-sync is blocked.
                # Finish its setup receipts before arming the Medusa lock.
                earlier = wait_for(lambda: akeneo_receipts(isbn), earlier_deliveries_processed)
                earlier_receipts = {row[0] for row in earlier}
                inbox_lock = psycopg.connect(MEDUSA_DB, autocommit=True, connect_timeout=10)
                inbox_lock.execute(f'SELECT pg_advisory_lock({AKENEO_INBOX_LOCK})')
                before_projection = medusa_product(isbn)
                medusa_ready(before_projection, initial_codes)
                stock_path = '/admin/inventory-items/' + inventory['id'] + '/location-levels'
                before_stock = medusa.json(stock_path)['inventory_levels']

        def akeneo_recovered(product):
            assert product['identifier'] == isbn
            assert akeneo_subjects(product) == expected_codes

        def queue_drained(health):
            assert health['thema_sync']['ready'] is True and health['thema_sync']['pending'] == 0

        wait_for(lambda: akeneo.json(product_path), akeneo_recovered)
        wait_for(lambda: onix_sync.json('/health'), queue_drained)
        assert akeneo.json(sentinel_path) == sentinel_before

        if medusa:
            if native_secret:
                def native_pending(rows):
                    assert any(event_id not in earlier_receipts and (status, attempts) == ('pending', 0)
                               for event_id, status, attempts in rows)

                received = wait_for(lambda: akeneo_receipts(isbn), native_pending)
                pending_receipt = next(row for row in received if row[0] not in earlier_receipts and row[1:] == ('pending', 0))
                event_id = pending_receipt[0]
                (handoff/'medusa-request.new').write_text(f'{event_id} {isbn}')
                (handoff/'medusa-request.new').rename(handoff/'medusa-request')
                # The host reads Akeneo's delivery log before stopping Medusa.
                restart_result = wait_for(lambda: handoff/'medusa-restarted', restarted, timeout=170)
                assert restart_result.read_text() == 'ok', 'El proceso de Medusa no se reinició'
                assert [row for row in akeneo_receipts(isbn) if row[0] == event_id] == [pending_receipt]
                assert medusa_product(isbn) == before_projection
                inbox_lock.execute(f'SELECT pg_advisory_unlock({AKENEO_INBOX_LOCK})')

                def native_applied(rows):
                    assert any(row[0] == event_id and row[1] == 'applied' for row in rows)

                receipts = wait_for(lambda: akeneo_receipts(isbn), native_applied)
            else:
                medusa.json('/admin/inventory-items/' + inventory['id'], method='POST', json={'title': isbn + ' reconciliado'})
            current = wait_for(lambda: medusa_product(isbn), lambda row: medusa_ready(row, expected_codes))
            assert current['id'] == projected['id']
            assert medusa_product(sentinel['isbn13']) == sentinel_medusa
            if native_secret:
                assert current['updated_at'] != before_projection['updated_at']
                assert unchanged_product_fields(current) == unchanged_product_fields(before_projection)
                assert medusa.json(stock_path)['inventory_levels'] == before_stock
                native_receipt = next(row for row in receipts if row[0] == event_id)
                # Valid UTF-8 and whitespace in signed JSON must survive n8n byte
                # for byte, including insignificant whitespace after the object.
                duplicate = json.dumps({'events': [{
                    'action': 'product.updated', 'event_id': event_id, 'author': 'Edición · Bogotá',
                    'data': {'resource': {'identifier': isbn}},
                }]}, ensure_ascii=False, indent=2).encode() + b'\n'
                akeneo_signed_delivery(native_secret, duplicate + b' ', 401, signed_body=duplicate)
                duplicate_response = akeneo_signed_delivery(native_secret, duplicate, 202)
                assert duplicate_response.json() == {'accepted': 0, 'duplicates': 1}
                assert [row for row in akeneo_receipts(isbn) if row[0] == event_id] == [native_receipt]

                storefront = API('http://storefront:8000')

                def displays_subjects(page, subjects):
                    section = re.search(r'<dt>Temas</dt>\s*<dd class="specs__subjects">(.*?)</dd>', page.text, re.S)
                    assert section, 'La ficha real de Literaria no muestra Temas'
                    assert sorted(re.findall(r'<span>([^<>]+)</span>', section.group(1))) == subjects

                product_page = '/co/producto/' + isbn
                wait_for(lambda: storefront.request(product_page), lambda page: displays_subjects(page, expected_codes))

                # Let the first mutation settle in both queues. The second
                # change runs without a held lock, restart or Medusa admin write.
                (handoff/'native-followup').touch()
                settled = wait_for(lambda: handoff/'native-followup-ready', restarted)
                assert settled.read_text() == 'ok', 'El emisor de Akeneo no terminó las entregas anteriores'
                previous = wait_for(lambda: akeneo_receipts(isbn), earlier_deliveries_processed)
                previous_ids = {row[0] for row in previous}
                second_code = 'PDZ'  # A seeded Akeneo option unused by the clone.
                assert second_code not in expected_codes
                final_codes = sorted([*initial_codes, second_code])
                edited = directus.json('/items/book_subjects/' + subject['id'], method='PATCH',
                                      json={'subject_code': second_code})['data']
                assert edited['id'] == subject['id'] and edited['subject_code'] == second_code

                def akeneo_followup(product):
                    assert product['identifier'] == isbn and akeneo_subjects(product) == final_codes

                def native_followup(rows):
                    assert any(row[0] not in previous_ids and row[1] == 'applied' for row in rows)

                wait_for(lambda: akeneo.json(product_path), akeneo_followup)
                wait_for(lambda: onix_sync.json('/health'), queue_drained)
                followup_rows = wait_for(lambda: akeneo_receipts(isbn), native_followup)
                final_product = wait_for(lambda: medusa_product(isbn), lambda row: medusa_ready(row, final_codes))
                assert final_product['updated_at'] != current['updated_at']
                assert unchanged_product_fields(final_product) == unchanged_product_fields(before_projection)
                assert medusa.json(stock_path)['inventory_levels'] == before_stock
                assert medusa_product(sentinel['isbn13']) == sentinel_medusa
                assert akeneo.json(sentinel_path) == sentinel_before
                wait_for(lambda: storefront.request(product_page), lambda page: displays_subjects(page, final_codes))
                followup_event = next(row[0] for row in followup_rows if row[0] not in previous_ids and row[1] == 'applied')
                print(f'Medusa aplicó el segundo evento {followup_event} del ISBN {isbn} y Literaria mostró {final_codes}.')
        destinations = 'Akeneo y Medusa' if medusa else 'Akeneo'
        print(f'El ISBN {isbn} conservó su fila tras reiniciar y recibió {expected_codes} en {destinations}. '
              f'El ISBN de control {sentinel["isbn13"]} conservó sus datos.')
    finally:
        if inbox_lock is not None:
            inbox_lock.close()
        if projected:
            medusa.request('/admin/products/' + projected['id'], method='DELETE')
        if inventory:
            medusa.request('/admin/inventory-items/' + inventory['id'], method='DELETE')
        directus.request('/items/books/' + book['id'], method='DELETE', expected=204)
        deleted = akeneo.session.delete(akeneo.url + product_path, timeout=30)
        assert deleted.status_code in (204, 404), f'Limpieza de Akeneo: HTTP {deleted.status_code}'

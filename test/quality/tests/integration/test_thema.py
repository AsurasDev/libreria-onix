from uuid import UUID, uuid4

import pytest
from conftest import API
from quality.catalog import synthetic_isbn


@pytest.mark.integration
@pytest.mark.orchestration
@pytest.mark.services('directus', 'akeneo', 'onix-sync', 'n8n')
def test_synopsis_change_is_classified_through_n8n_with_fake_claude(directus, onix_sync, wait_for):
    webhook = API('http://n8n:5678')
    webhook.request('/healthz/readiness')

    def provisioned(health):
        assert health['thema_provision'] == 'ok'

    wait_for(lambda: onix_sync.json('/health'), provisioned)
    isbn = synthetic_isbn(901720000)
    book = directus.json('/items/books', method='POST', json={
        'identity_key': 'quality-thema:' + isbn,
        'record_reference': isbn, 'isbn13': isbn,
        'title': 'Novela histórica de prueba', 'catalog_status': 'draft',
    })['data']
    text = directus.json('/items/text_contents', method='POST', json={
        'book_id': book['id'], 'text_type': '03', 'language_code': 'spa',
        'content': 'Una novela histórica ambientada en el siglo diecinueve.',
    })['data']

    def subjects():
        return directus.json('/items/book_subjects', params={
            'filter[book_id][_eq]': book['id'],
            'fields': 'subject_code,is_main,origin,source_hash,classified_at',
        })['data']

    def verify(rows):
        assert len(rows) == 1
        subject, = rows
        assert subject['subject_code'] == 'FV'
        assert subject['is_main'] is True
        assert subject['origin'] == 'ai'
        assert subject['classified_at']
        context = onix_sync.json(f"/thema/books/{book['id']}/context")
        assert subject['source_hash'] == context['source_hash']
        assert context['skip_reason'] == 'sin-cambios'

    wait_for(subjects, verify)

    # After the native Directus event saves the subject, replay the signed webhook.
    response = webhook.session.post(
        webhook.url + '/webhook/onix-thema-v1', timeout=20,
        json={'collection': 'text_contents', 'event': 'items.create', 'key': text['id']},
        headers={'X-Onix-Webhook-Secret': 'quality-local-sync-secret'},
    )
    assert response.ok, response.status_code

    verify_sequential_batch(directus, onix_sync, webhook, wait_for)


def verify_sequential_batch(directus, onix_sync, webhook, wait_for):
    # Seed the books without their individual hooks. The signed event supplies
    # the four synopsis keys to the real resolver and the shared batch.
    flow_path = '/flows/26b68553-2919-49d2-a673-e086ef24b9fb'
    case_id = uuid4().hex
    first_text_id = uuid4().int & ~3
    book_ids, text_ids = [], []
    assert directus.json(flow_path)['data']['status'] == 'active'
    directus.json(flow_path, method='PATCH', json={'status': 'inactive'})
    try:
        for index in range(4):
            isbn = synthetic_isbn(int(case_id[:12], 16) + index)
            book = directus.json('/items/books', method='POST', json={
                'identity_key': 'quality-thema:' + isbn,
                'record_reference': isbn, 'isbn13': isbn,
                'title': 'Novela histórica del lote ' + str(index + 1), 'catalog_status': 'draft',
            })['data']
            book_ids.append(book['id'])
            content = '<p>&nbsp;</p>' if index == 0 else (
                'Una novela histórica ambientada en el siglo diecinueve. '
                f"THEMA_QA_BATCH:{case_id}:{book['id']}"
            )
            text = directus.json('/items/text_contents', method='POST', json={
                'id': str(UUID(int=first_text_id + index)),
                'book_id': book['id'], 'text_type': '03', 'language_code': 'spa',
                'content': content,
            })['data']
            text_ids.append(text['id'])
    finally:
        directus.json(flow_path, method='PATCH', json={'status': 'active'})

    event = {'collection': 'text_contents', 'event': 'items.create', 'keys': text_ids}
    resolved = onix_sync.json('/thema/events', method='POST', json=event)['items']
    assert [item['book_id'] for item in resolved] == book_ids
    blank = onix_sync.json(f'/thema/books/{book_ids[0]}/context')
    assert blank['needs_classification'] is False
    assert blank['skip_reason'] == 'sin-sinopsis'

    response = webhook.session.post(
        webhook.url + '/webhook/onix-thema-v1', timeout=20,
        json=event,
        headers={'X-Onix-Webhook-Secret': 'quality-local-sync-secret'},
    )
    assert response.ok, response.status_code

    def subjects():
        return directus.json('/items/book_subjects', params={
            'filter[book_id][_in]': ','.join(book_ids),
            'fields': 'book_id,subject_code,is_main,origin,classified_at',
        })['data']

    def verify(rows):
        # Skip the blank synopsis, save the first model result, handle the induced
        # error, and still save the last book. Check the destination's exact IDs.
        assert len(rows) == 2
        assert {subject['book_id'] for subject in rows} == {book_ids[1], book_ids[3]}
        for subject in rows:
            assert subject['subject_code'] == 'FV'
            assert subject['is_main'] is True
            assert subject['origin'] == 'ai'
            assert subject['classified_at']

    wait_for(subjects, verify)

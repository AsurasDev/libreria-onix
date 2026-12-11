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

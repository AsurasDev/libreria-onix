import pytest
from conftest import API
from quality.catalog import synthetic_isbn


@pytest.mark.integration
@pytest.mark.orchestration
@pytest.mark.services('directus', 'akeneo', 'onix-sync', 'n8n')
def test_synopsis_change_is_classified_through_n8n_with_fake_claude(directus, onix_sync, wait_for):
    webhook = API('http://n8n:5678')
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
    context = onix_sync.json(f"/thema/books/{book['id']}/context")
    assert context['needs_classification'] is True
    event = {'collection': 'text_contents', 'event': 'items.create', 'key': text['id']}

    def notify():
        webhook.request('/healthz/readiness')
        return webhook.session.post(
            webhook.url + '/webhook/onix-thema-v1', json=event, timeout=20,
            headers={'X-Onix-Webhook-Secret': 'quality-local-sync-secret'},
        )

    def accepted(response):
        assert response.ok, response.status_code

    wait_for(notify, accepted)

    def subjects():
        return directus.json('/items/book_subjects', params={
            'filter[book_id][_eq]': book['id'], 'fields': 'subject_code,origin',
        })['data']

    def verify(rows):
        assert rows == [{'subject_code': 'FV', 'origin': 'ai'}]

    wait_for(subjects, verify)

import json
import unittest
from unittest.mock import Mock, patch

import requests
from enrichment.directus import Directus
from enrichment.media_urls import safe_url


class DirectusTests(unittest.TestCase):
    def client(self):
        with patch('enrichment.directus.requests.Session') as session:
            api = Directus('https://directus.invalid///', 'qa-token')
        return api, session.return_value

    def response(self, status=200, data=None, empty=False):
        return Mock(status_code=status, ok=status < 400, content=b'' if empty else b'json',
                    json=Mock(return_value={'data': data, 'errors': [{'extensions': {'code': 'FORBIDDEN'}}]}))

    def test_credentials_and_successful_calls(self):
        with patch.dict('os.environ', {'DIRECTUS_URL': 'https://qa.invalid/', 'DIRECTUS_TOKEN': 'test-token'}), patch('enrichment.directus.requests.Session') as session:
            api = Directus()
            self.assertEqual(api.base, 'https://qa.invalid')
            session.return_value.headers.update.assert_called_with({'Authorization': 'Bearer test-token'})
        api, session = self.client()
        session.request.return_value = self.response(data=[{'id': 'one'}])
        self.assertEqual(api.rows('books', {'isbn13': {'_eq': '978'}}, fields='id'), [{'id': 'one'}])
        request = session.request.call_args
        self.assertEqual(request.args[:2], ('GET', 'https://directus.invalid/items/books'))
        self.assertEqual(json.loads(request.kwargs['params']['filter']), {'isbn13': {'_eq': '978'}})
        self.assertEqual(request.kwargs['params']['fields'], 'id')
        self.assertEqual(api.patch('books', 'one', {'title': 'Book'}), [{'id': 'one'}])
        self.assertEqual(session.request.call_args.args[0], 'PATCH')
        session.request.return_value = self.response(status=204, empty=True)
        self.assertIsNone(api.call('/items/books/one', 'DELETE'))

    @patch('enrichment.directus.time.sleep')
    def test_transient_statuses_retry_but_forbidden_and_exhaustion_fail(self, sleep):
        api, session = self.client()
        for status in [429, 502, 503, 504]:
            with self.subTest(status=status):
                sleep.reset_mock()
                session.request.side_effect = [self.response(status), self.response(status), self.response(data={'id': 'ok'})]
                self.assertEqual(api.call('/items/books'), {'id': 'ok'})
                self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2])
        session.request.side_effect = [self.response(403)]
        with self.assertRaisesRegex(RuntimeError, '403.*FORBIDDEN'):
            api.call('/items/books?token=should-not-leak')
        session.request.side_effect = [self.response(503)] * 3
        with self.assertRaisesRegex(RuntimeError, '503'):
            api.call('/items/books')

    @patch('enrichment.directus.time.sleep')
    def test_transport_errors_retry_and_never_expose_the_original_exception(self, _sleep):
        api, session = self.client()
        session.request.side_effect = [requests.Timeout('private payload'), self.response(data={'id': 'ok'})]
        self.assertEqual(api.call('/items/books'), {'id': 'ok'})
        session.request.side_effect = requests.ConnectionError('private payload')
        with self.assertRaisesRegex(RuntimeError, '^No fue posible conectar con Directus$'):
            api.call('/items/books')

    def test_ensure_is_idempotent_and_recovers_a_lost_create_response(self):
        api, _session = self.client()
        with patch.object(api, 'rows', return_value=[{'id': 'existing'}]), patch.object(api, 'call') as call:
            self.assertEqual(api.ensure('books', {'isbn': '978'}, {}, '978'), {'id': 'existing'})
            call.assert_not_called()
        ids = []
        for _ in range(2):
            with patch.object(api, 'rows', return_value=[]), patch.object(api, 'call', return_value={'id': 'created'}) as call:
                self.assertEqual(api.ensure('books', {}, {'title': 'Book'}, '978'), {'id': 'created'})
                ids.append(call.call_args.args[2]['id'])
        self.assertEqual(ids[0], ids[1])
        with patch.object(api, 'rows', side_effect=[[], [{'id': 'recovered'}]]), patch.object(api, 'call', side_effect=RuntimeError('lost reply')):
            self.assertEqual(api.ensure('books', {}, {}, '978'), {'id': 'recovered'})
        with patch.object(api, 'rows', return_value=[]), patch.object(api, 'call', side_effect=RuntimeError('failed')):
            with self.assertRaisesRegex(RuntimeError, 'failed'):
                api.ensure('books', {}, {}, '978')

    def test_media_imports_reuse_files_validate_images_and_recover_lost_replies(self):
        api, _session = self.client()
        hosts = ['cms.anagrama-ed.es', 'www.impedimenta.es', 'www.acantilado.es',
                 'www.editorialperiferica.com', 'www.librosdelasteroide.com', 'www.planetadelibros.com',
                 'www.trotta.es', 'abadaeditores.com']
        image = {'id': 'image', 'type': 'image/jpeg'}
        for host in hosts:
            url = 'https://' + host + '/image.jpg'
            operations = [lambda: api.import_cover(url, '978'),
                          lambda: api.import_portrait(url, 'Author', url, 'Photo credit'),
                          lambda: api.import_logo(url, 'Publisher')]
            for operation in operations:
                with self.subTest(host=host, operation=operation):
                    with patch.object(api, 'call', return_value=[image]) as call:
                        self.assertEqual(operation(), image)
                        self.assertEqual(call.call_count, 1)
                    with patch.object(api, 'call', side_effect=[[], image]) as call:
                        self.assertEqual(operation(), image)
                        self.assertEqual(call.call_args.args[0], '/files/import')
                    with patch.object(api, 'call', side_effect=[[], RuntimeError('lost'), [image]]):
                        self.assertEqual(operation(), image)
                    with patch.object(api, 'call', side_effect=[[], RuntimeError('failed'), []]):
                        with self.assertRaisesRegex(RuntimeError, 'failed'):
                            operation()
                    with patch.object(api, 'call', side_effect=[[], {'type': 'application/pdf'}]):
                        with self.assertRaises(ValueError):
                            operation()
        with patch.object(api, 'call', side_effect=[[], image]) as call:
            api.import_logo('https://cms.anagrama-ed.es/logo.png', 'Editorial Anagrama')
            self.assertEqual(call.call_args.args[2]['data']['title'], 'Anagrama publisher logo')

    def test_media_allowlist_rejects_non_https_and_untrusted_hosts(self):
        for url in ['http://cms.anagrama-ed.es/file', 'https://localhost/file', 'https://evil.invalid/file']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                safe_url(url)

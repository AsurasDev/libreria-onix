import io
import json
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from commerce_api import API


class Response:
    def __init__(self, data, status=200): self.data, self.status = data, status
    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def read(self): return json.dumps(self.data).encode()


def rejected(code=401):
    return HTTPError('https://service.test/private?secret=hidden', code, 'hidden-password', {}, io.BytesIO())


class AuthenticationTests(unittest.TestCase):
    def test_timeout_identifies_headers_or_body_without_replaying_unknown_writes_or_leaking_data(self):
        for phase in ['response_headers', 'response_body']:
            with self.subTest(phase=phase):
                client = API('https://service.test'); client.token = 'private-token'
                client._credentials = ('/auth/login', 'user', 'private-password')
                response = Mock(wraps=Response({}))
                response.__enter__ = Mock(return_value=response)
                response.__exit__ = Mock(return_value=False)
                response.read.side_effect = TimeoutError('private-password')
                kwargs = {'side_effect': TimeoutError('private-password')} if phase == 'response_headers' else {'return_value': response}
                with patch('commerce_api.urlopen', **kwargs) as transport:
                    with self.assertRaisesRegex(TimeoutError, f'^POST /admin/erpnext/snapshot {phase} timed out after 40s$') as caught:
                        client.call('/admin/erpnext/snapshot?api_key=private-key', 'POST', {'private': 'private-payload'})
                self.assertEqual(transport.call_count, 1)
                self.assertEqual(transport.call_args.kwargs['timeout'], 40)
                self.assertNotIn('private', str(caught.exception))
                self.assertTrue(caught.exception.__suppress_context__)

    def test_login_timeout_never_replays_or_exposes_credentials(self):
        client = API('https://service.test')
        with patch('commerce_api.urlopen', side_effect=TimeoutError('private-password')) as transport:
            with self.assertRaisesRegex(TimeoutError, '^POST /auth/login response_headers timed out after 40s$'):
                client.login('/auth/login?api_key=private-key', 'user', 'private-password')
        self.assertEqual(transport.call_count, 1)

    def test_expired_request_reauthenticates_without_bearer_and_replays_identical_payload_once(self):
        client = API('https://service.test/')
        heartbeat = Mock(); client.heartbeat = heartbeat
        with patch('commerce_api.urlopen', side_effect=[Response({'data': {'access_token': 'old'}}),
                rejected(), Response({'token': 'fresh'}), Response({'ok': True})]) as transport:
            client.login('/auth/login', 'user@example.test', 'hidden-password')
            value = client.call('/snapshot?isbn=123', 'POST', {'stocked_quantity': 2})
        self.assertEqual(value, {'ok': True})
        self.assertEqual(transport.call_count, 4)
        requests = [call.args[0] for call in transport.call_args_list]
        for request in (requests[0], requests[2]):
            self.assertIsNone(request.get_header('Authorization'))
            self.assertEqual(json.loads(request.data), {'email': 'user@example.test', 'password': 'hidden-password'})
        self.assertEqual(requests[1].full_url, requests[3].full_url)
        self.assertEqual(requests[1].method, requests[3].method)
        self.assertEqual(requests[1].data, requests[3].data)
        self.assertEqual(requests[1].get_header('Authorization'), 'Bearer old')
        self.assertEqual(requests[3].get_header('Authorization'), 'Bearer fresh')
        self.assertEqual(heartbeat.call_count, 4)

    def test_second_401_is_final_and_no_credential_or_query_leaks(self):
        client = API('https://service.test')
        with patch('commerce_api.urlopen', side_effect=[Response({'token': 'old'}), rejected(),
                Response({'token': 'new'}), rejected()]) as transport:
            client.login('/auth/login', 'user@example.test', 'hidden-password')
            with self.assertRaisesRegex(RuntimeError, '^GET /private HTTP 401$') as error:
                client.call('/private?secret=hidden')
        self.assertEqual(transport.call_count, 4)
        self.assertNotIn('hidden', str(error.exception))
        self.assertNotIn('example.test', str(error.exception))

    def test_login_failure_is_not_retried_even_when_old_credentials_exist(self):
        client = API('https://service.test')
        with patch('commerce_api.urlopen', side_effect=[Response({'token': 'old'}), rejected()]) as transport:
            client.login('/auth/login', 'user@example.test', 'hidden-password')
            with self.assertRaisesRegex(RuntimeError, '^POST /auth/login HTTP 401$'):
                client.login('/auth/login?secret=hidden', 'user@example.test', 'hidden-password')
        self.assertEqual(transport.call_count, 2)

    def test_reauthentication_failure_is_final(self):
        client = API('https://service.test')
        with patch('commerce_api.urlopen', side_effect=[Response({'token': 'old'}), rejected(), rejected()]) as transport:
            client.login('/auth/login', 'user@example.test', 'hidden-password')
            with self.assertRaisesRegex(RuntimeError, '^POST /auth/login HTTP 401$'):
                client.call('/private')
        self.assertEqual(transport.call_count, 3)

    def test_non_auth_failures_and_token_only_clients_are_never_replayed(self):
        for code, credentials in [(401, False), (403, True), (422, True), (500, True), (503, True)]:
            with self.subTest(code=code):
                client = API('https://service.test'); client.token = 'fixed'
                if credentials: client._credentials = ('/login', 'user', 'hidden-password')
                with patch('commerce_api.urlopen', side_effect=rejected(code)) as transport:
                    with self.assertRaisesRegex(RuntimeError, f'^GET /private HTTP {code}$'):
                        client.call('/private?secret=hidden')
                self.assertEqual(transport.call_count, 1)

    def test_lost_lease_stops_before_any_request(self):
        client = API('https://service.test')
        client.heartbeat = Mock(side_effect=RuntimeError('worker lease lost'))
        with patch('commerce_api.urlopen') as transport:
            with self.assertRaisesRegex(RuntimeError, 'lease lost'):
                client.call('/private')
        transport.assert_not_called()

    def test_snapshot_relay_requires_final_http_200_and_never_reauthenticates(self):
        payload = {'bookstore_id': 'literaria', 'snapshot_kind': 'standard', 'snapshot': {'stocked_quantity': 0}}
        result = {'result': {'status': 'ready', 'inventoryItemId': 'iitem-book'}}
        for outcome, expected in (
                (Response(result), None),
                (Response(result, status=202), 'HTTP 202'),
                (rejected(302), 'HTTP 302'),
                (rejected(401), 'HTTP 401'),
                (rejected(503), 'HTTP 503')):
            with self.subTest(expected=expected):
                client = API('https://relay.test')
                client.token = 'fixture-token'
                client._credentials = ('/login', 'user', 'unused')
                client.heartbeat = Mock()
                with patch('commerce_api._snapshot_opener.open', side_effect=[outcome]) as transport, \
                     patch('commerce_api.urlopen') as direct:
                    if expected:
                        with self.assertRaisesRegex(RuntimeError, expected) as error:
                            client.post_confirmed_snapshot('/webhook/erp-inventory', payload)
                        self.assertNotIn(client.token, str(error.exception))
                    else:
                        self.assertEqual(client.post_confirmed_snapshot('/webhook/erp-inventory', payload), result)
                direct.assert_not_called()
                client.heartbeat.assert_called_once_with()
                transport.assert_called_once()
                request = transport.call_args.args[0]
                self.assertEqual(request.method, 'POST')
                self.assertEqual(request.get_header('Authorization'), 'Bearer fixture-token')
                self.assertEqual(json.loads(request.data), payload)
                self.assertEqual(transport.call_args.kwargs['timeout'], 40)

"""Authenticated commerce HTTP transport; renew once after an auth rejection.

Credentials remain in memory. No network/server error other than 401 is retried,
and no request is sent once the caller has lost its worker lease.
"""
import json
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_snapshot_opener = build_opener(_NoRedirect())


class API:
    def __init__(self, url):
        self.url = url.rstrip('/')
        self.token = None
        self._credentials = None
        self.heartbeat = None

    def _request(self, path, method, data, authenticated=True, *, confirmed_snapshot=False):
        if self.heartbeat:
            self.heartbeat()
        headers = {'Accept': 'application/json'}
        if authenticated and self.token:
            headers['Authorization'] = 'Bearer ' + self.token
        if data is not None:
            headers['Content-Type'] = 'application/json'
        request = Request(self.url + path,
            data=None if data is None else json.dumps(data).encode(),
            method=method, headers=headers)
        phase = 'response_headers'
        try:
            open_request = _snapshot_opener.open if confirmed_snapshot else urlopen
            with open_request(request, timeout=40) as response:
                if confirmed_snapshot and response.status != 200:
                    raise RuntimeError(f'{method} {path.split("?")[0]} HTTP {response.status}: falta confirmación de Medusa')
                phase = 'response_body'
                return json.loads(response.read())
        except TimeoutError:
            # Identify the failed operation without leaking its query, payload,
            # credentials or the original socket exception. Never replay a POST
            # whose result is unknown.
            raise TimeoutError(f'{method} {path.split("?")[0]} {phase} timed out after 40s') from None

    @staticmethod
    def _http_error(path, method, error):
        # URLs, query strings and response bodies can contain credentials/data.
        return RuntimeError(f'{method} {path.split("?")[0]} HTTP {error.code}')

    def login(self, path, email, password):
        try:
            # An expired bearer must never accompany the authentication request.
            body = self._request(path, 'POST', {'email': email, 'password': password}, authenticated=False)
        except HTTPError as error:
            raise self._http_error(path, 'POST', error) from None
        self.token = body.get('token') or body['data']['access_token']
        self._credentials = (path, email, password)

    def call(self, path, method='GET', data=None):
        for attempt in range(2):
            try:
                return self._request(path, method, data)
            except HTTPError as error:
                if error.code == 401 and attempt == 0 and self._credentials:
                    self.login(*self._credentials)
                    continue
                raise self._http_error(path, method, error) from None

    def post_confirmed_snapshot(self, path, data):
        """Send one relay request and require the final Medusa HTTP response."""
        try:
            return self._request(path, 'POST', data, confirmed_snapshot=True)
        except HTTPError as error:
            raise self._http_error(path, 'POST', error) from None

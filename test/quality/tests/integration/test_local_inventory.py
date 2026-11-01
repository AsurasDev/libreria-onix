"""Local inventory CSV against the real ERPNext API (Docker quality only).

Uses the existing whitelisted methods ``bookstore_imports.local_inventory.analyze``
and ``apply_import``; no QA-only endpoint and no mocks. Items keep
``custom_commerce_enabled=0`` so nothing propagates to Directus/Medusa. Cases that
need in-transaction fault injection or the bridge pricing code run natively via
``bookstore_imports.local_inventory_integration_tests.run`` (see
docs/validaciones/inventario-local-casos-integracion.md).
"""
import csv, io, itertools, json, threading, time
import pytest, requests
from quality.catalog import synthetic_isbn

pytestmark = [pytest.mark.integration, pytest.mark.erp]

COMPANY = 'Pruebas Integracion Libreria'
WAREHOUSE = 'Pruebas Contrato - PIL'
DOCTYPE = 'Local Inventory Import'
METHOD = '/api/method/bookstore_imports.local_inventory.'
ERP_ADMIN = ('Administrator', 'Quality-ERPNext-local-2026!')  # Compose quality only
_seeds = itertools.count(int(time.time() * 1000) % 10**7 * 100)


def isbns(count):
    return [synthetic_isbn(next(_seeds)) for _ in range(count)]


def list_erp(erp, doctype, filters, fields):
    return erp.json('/api/resource/' + doctype, params={'filters': json.dumps(filters), 'fields': json.dumps(fields), 'limit_page_length': 100})['data']


def messages(body):
    out = []
    for raw in json.loads(body.get('_server_messages') or '[]'):
        try: out.append(json.loads(raw).get('message', ''))
        except (ValueError, AttributeError): out.append(str(raw))
    return ' '.join(out) + ' ' + str(body.get('exception') or '')


def rejected(response, fragment=None, status=None):
    assert response.status_code >= 400, f'Se esperaba rechazo, HTTP {response.status_code}'
    if status: assert response.status_code == status, f'HTTP {response.status_code}, esperado {status}'
    body = response.json()
    if fragment: assert fragment in messages(body), messages(body)
    return body


class ERPRaw:
    """Raw session on the already validated local ERP URL; returns responses without asserting."""
    def __init__(self, erp, headers=None):
        self.url = erp.url
        self.session = requests.Session()
        self.session.headers.update({'Accept': 'application/json', 'Host': 'frontend', **(headers or {})})
    def post(self, path, **kw): return self.session.post(self.url + path, timeout=60, **kw)
    def json(self, path, method='GET', expected=200, **kw):
        response = self.session.request(method, self.url + path, timeout=60, **kw)
        assert response.status_code == expected, f'{method} {path}: HTTP {response.status_code} {response.text[:300]}'
        return response.json()


def login(erp, user, password):
    client = ERPRaw(erp)
    client.json('/api/method/login', method='POST', json={'usr': user, 'pwd': password})
    return client


@pytest.fixture
def local(erp):
    created = []

    class Local:
        def item(self, isbn, **extra):
            code = 'QUALITY-LOCAL-' + isbn
            erp.json('/api/resource/Item', method='POST', json={'item_code': code, 'item_name': 'Inventario local ' + isbn,
                'item_group': 'Pruebas Contrato', 'stock_uom': 'Nos', 'is_stock_item': 1, 'valuation_rate': 1000,
                'custom_commerce_isbn': isbn, 'custom_commerce_enabled': 0, **extra})
            created.append(code)
            return code

        def upload(self, name, rows):
            buffer = io.StringIO()
            writer = csv.writer(buffer, lineterminator='\n')
            writer.writerow(['isbn', 'cantidad', 'precio_cop']); writer.writerows(rows)
            content = buffer.getvalue().encode()
            message = erp.json('/api/method/upload_file', method='POST',
                files={'file': (f'quality-local-{name}-{time.time_ns()}.csv', content, 'text/csv')},
                # fieldname keeps Frappe's attach hook from cloning a second File for the same URL.
                data={'doctype': DOCTYPE, 'docname': name, 'fieldname': 'source_file', 'is_private': '1'})['message']
            erp.json(f'/api/resource/{DOCTYPE}/{name}', method='PUT', json={'source_file': message['file_url']})
            return message['file_url']

        def create(self, rows, warehouse=WAREHOUSE):
            name = erp.json('/api/resource/' + DOCTYPE, method='POST', json={'company': COMPANY, 'warehouse': warehouse,
                'source_file': '/private/files/quality-local-placeholder.csv'})['data']['name']
            self.upload(name, rows)
            return name

        def analyze(self, name, client=None):
            return (client or erp).json(METHOD + 'analyze', method='POST', json={'name': name})['message']

        def apply(self, name):
            return erp.json(METHOD + 'apply_import', method='POST', json={'name': name})['message']

        def doc(self, name):
            return erp.json(f'/api/resource/{DOCTYPE}/{name}')['data']

        def item_state(self, code):
            return erp.json('/api/resource/Item/' + code)['data']

        def actual(self, code, warehouse=WAREHOUSE):
            rows = list_erp(erp, 'Bin', {'item_code': code, 'warehouse': warehouse}, ['actual_qty'])
            return float(rows[0]['actual_qty']) if rows else 0.0

        def reconciliations(self, code):
            rows = list_erp(erp, 'Stock Reconciliation', [['Stock Reconciliation Item', 'item_code', '=', code], ['docstatus', '=', 1]], ['name'])
            return sorted({row['name'] for row in rows})

        def untouched(self, name, codes, stock=None):
            doc = self.doc(name)
            assert doc['status'] == 'Revisado' and not doc.get('reconciliation') and not doc.get('imported_at'), doc
            for code in codes:
                item = self.item_state(code)
                assert not self.reconciliations(code), code
                assert self.actual(code) == (stock or {}).get(code, 0), code
                assert not item.get('custom_local_price_cop') and not item.get('custom_local_inventory_import'), item
                assert not item.get('custom_local_inventory_warehouse') and not item.get('custom_local_delivery_baseline_set'), item

    yield Local()
    for code in created:
        erp.json('/api/resource/Item/' + code, method='PUT', json={'disabled': 1})


@pytest.mark.services('erpnext')
def test_local_csv_rejects_users_without_inventory_role_without_side_effects(erp, local):
    (isbn,) = isbns(1)
    code = local.item(isbn)
    name = local.create([(isbn, 4, '52000')])
    reviewed = local.analyze(name)
    assert reviewed['valid_count'] == 1 and reviewed['error_count'] == 0
    before = local.doc(name)
    admin = login(erp, *ERP_ADMIN)
    user = f'qa-local-stock-user-{time.time_ns()}@libreria.invalid'
    password = 'Qa-Local-Sin-Rol-2026!' + str(time.time_ns())[-6:]
    admin.json('/api/resource/User', method='POST', json={'email': user, 'first_name': 'QA sin rol de carga',
        'enabled': 1, 'send_welcome_email': 0, 'new_password': password, 'roles': [{'role': 'Stock User'}]})
    try:
        clients = {'stock_user': login(erp, user, password), 'guest': ERPRaw(erp)}
        for label, client in clients.items():
            for method in ('analyze', 'apply_import'):
                response = client.post(METHOD + method, json={'name': name})
                rejected(response, status=403)
        after = local.doc(name)
        assert after['modified'] == before['modified'] and after['review_hash'] == before['review_hash']
        local.untouched(name, [code])
    finally:
        admin.json('/api/resource/User/' + user, method='PUT', json={'enabled': 0})


@pytest.fixture(scope='module')
def alternate_warehouse(erp):
    name = 'Pruebas Local Alterna - PIL'
    if not list_erp(erp, 'Warehouse', {'name': name}, ['name']):
        erp.json('/api/resource/Warehouse', method='POST', json={'warehouse_name': 'Pruebas Local Alterna', 'company': COMPANY, 'parent_warehouse': 'All Warehouses - PIL'})
    return name


@pytest.mark.services('erpnext')
@pytest.mark.parametrize('change', ['file', 'warehouse', 'stock'])
def test_local_csv_changed_after_review_requires_new_review_and_applies_nothing(erp, local, alternate_warehouse, change):
    first, second = isbns(2)
    codes = [local.item(first), local.item(second)]
    name = local.create([(first, 3, '41000'), (second, 1, '39000')])
    assert local.analyze(name)['valid_count'] == 2
    stock = {}
    if change == 'file':
        local.upload(name, [(first, 9, '41000'), (second, 1, '39000')])
    elif change == 'warehouse':
        erp.json(f'/api/resource/{DOCTYPE}/{name}', method='PUT', json={'warehouse': alternate_warehouse})
    else:
        doc = erp.json('/api/resource/Stock Entry', method='POST', json={'stock_entry_type': 'Material Receipt', 'company': COMPANY,
            'items': [{'item_code': codes[1], 'qty': 1, 't_warehouse': WAREHOUSE, 'basic_rate': 1000}]})['data']
        erp.json('/api/method/frappe.client.submit', method='POST', json={'doc': doc})
        stock = {codes[1]: 1.0}
    response = ERPRaw(erp, {'Authorization': erp.session.headers['Authorization']}).post(METHOD + 'apply_import', json={'name': name})
    rejected(response, 'Revisa de nuevo', status=417)
    local.untouched(name, codes, stock)
    if change == 'warehouse':
        assert all(local.actual(code, alternate_warehouse) == 0 for code in codes)


@pytest.mark.services('erpnext')
def test_local_csv_concurrent_and_repeated_apply_create_one_reconciliation(erp, local):
    first, second = isbns(2)
    codes = [local.item(first), local.item(second)]
    name = local.create([(first, 3, '47000'), (second, 2, '33000')])
    local.analyze(name)
    barrier, results = threading.Barrier(2), []
    def apply():
        client = ERPRaw(erp, {'Authorization': erp.session.headers['Authorization']})
        barrier.wait()
        response = client.post(METHOD + 'apply_import', json={'name': name})
        results.append((response.status_code, response.json()))
    threads = [threading.Thread(target=apply) for _ in range(2)]
    for thread in threads: thread.start()
    for thread in threads: thread.join(timeout=120)
    assert len(results) == 2, results
    accepted = [body['message'] for status, body in results if status == 200]
    assert accepted, results
    doc = local.doc(name)
    assert doc['status'] == 'Importado' and doc['reconciliation']
    assert {result['reconciliation'] for result in accepted} == {doc['reconciliation']}, results
    for status, body in results:
        # A concurrent loser may only fail cleanly; it must not create a second reconciliation.
        assert status in (200, 417), (status, messages(body))
    assert all(local.reconciliations(code) == [doc['reconciliation']] for code in codes)
    assert local.apply(name) == {'status': 'Importado', 'reconciliation': doc['reconciliation']}
    rejected(ERPRaw(erp, {'Authorization': erp.session.headers['Authorization']}).post(METHOD + 'analyze', json={'name': name}), 'ya está aplicada', status=417)
    assert local.actual(codes[0]) == 3 and local.actual(codes[1]) == 2
    assert all(local.reconciliations(code) == [doc['reconciliation']] for code in codes)


@pytest.mark.services('erpnext')
def test_local_csv_reconciliation_failure_on_second_row_applies_nothing(erp, local):
    first, second = isbns(2)
    # Serialized items need serial numbers that a quantity-only CSV cannot provide.
    codes = [local.item(first), local.item(second, has_serial_no=1)]
    name = local.create([(first, 3, '45000'), (second, 2, '30000')])
    reviewed = local.analyze(name)
    assert reviewed['valid_count'] == 2 and reviewed['error_count'] == 0, reviewed
    response = ERPRaw(erp, {'Authorization': erp.session.headers['Authorization']}).post(METHOD + 'apply_import', json={'name': name})
    rejected(response)
    local.untouched(name, codes)


@pytest.mark.services('erpnext')
def test_local_csv_absent_books_keep_stock_and_price_and_zero_is_explicit(erp, local):
    first, second = isbns(2)
    a, b = local.item(first), local.item(second)
    initial = local.create([(first, 3, '50000'), (second, 2, '40000')])
    local.analyze(initial)
    initial_reconciliation = local.apply(initial)['reconciliation']
    partial = local.create([(first, 5, '55000')])
    preview = local.analyze(partial)
    assert [row['isbn'] for row in preview['rows']] == [first] and preview['quantity_policy'] == 'absolute_per_isbn_preserve_absent'
    local.apply(partial)
    kept = local.item_state(b)
    assert local.actual(b) == 2 and float(kept['custom_local_price_cop']) == 40000 and kept['custom_local_inventory_import'] == initial
    assert local.reconciliations(b) == [initial_reconciliation]
    moved = local.item_state(a)
    assert local.actual(a) == 5 and float(moved['custom_local_price_cop']) == 55000 and moved['custom_local_inventory_import'] == partial
    exhausted = local.create([(second, 0, '40000')])
    local.analyze(exhausted)
    local.apply(exhausted)
    assert local.actual(b) == 0 and local.actual(a) == 5
    assert float(local.item_state(b)['custom_local_price_cop']) == 40000


@pytest.mark.services('erpnext')
def test_local_csv_cop_prices_are_exact_and_malformed_amounts_block_the_whole_file(erp, local):
    valid, *invalid = isbns(8)
    code = local.item(valid)
    bad = ['45.000', '45,000', '-1', '0', '1.234', 'COP 1000', '1e5']
    name = local.create([(valid, 2, '45000.50')] + list(zip(invalid, [1] * len(bad), bad)))
    preview = local.analyze(name)
    assert preview['currency'] == 'COP' and preview['valid_count'] == 1 and preview['error_count'] == len(bad), preview
    by_isbn = {row['isbn']: row for row in preview['rows']}
    assert by_isbn[valid]['price_cop'] == '45000.50' and not by_isbn[valid]['errors']
    assert all(by_isbn[isbn]['price_cop'] is None and by_isbn[isbn]['errors'] for isbn in invalid)
    response = ERPRaw(erp, {'Authorization': erp.session.headers['Authorization']}).post(METHOD + 'apply_import', json={'name': name})
    rejected(response, 'No se aplicó ninguna', status=417)
    local.untouched(name, [code])
    clean = local.create([(valid, 2, '45000.50')])
    local.analyze(clean)
    local.apply(clean)
    item = local.item_state(code)
    assert float(item['custom_local_price_cop']) == 45000.5 and local.actual(code) == 2

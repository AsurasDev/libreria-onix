"""Local inventory (ERP local snapshot -> Medusa local variant) against real QA services.

Every call goes to the Compose services: Directus/Akeneo/onix-sync build a real
canonical book, the authenticated admin route /admin/erpnext/local-snapshot writes
the local balance, and real carts, orders, reservations and fulfillments consume it.
The PostgreSQL guard is installed by run.py (test-local-stock-guard.cjs) before the
integration suite of the `full` path; without it the route answers 503 and these
tests fail instead of being skipped. The test plays the ERP bridge role: it reports
the cumulative deliveries it knows (`acknowledged_fulfilled_quantity`).

Not covered here (see the coordinator report): ERP-side ledger/propagation, Celesa
availability through ERP ("ambos agotados"), calendar/destination lead times and visual.
"""
import os, threading, time
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
import pytest
from conftest import API, eventually
from quality.catalog import synthetic_isbn, clone_bibliography

pytestmark = [pytest.mark.integration, pytest.mark.catalog, pytest.mark.erp,
              pytest.mark.services('directus', 'akeneo', 'onix-sync', 'medusa')]

MEDUSA = 'http://medusa:9000'
PRICE = 41000
ADDRESS = {'first_name': 'Prueba', 'last_name': 'Local', 'address_1': 'Calle 1', 'city': 'Bogotá', 'country_code': 'co', 'postal_code': '110111'}


def admin_clone(medusa):
    return API(MEDUSA, medusa.session.headers['Authorization'].removeprefix('Bearer '))


def concurrently(*calls):
    """Release all calls at the same instant; return their results (or exceptions)."""
    barrier = threading.Barrier(len(calls))
    def start(call):
        barrier.wait(timeout=30)
        try: return call()
        except Exception as error: return error
    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(start, calls))


def raw(api, path, method='POST', **kwargs):
    return api.session.request(method, api.url + path, timeout=120, **kwargs)


@pytest.fixture(scope='module')
def local_env(medusa, directus, onix_sync, source_books, fixture):
    wait_for = eventually
    run = int(time.time() * 1000)
    warehouse = f'Quality Local {run} - QA'
    location = medusa.json('/admin/stock-locations', method='POST', json={'name': f'quality-local-{run}',
        'metadata': {'supply_type': 'local', 'erpnext_warehouse': warehouse}})['stock_location']
    created = {'books': [], 'products': [], 'orders': [], 'reservations': [], 'linked': set()}
    base = medusa.json('/admin/stock-locations')['stock_locations']
    warehouse_co = next(l for l in base if l['name'] == 'warehouse-co')

    def canonical(offset):
        isbn = synthetic_isbn((run + offset) % 10**9)
        book = directus.json('/items/books', method='POST', json={'identity_key': 'QUALITY-LOCAL-' + isbn, 'record_reference': isbn, 'isbn13': isbn, 'catalog_status': 'draft'})['data']
        created['books'].append((book['id'], isbn))
        clone_bibliography(directus, source_books[0]['id'], book['id'], isbn, 'Libro local ' + isbn)
        onix_sync.json('/sync/products', method='POST', json={'isbns': [isbn]})
        item = medusa.json('/admin/inventory-items', method='POST', json={'sku': isbn, 'title': isbn, 'requires_shipping': True,
            'location_levels': [{'location_id': warehouse_co['id'], 'stocked_quantity': 3}]})['inventory_item']
        def published(r):
            assert len(r['products']) == 1 and r['products'][0]['status'] == 'published'
            assert r['products'][0]['metadata']['catalog_sync_status'] == 'ready'
            assert r['products'][0]['sales_channels'], 'El catálogo debe terminar de enlazar su canal antes del stock local'
        product = wait_for(lambda: medusa.json('/admin/products', params={'handle': isbn, 'fields': 'id,status,metadata,*variants,*sales_channels'}), published, timeout=120)['products'][0]
        created['products'].append(product['id'])
        for channel in product['sales_channels']:
            if channel['id'] not in created['linked']:
                medusa.json(f"/admin/stock-locations/{location['id']}/sales-channels", method='POST', json={'add': [channel['id']]})
                created['linked'].add(channel['id'])
        base_variant = next(v for v in product['variants'] if v['sku'] == isbn)
        return {'isbn': isbn, 'item_code': 'QUALITY-LOCAL-' + isbn, 'product_id': product['id'],
                'base_variant_id': base_variant['id'], 'base_inventory_id': item['id'], 'delivered': 0}

    env = {'location_id': location['id'], 'warehouse': warehouse, 'warehouse_co': warehouse_co['id'],
           'canonical': canonical, 'created': created, 'fixture': fixture}
    yield env
    for order in created['orders']:
        raw(medusa, f'/admin/orders/{order}/cancel')
    for reservation in created['reservations']:
        raw(medusa, f'/admin/reservations/{reservation}', method='DELETE')
    for product in created['products']:
        raw(medusa, f'/admin/products/{product}', json={'status': 'draft'})
    for book, isbn in created['books']:
        directus.json('/items/books/' + book, method='PATCH', json={'catalog_status': 'draft', 'active': False})
        onix_sync.json('/sync/products', method='POST', json={'isbns': [isbn]})


def payload(env, book, stocked, ack=None, price=PRICE, **changes):
    return {'isbn': book['isbn'], 'item_code': book['item_code'], 'location_id': env['location_id'], 'warehouse': env['warehouse'],
            'stocked_quantity': stocked, 'approved_price_cop': price, 'approval': 'QUALITY-LOCAL-APPROVAL',
            'acknowledged_fulfilled_quantity': book['delivered'] if ack is None else ack, **changes}


def snapshot(api, env, book, stocked, **kwargs):
    return raw(api, '/admin/erpnext/local-snapshot', json=payload(env, book, stocked, **kwargs))


def accept(api, env, book, stocked, **kwargs):
    response = snapshot(api, env, book, stocked, **kwargs)
    assert response.status_code == 200, f'snapshot {stocked}: HTTP {response.status_code} {response.text[:300]}'
    assert response.json()['result']['status'] == 'ready', response.text[:300]
    return response.json()['result']


def local_item(medusa, book):
    items = medusa.json('/admin/inventory-items', params={'sku': 'literaria-local-' + book['isbn']})['inventory_items']
    assert len(items) == 1, f'inventarios locales: {len(items)}'
    return items[0]


def local_state(medusa, env, book):
    item = local_item(medusa, book)
    levels = medusa.json(f"/admin/inventory-items/{item['id']}/location-levels")['inventory_levels']
    assert len(levels) == 1 and levels[0]['location_id'] == env['location_id'], levels
    reservations = medusa.json('/admin/reservations', params={'inventory_item_id': item['id'], 'limit': 100})['reservations']
    level = levels[0]
    state = {'item': item, 'stocked': level['stocked_quantity'], 'reserved': level['reserved_quantity'],
             'rows': sum(r['quantity'] for r in reservations), 'reservations': reservations, 'metadata': level.get('metadata') or {}}
    assert state['rows'] <= state['stocked'], f"sobreventa: reservas {state['rows']} > saldo {state['stocked']}"
    assert state['reserved'] == state['rows'], f"reserved_quantity {state['reserved']} distinto de reservas {state['rows']}"
    assert state['metadata'].get('local_fulfilled_quantity') == book['delivered'], (state['metadata'], book['delivered'])
    return state


def local_variants(medusa, book):
    product = medusa.json('/admin/products/' + book['product_id'], params={'fields': 'id,*variants,*variants.prices,*variants.inventory_items'})['product']
    return [v for v in product['variants'] if v['sku'] == 'literaria-local-' + book['isbn']]


def public_variants(store, env, book):
    product = store.json('/store/products/' + book['product_id'], params={'region_id': env['fixture']['region_id'],
        'fields': 'id,*variants,*variants.calculated_price,+variants.inventory_quantity'})['product']
    return {v['sku']: v for v in product['variants']}


def buyer(fixture, which='customer_token'):
    return API(MEDUSA, fixture[which], {'x-publishable-api-key': fixture['publishable_key']})


def cart(api, fixture, lines):
    created = api.json('/store/carts', method='POST', json={'region_id': fixture['region_id'], 'email': 'buyer@example.com',
        'shipping_address': ADDRESS, 'billing_address': ADDRESS})['cart']
    for variant, quantity in lines:
        api.json(f"/store/carts/{created['id']}/line-items", method='POST', json={'variant_id': variant, 'quantity': quantity})
    options = api.json('/store/shipping-options', params={'cart_id': created['id']})['shipping_options']
    assert options, 'Sin opciones de envío para la bolsa'
    api.json(f"/store/carts/{created['id']}/shipping-methods", method='POST', json={'option_id': options[0]['id']})
    payment = api.json('/store/payment-collections', method='POST', json={'cart_id': created['id']})['payment_collection']
    api.json(f"/store/payment-collections/{payment['id']}/payment-sessions", method='POST', json={'provider_id': 'pp_system_default'})
    return created['id']


def complete(api, cart_id, env):
    response = raw(api, f'/store/carts/{cart_id}/complete')
    body = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
    if response.status_code == 200 and body.get('type') == 'order':
        env['created']['orders'].append(body['order']['id'])
        return body['order']
    return None


def fulfill(api, env, order, variant_id, quantity):
    line = next(i for i in order['items'] if i['variant_id'] == variant_id)
    return raw(api, f"/admin/orders/{order['id']}/fulfillments", json={'location_id': env['location_id'],
        'items': [{'id': line['id'], 'quantity': quantity}], 'no_notification': True})


@pytest.fixture(scope='module')
def book(local_env, medusa):
    """Canonical published book with an accepted local offer of 2 units."""
    b = local_env['canonical'](11)
    accept(medusa, local_env, b, 2)
    b['local_variant_id'] = local_variants(medusa, b)[0]['id']
    return b


def test_snapshot_boundary_rejects_incomplete_foreign_or_uncatalogued_input(local_env, medusa):
    b = local_env['canonical'](7)
    body = payload(local_env, b, 1); body.pop('acknowledged_fulfilled_quantity')
    assert raw(medusa, '/admin/erpnext/local-snapshot', json=body).status_code == 422
    assert snapshot(medusa, local_env, b, 1, warehouse='Otra bodega - QA').status_code == 422
    assert snapshot(medusa, local_env, b, -1).status_code == 422
    assert snapshot(medusa, local_env, b, 1, ack=-1).status_code == 422
    missing = {**b, 'isbn': synthetic_isbn((int(time.time() * 1000) + 977) % 10**9)}
    assert snapshot(medusa, local_env, missing, 1).status_code == 409
    unlinked = medusa.json('/admin/stock-locations', method='POST', json={'name': 'quality-unlinked-' + b['isbn'],
        'metadata': {'supply_type': 'local', 'erpnext_warehouse': local_env['warehouse']}})['stock_location']
    rejected = snapshot(medusa, local_env, b, 1, location_id=unlinked['id'])
    assert rejected.status_code == 422 and 'canal' in rejected.text
    anonymous = API(MEDUSA)
    assert raw(anonymous, '/admin/erpnext/local-snapshot', json=payload(local_env, b, 1)).status_code == 401
    assert medusa.json('/admin/inventory-items', params={'sku': 'literaria-local-' + b['isbn']})['inventory_items'] == []


@contextmanager
def _channel_relinking_window(api, product_id):
    """Extend only the real QA channel-restore transaction, never fake an API reply."""
    import psycopg
    from psycopg import sql
    assert os.environ.get('TEST_TARGET') == 'docker-local-only'
    assert api.url == MEDUSA
    name = 'quality_channel_window_' + product_id[-16:].lower()
    connection = psycopg.connect('postgresql://quality:quality@medusa-db:5432/quality',
                                  connect_timeout=5, autocommit=True)
    function_created = trigger_created = False
    try:
        connection.execute(sql.SQL("""CREATE FUNCTION {}() RETURNS trigger AS $$
            BEGIN
              IF NEW.product_id = {} AND OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL
              THEN PERFORM pg_sleep(0.75); END IF;
              RETURN NULL;
            END; $$ LANGUAGE plpgsql""").format(sql.Identifier(name), sql.Literal(product_id)))
        function_created = True
        connection.execute(sql.SQL('CREATE TRIGGER {} AFTER UPDATE OF deleted_at ON product_sales_channel '
            'FOR EACH ROW EXECUTE FUNCTION {}()').format(sql.Identifier(name), sql.Identifier(name)))
        trigger_created = True
        yield
    finally:
        try:
            if trigger_created:
                connection.execute(sql.SQL('DROP TRIGGER {} ON product_sales_channel').format(sql.Identifier(name)))
            if function_created:
                connection.execute(sql.SQL('DROP FUNCTION {}()').format(sql.Identifier(name)))
        finally:
            connection.close()


def _snapshot_during_channel_relink(api, env, book):
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        observed = api.json('/admin/products/' + book['product_id'],
                            params={'fields': 'id,*sales_channels'})['product']
        if not observed['sales_channels']:
            return snapshot(api, env, book, 2)
        time.sleep(0.02)
    raise AssertionError('The native channel-relinking window was not observed')


def test_concurrent_first_snapshots_create_one_inventory_level_and_variant(local_env, medusa, request):
    b = local_env['canonical'](23)
    responses = concurrently(*[lambda: snapshot(admin_clone(medusa), local_env, b, 2) for _ in range(3)])
    statuses = [r.status_code if hasattr(r, 'status_code') else repr(r) for r in responses]
    if statuses != [200, 200, 200]:
        failures = [f'HTTP {r.status_code} {r.text[:300]}' if hasattr(r, 'status_code') else repr(r)
                    for r in responses if getattr(r, 'status_code', None) != 200]
        pytest.fail(f'altas simultáneas: {statuses}; rechazos: {failures}')
    accept(medusa, local_env, b, 2)  # explicit retry of the same absolute snapshot
    state = local_state(medusa, local_env, b)
    assert state['stocked'] == 2 and state['rows'] == 0
    variants = local_variants(medusa, b)
    assert len(variants) == 1, f'variantes locales: {len(variants)}'
    assert [link['inventory_item_id'] for link in variants[0]['inventory_items']] == [state['item']['id']]
    assert variants[0]['manage_inventory'] is True and variants[0]['allow_backorder'] is False
    assert medusa.json('/admin/products', params={'handle': b['isbn']})['count'] == 1
    # The local identity cannot be taken over by another ERP item.
    assert snapshot(medusa, local_env, b, 2, item_code='OTRO-' + b['item_code']).status_code == 409

    # Keep the simultaneous case above. Also start two real requests while the
    # first canonical reconciliation has temporarily removed its channel link.
    # The location remains correctly linked; no write is replayed or accepted as422.
    relinking = local_env['canonical'](24)
    with _channel_relinking_window(medusa, relinking['product_id']):
        with ThreadPoolExecutor(max_workers=3) as pool:
            first = pool.submit(snapshot, admin_clone(medusa), local_env, relinking, 2)
            later = [pool.submit(_snapshot_during_channel_relink, admin_clone(medusa), local_env, relinking)
                     for _ in range(2)]
            during = [first.result(timeout=120), *(result.result(timeout=120) for result in later)]
        assert [response.status_code for response in during] == [200, 200, 200], [response.text[:300] for response in during]
    request.node.user_properties.append(('native_channel_gap_responses', '200,200,200'))
    # Both waiting clients could submit only after observing the actual empty link.
    # The accepted absolute snapshots must still converge to one balance/variant.
    accept(medusa, local_env, relinking, 2)
    state = local_state(medusa, local_env, relinking)
    variants = local_variants(medusa, relinking)
    assert state['stocked'] == 2 and state['rows'] == 0
    assert len(variants) == 1
    assert [link['inventory_item_id'] for link in variants[0]['inventory_items']] == [state['item']['id']]
    assert variants[0]['manage_inventory'] is True and variants[0]['allow_backorder'] is False
    assert medusa.json('/admin/products', params={'handle': relinking['isbn']})['count'] == 1


def test_last_unit_concurrent_checkouts_sell_once_and_cancellation_releases(local_env, medusa, book):
    fixture = local_env['fixture']
    accept(medusa, local_env, book, 1)
    buyers = [buyer(fixture), buyer(fixture, 'other_customer_token')]
    carts = [cart(api, fixture, [(book['local_variant_id'], 1)]) for api in buyers]
    orders = concurrently(*[lambda api=api, c=c: complete(api, c, local_env) for api, c in zip(buyers, carts)])
    won = [o for o in orders if isinstance(o, dict)]
    assert len(won) == 1, f'pedidos con la última unidad: {orders}'
    state = local_state(medusa, local_env, book)
    assert (state['stocked'], state['rows']) == (1, 1)
    order = won[0]
    line = next(i for i in order['items'] if i['variant_id'] == book['local_variant_id'])
    assert line['unit_price'] == PRICE
    # Cancellation before dispatch: reservation released, physical stock and chosen price kept.
    medusa.json(f"/admin/orders/{order['id']}/cancel", method='POST')
    state = local_state(medusa, local_env, book)
    assert (state['stocked'], state['rows']) == (1, 0)
    kept = medusa.json('/admin/orders/' + order['id'], params={'fields': 'id,status,*items'})['order']
    assert kept['status'] == 'canceled'
    assert next(i for i in kept['items'] if i['variant_id'] == book['local_variant_id'])['unit_price'] == PRICE
    # Second native entry point (admin reservation workflow, not the cart): four
    # simultaneous reservations of the last unit. The guard without application
    # locks is exercised separately by test-local-supply.cjs.
    item = state['item']['id']
    responses = concurrently(*[lambda: raw(admin_clone(medusa), '/admin/reservations', json={'inventory_item_id': item,
        'location_id': local_env['location_id'], 'quantity': 1, 'description': 'quality-last-unit'}) for _ in range(4)])
    accepted = [r for r in responses if getattr(r, 'status_code', None) == 200]
    local_env['created']['reservations'] += [r.json()['reservation']['id'] for r in accepted]
    assert len(accepted) == 1, f"reservas admin: {[getattr(r, 'status_code', repr(r)) for r in responses]}"
    assert local_state(medusa, local_env, book)['rows'] == 1
    medusa.request('/admin/reservations/' + accepted[0].json()['reservation']['id'], method='DELETE')


def test_snapshot_reduction_racing_last_unit_reservation_never_overcommits(local_env, medusa, book):
    outcomes = []
    for _ in range(5):
        accept(medusa, local_env, book, 1)
        item = local_item(medusa, book)['id']
        snap, reservation = concurrently(lambda: snapshot(admin_clone(medusa), local_env, book, 0),
            lambda: raw(admin_clone(medusa), '/admin/reservations', json={'inventory_item_id': item, 'location_id': local_env['location_id'], 'quantity': 1}))
        state = local_state(medusa, local_env, book)
        assert snap.status_code in (200, 409), f'snapshot: HTTP {snap.status_code} {snap.text[:200]}'
        if reservation.status_code == 200:
            local_env['created']['reservations'].append(reservation.json()['reservation']['id'])
        assert (snap.status_code == 200) != (reservation.status_code == 200), (snap.status_code, reservation.status_code)
        if snap.status_code == 200:
            assert (state['stocked'], state['rows']) == (0, 0); outcomes.append('snapshot')
        else:
            assert (state['stocked'], state['rows']) == (1, 1); outcomes.append('reserva')
            medusa.request('/admin/reservations/' + reservation.json()['reservation']['id'], method='DELETE')
    print('orden serial observado:', outcomes)


def test_stale_snapshot_after_partial_fulfillments_never_restocks_delivered_units(local_env, medusa, book):
    fixture = local_env['fixture']
    accept(medusa, local_env, book, 3)
    first = complete(buyer(fixture), cart(buyer(fixture), fixture, [(book['local_variant_id'], 2)]), local_env)
    second = complete(buyer(fixture, 'other_customer_token'), cart(buyer(fixture, 'other_customer_token'), fixture, [(book['local_variant_id'], 1)]), local_env)
    assert first and second
    assert local_state(medusa, local_env, book)['rows'] == 3
    erp_read = {'stocked': 3, 'ack': book['delivered']}  # ERP reads before Medusa delivers
    # Partial delivery of the 2-unit order, then the 1-unit order: native order, no blocking.
    assert fulfill(medusa, local_env, first, book['local_variant_id'], 1).status_code == 200
    book['delivered'] += 1
    state = local_state(medusa, local_env, book)
    assert (state['stocked'], state['rows']) == (2, 2)
    before = local_item(medusa, book)['metadata']
    stale = snapshot(medusa, local_env, book, erp_read['stocked'], ack=erp_read['ack'], price=39000)
    assert stale.status_code == 409, f'snapshot atrasado aceptado: HTTP {stale.status_code} {stale.text[:200]}'
    assert local_state(medusa, local_env, book)['stocked'] == 2
    after = local_item(medusa, book)['metadata']
    assert (after['erpnext_stocked_quantity'], after['erpnext_local_price_cop']) == (before['erpnext_stocked_quantity'], before['erpnext_local_price_cop']), 'snapshot rechazado aplicado parcialmente'
    assert local_variants(medusa, book)[0]['prices'][0]['amount'] == PRICE
    assert fulfill(medusa, local_env, second, book['local_variant_id'], 1).status_code == 200
    book['delivered'] += 1
    state = local_state(medusa, local_env, book)
    assert (state['stocked'], state['rows']) == (1, 1)
    # Delivery racing a snapshot that ERP read just before it.
    erp_read = {'stocked': 1, 'ack': book['delivered']}
    delivered, raced = concurrently(lambda: fulfill(admin_clone(medusa), local_env, first, book['local_variant_id'], 1),
        lambda: snapshot(admin_clone(medusa), local_env, book, erp_read['stocked'], ack=erp_read['ack']))
    assert delivered.status_code == 200, f'despacho bloqueado: HTTP {delivered.status_code} {delivered.text[:200]}'
    assert raced.status_code in (200, 409), f'snapshot: HTTP {raced.status_code} {raced.text[:200]}'
    book['delivered'] += 1
    state = local_state(medusa, local_env, book)
    assert (state['stocked'], state['rows']) == (0, 0), 'la unidad entregada fue repuesta'
    assert snapshot(medusa, local_env, book, 1, ack=erp_read['ack']).status_code == 409
    accept(medusa, local_env, book, 0)  # ERP acknowledges all three deliveries
    assert local_state(medusa, local_env, book)['stocked'] == 0


def test_exhaustion_keeps_cart_choice_and_restock_restores_same_variant(local_env, medusa, store, book):
    fixture = local_env['fixture']
    accept(medusa, local_env, book, 1)
    shopper = buyer(fixture)
    chosen = cart(shopper, fixture, [(book['local_variant_id'], 1)])
    accept(medusa, local_env, book, 0)
    variants = public_variants(store, local_env, book)
    assert variants['literaria-local-' + book['isbn']]['inventory_quantity'] == 0
    assert variants[book['isbn']]['inventory_quantity'] > 0, 'la variante proveedor debe seguir disponible'
    assert complete(shopper, chosen, local_env) is None, 'se vendió una unidad local agotada'
    lines = shopper.json('/store/carts/' + chosen)['cart']['items']
    assert [l['variant_id'] for l in lines] == [book['local_variant_id']], 'la elección local fue sustituida'
    assert local_state(medusa, local_env, book)['rows'] == 0
    fresh = shopper.json('/store/carts', method='POST', json={'region_id': fixture['region_id']})['cart']
    assert raw(shopper, f"/store/carts/{fresh['id']}/line-items", json={'variant_id': book['local_variant_id'], 'quantity': 1}).status_code >= 400
    shopper.json(f"/store/carts/{fresh['id']}/line-items", method='POST', json={'variant_id': book['base_variant_id'], 'quantity': 1})
    # Restock: same product and local variant, no duplicates.
    accept(medusa, local_env, book, 2)
    assert [v['id'] for v in local_variants(medusa, book)] == [book['local_variant_id']]
    assert medusa.json('/admin/products', params={'handle': book['isbn']})['count'] == 1
    assert public_variants(store, local_env, book)['literaria-local-' + book['isbn']]['inventory_quantity'] == 2
    order = complete(shopper, chosen, local_env)
    assert order and [i['variant_id'] for i in order['items']] == [book['local_variant_id']]
    medusa.json(f"/admin/orders/{order['id']}/cancel", method='POST')
    assert local_state(medusa, local_env, book)['rows'] == 0


def test_mixed_purchase_keeps_two_lines_prices_and_separate_reservations(local_env, medusa, store, book):
    fixture = local_env['fixture']
    accept(medusa, local_env, book, 2)
    public = public_variants(store, local_env, book)
    local_public, base_public = public['literaria-local-' + book['isbn']], public[book['isbn']]
    assert local_public['calculated_price']['calculated_amount'] == PRICE
    assert local_public['metadata']['supply_type'] == 'local'
    assert (local_public['metadata']['delivery_bogota_business_days'], local_public['metadata']['delivery_colombia_business_days']) == (1, 5)
    order = complete(buyer(fixture), cart(buyer(fixture), fixture, [(book['base_variant_id'], 1), (book['local_variant_id'], 1)]), local_env)
    assert order, 'la compra mixta no generó pedido'
    lines = {i['variant_id']: i for i in order['items']}
    assert set(lines) == {book['base_variant_id'], book['local_variant_id']}
    assert lines[book['local_variant_id']]['unit_price'] == PRICE
    assert lines[book['base_variant_id']]['unit_price'] == base_public['calculated_price']['calculated_amount']
    state = local_state(medusa, local_env, book)
    assert state['rows'] == 1 and state['reservations'][0]['line_item_id'] == lines[book['local_variant_id']]['id']
    base_reservations = medusa.json('/admin/reservations', params={'inventory_item_id': book['base_inventory_id'], 'limit': 100})['reservations']
    supplier = [r for r in base_reservations if r['line_item_id'] == lines[book['base_variant_id']]['id']]
    assert len(supplier) == 1 and supplier[0]['location_id'] == local_env['warehouse_co'], 'la línea proveedor reservó stock local'
    medusa.json(f"/admin/orders/{order['id']}/cancel", method='POST')
    assert local_state(medusa, local_env, book)['rows'] == 0


def test_first_local_offer_publishes_without_supplier_price_and_exhaustion_withdraws(local_env, medusa, store):
    b = local_env['canonical'](201)
    supplier = {'isbn': b['isbn'], 'item_code': b['item_code'], 'location_id': local_env['warehouse_co'],
                'stocked_quantity': 0, 'mode': 'on_demand', 'approved_price': None,
                'price_approval': None, 'supplier_available': False, 'lead_days': 15}
    medusa.json('/admin/erpnext/snapshot', method='POST', json=supplier)
    read = lambda: medusa.json('/admin/products/' + b['product_id'], params={'fields': 'id,status,metadata,*variants'})['product']
    assert read()['status'] == 'draft'
    accept(medusa, local_env, b, 2)
    local_id = local_variants(medusa, b)[0]['id']
    assert read()['status'] == 'published'
    exhausted = snapshot(medusa, local_env, b, 0)
    assert exhausted.status_code == 200 and exhausted.json()['result']['status'] != 'ready'
    assert read()['status'] == 'draft', 'Ambos orígenes agotados deben retirar el producto'
    assert store.session.get(store.url + '/store/products/' + b['product_id'], timeout=30).status_code == 404
    accept(medusa, local_env, b, 2)
    assert read()['status'] == 'published'
    assert local_variants(medusa, b)[0]['id'] == local_id
    assert medusa.json('/admin/products', params={'handle': b['isbn']})['count'] == 1


def test_local_stock_never_bypasses_incomplete_editorial_sources(local_env, medusa, directus, onix_sync, source_books):
    b = local_env['canonical'](211)
    source = directus.json('/items/books', params={'filter[isbn13][_eq]': b['isbn']})['data']
    assert len(source) == 1
    identifier = source[0]['id']
    try:
        directus.json('/items/books/' + identifier, method='PATCH', json={'catalog_status': 'draft', 'title': ''})
        onix_sync.json('/sync/products', method='POST', json={'isbns': [b['isbn']]})
        response = snapshot(medusa, local_env, b, 2)
        assert response.status_code == 200 and response.json()['result']['status'] != 'ready'
        product = medusa.json('/admin/products/' + b['product_id'], params={'fields': 'id,status,metadata'})['product']
        assert product['status'] == 'draft'
    finally:
        clone_bibliography(directus, source_books[0]['id'], identifier, b['isbn'], 'Libro local ' + b['isbn'])
        onix_sync.json('/sync/products', method='POST', json={'isbns': [b['isbn']]})

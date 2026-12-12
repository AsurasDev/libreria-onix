from concurrent.futures import ThreadPoolExecutor
import pytest
from conftest import API
pytestmark = [pytest.mark.contracts, pytest.mark.services('medusa')]
BASE = '/store/wishlist'
NOTICE = 'import-arrived'

def client(store, fixture, token=None, key=None):
    return API(store.url, token, {'x-publishable-api-key':key or fixture['publishable_key']})

def clear(api, product_ids):
    for product_id in product_ids:
        for kind in ('saved', 'interest'):
            api.request(f'{BASE}/{product_id}', method='DELETE', params={'type':kind})

def private(response):
    assert response.headers['Cache-Control'] == 'private, no-store'
    return response.json()

def test_wishlist_requires_authentication(store, fixture):
    product = fixture['import_book']['product_id']
    store.request(BASE, expected=401)
    store.request(BASE+'/ids', expected=401)
    store.request(BASE, method='POST', json={'product_id':product, 'type':'saved'}, expected=401)
    store.request(f'{BASE}/{product}', method='DELETE', params={'type':'saved'}, expected=401)
    store.request(f'{BASE}/{product}', method='PATCH', json={'notify':False}, expected=401)
    store.request('/admin/import-interest', expected=401)
    store.request(f'/admin/import-interest/{product}/stage', method='POST', json={'stage':'local'}, expected=401)

def test_wishlist_input_boundaries(customer, store, fixture):
    product = fixture['import_book']['product_id']
    for payload in [{}, {'product_id':product}, {'product_id':product, 'type':'pedido'}, {'product_id':42, 'type':'saved'},
                    {'product_id':'', 'type':'saved'}, {'product_id':product, 'type':'interest', 'notify':'sí'}]:
        customer.request(BASE, method='POST', json=payload, expected=400)
    customer.request(BASE, method='POST', json={'product_id':'prod_missing', 'type':'saved'}, expected=404)
    customer.request(BASE, params={'type':'deseos'}, expected=400)
    customer.request(BASE, params={'offset':-1}, expected=400)
    customer.request(f'{BASE}/{product}', method='DELETE', expected=400)
    customer.request(f'{BASE}/{product}', method='DELETE', params={'type':'otro'}, expected=400)
    customer.request(f'{BASE}/{product}', method='PATCH', json={}, expected=400)
    customer.request(f'{BASE}/{product}', method='PATCH', json={'notify':True, 'type':'saved'}, expected=400)
    clear(customer, [product])
    # Only an interest entry carries a notice.
    customer.request(f'{BASE}/{product}', method='PATCH', json={'notify':False}, expected=404)
    store.request('/store/interest-counts', params={'product_id':[f'prod_{i}' for i in range(101)]}, expected=400)

def test_saved_is_idempotent_private_and_per_store(customer, store, fixture):
    book = fixture['local_book']
    body = {'product_id':book['product_id'], 'type':'saved'}
    other = client(store, fixture, fixture['other_customer_token'])
    clear(customer, [book['product_id']])
    def add_once(_):
        return client(store, fixture, fixture['customer_token']).json(BASE, method='POST', json=body)['item']
    with ThreadPoolExecutor(max_workers=3) as pool:
        concurrent = list(pool.map(add_once, range(3)))
    assert len({item['id'] for item in concurrent}) == 1
    try:
        added = customer.request(BASE, method='POST', json=body)
        assert private(added)['item']['id'] == concurrent[0]['id'] and added.json()['interest_count'] is None
        listed = private(customer.request(BASE, params={'type':'saved'}))
        entry = [item for item in listed['items'] if item['product_id']==book['product_id']]
        assert len(entry) == 1 and entry[0]['type'] == 'saved'
        assert entry[0]['product']['title'] == book['title'] and entry[0]['origin'] == 'local' and entry[0]['interest'] is False
        ids = private(customer.request(BASE+'/ids'))
        assert ids['saved'].count(book['product_id']) == 1
        assert all(item['product_id'] != book['product_id'] for item in ids['interest'])
        # Another reader neither sees nor removes this list.
        assert book['product_id'] not in other.json(BASE+'/ids')['saved']
        other.request(f'{BASE}/{book["product_id"]}', method='DELETE', params={'type':'saved'})
        assert book['product_id'] in customer.json(BASE+'/ids')['saved']
        # Each store keeps its own list.
        used = client(store, fixture, fixture['customer_token'], fixture['segundazo_publishable_key'])
        assert book['product_id'] not in used.json(BASE+'/ids')['saved']
    finally:
        removed = customer.request(f'{BASE}/{book["product_id"]}', method='DELETE', params={'type':'saved'})
        assert private(removed)['deleted'] is True
    customer.request(f'{BASE}/{book["product_id"]}', method='DELETE', params={'type':'saved'})
    assert book['product_id'] not in customer.json(BASE+'/ids')['saved']
    # A removed item can be added again without violating the live-item unique index.
    customer.json(BASE, method='POST', json=body)
    clear(customer, [book['product_id']])

def test_interest_only_for_imported_books_with_public_counts(customer, store, fixture):
    imported, local = fixture['import_book']['product_id'], fixture['local_book']['product_id']
    other = client(store, fixture, fixture['other_customer_token'])
    used = client(store, fixture, fixture['customer_token'], fixture['segundazo_publishable_key'])
    clear(customer, [imported, local]); clear(other, [imported]); clear(used, [imported])
    try:
        customer.request(BASE, method='POST', json={'product_id':local, 'type':'interest'}, expected=400)
        # Segundazo sells used copies: no interest there, although saving works.
        used.request(BASE, method='POST', json={'product_id':imported, 'type':'interest'}, expected=400)
        assert used.json(BASE, method='POST', json={'product_id':imported, 'type':'saved'})['item']['type'] == 'saved'
        before = store.json(f'/store/products/{imported}/interest-count')['count']
        first = customer.json(BASE, method='POST', json={'product_id':imported, 'type':'interest'})
        assert first['item']['notify'] is True and first['interest_count'] == before+1
        again = customer.json(BASE, method='POST', json={'product_id':imported, 'type':'interest', 'notify':False})
        assert again['item']['id'] == first['item']['id'] and again['item']['notify'] is False and again['interest_count'] == before+1
        assert other.json(BASE, method='POST', json={'product_id':imported, 'type':'interest'})['interest_count'] == before+2
        # Interest never implies saved, and saved never counts as interest.
        ids = customer.json(BASE+'/ids')
        assert imported not in ids['saved'] and {'product_id':imported, 'notify':False} in ids['interest']
        patched = customer.json(f'{BASE}/{imported}', method='PATCH', json={'notify':True})['item']
        assert patched['notify'] is True and patched['notified_at'] is None
        entry = next(item for item in customer.json(BASE, params={'type':'interest'})['items'] if item['product_id']==imported)
        assert entry['origin'] == 'import' and entry['interest'] is True and entry['count'] == before+2
        # The public page consumes this same persisted import-stage schema.
        reported = store.request('/store/book-origins', params={'product_id':[imported, local]})
        assert reported.json()['origins'][imported]['origin'] == 'import'
        assert reported.json()['origins'][imported]['interest'] is True
        assert reported.json()['origins'][local]['origin'] == 'local'
        assert reported.json()['origins'][local]['interest'] is False
        assert reported.headers['Cache-Control'] == 'public, max-age=30'
        assert 'x-publishable-api-key' in reported.headers['Vary'].lower()
        public = store.request(f'/store/products/{imported}/interest-count')
        assert public.json()['count'] == before+2
        assert public.headers['Cache-Control'] == 'public, max-age=30'
        assert 'x-publishable-api-key' in public.headers['Vary'].lower()
        assert store.json(f'/store/products/{local}/interest-count')['count'] == 0
        counts = store.request('/store/interest-counts', params={'product_id':[imported, local, 'prod_missing']})
        assert counts.json()['counts'] == {imported:before+2, local:0, 'prod_missing':0}
        assert 'x-publishable-api-key' in counts.headers['Vary'].lower()
        # Counts are per store: Segundazo reports no interest for the same product.
        assert used.json(f'/store/products/{imported}/interest-count')['count'] == 0
    finally:
        clear(customer, [imported, local]); clear(other, [imported]); clear(used, [imported])
    assert store.json(f'/store/products/{imported}/interest-count')['count'] == before

def notices(medusa, product_id):
    rows = medusa.json('/admin/notifications', params={'limit':1000})['notifications']
    return [n for n in rows if n.get('template')==NOTICE and n.get('resource_id')==product_id]

def test_arrival_notice_goes_once_to_readers_who_asked(customer, store, medusa, fixture, wait_for):
    product = fixture['import_book']['product_id']
    other = client(store, fixture, fixture['other_customer_token'])
    stage = lambda value: medusa.json(f'/admin/import-interest/{product}/stage', method='POST', json={'stage':value})
    clear(customer, [product]); clear(other, [product])
    stage('evaluacion')
    seen = {n['id'] for n in notices(medusa, product)}
    fresh = lambda: [n for n in notices(medusa, product) if n['id'] not in seen]
    try:
        customer.json(BASE, method='POST', json={'product_id':product, 'type':'interest', 'notify':True})
        other.json(BASE, method='POST', json={'product_id':product, 'type':'interest', 'notify':False})
        row = next(r for r in medusa.json('/admin/import-interest')['rows'] if r['product_id']==product)
        assert row['interested_customers'] == 2 and row['with_notify'] == 1 and row['pending_notify'] == 1
        assert row['stage'] == 'evaluacion' and row['product']['isbn'] == fixture['import_book']['isbn13']
        assert {c['name'] for c in row['product']['sales_channels']} >= {'Segundazo Libros'}
        medusa.request(f'/admin/import-interest/{product}/stage', method='POST', json={'stage':'disponible'}, expected=400)
        # Only imported books have an import stage.
        medusa.request(f'/admin/import-interest/{fixture["local_book"]["product_id"]}/stage', method='POST', json={'stage':'camino'}, expected=400)
        assert stage('local')['stage']['stage'] == 'local'
        def buyer_told(rows): assert [n['to'] for n in rows] == ['buyer@example.com']
        wait_for(fresh, buyer_told)
        # The arrived book stays in the reader's saved list.
        def saved(ids): assert product in ids['saved']
        wait_for(lambda: customer.json(BASE+'/ids'), saved)
        # Arrived books take no new interest.
        customer.request(BASE, method='POST', json={'product_id':product, 'type':'interest'}, expected=400)
        # local → camino → local: the reader who was told is not told again; one who now asks is.
        stage('camino')
        other.json(f'{BASE}/{product}', method='PATCH', json={'notify':True})
        stage('local')
        def both_once(rows): assert sorted(n['to'] for n in rows) == ['buyer@example.com', 'wishlist-other@example.com']
        wait_for(fresh, both_once)
        row = next(r for r in medusa.json('/admin/import-interest', params={'stage':'local'})['rows'] if r['product_id']==product)
        assert row['pending_notify'] == 0
    finally:
        stage('evaluacion')
        clear(customer, [product]); clear(other, [product])

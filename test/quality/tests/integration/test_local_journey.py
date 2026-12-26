"""Local + Celesa purchase journey against the real Compose quality services.

Pending cases of docs/validaciones/inventario-local-casos-integracion.md covered here:
- Compra mixta: one bag/order with the canonical (Celesa) and the local variant of the
  same ISBN keeps two lines, two variants and independent prices.
- ERP: the real commerce worker (commerce_orders.sync_order) propagates that order;
  only the local line reserves, and only in the local warehouse.
- Destino / Calendario: Bogotá (1) and another city (5) for local, 15 for Celesa,
  as business dates that exclude weekends and a holiday configured in ERP.
- Visual/accesibilidad: storefront selector on desktop and 360 px, price follows the
  chosen variant, quantity never reaches zero, bag lines keep their own lead time.

No mocks. Known limits (see .local-quality/claude-review/journey-result.md):
- QA Directus has no `pending_books`, so a Celesa offer (which turns on the publisher
  enrichment requirement) can never publish there. The test therefore plays the bridge
  role ONLY to publish the Medusa side (canonical inventory item, backorder flag and one
  local-snapshot with the exact ERP values); the ERP order propagation, reservation,
  delivery dates and the later worker snapshot are produced by the real worker.
- ERP uses nowdate(); a Friday order cannot be forced without changing the server clock.
- The worker re-reads every Medusa order each cycle and raises for a local line without
  an enabled ERP item, so this test never disables its ERP item afterwards.
"""
import csv, datetime, io, json, os, re, time
from pathlib import Path
import pytest
from playwright.sync_api import expect
from conftest import ROOT, API
from quality.catalog import synthetic_isbn, clone_bibliography

pytestmark = [pytest.mark.integration]

BASE = 'https://storefront-tls:8443'
COMPANY = 'Pruebas Integracion Libreria'
# ERP_WAREHOUSE in compose; without ERP_CELESA_WAREHOUSE it is also the Celesa warehouse.
MAIN_WAREHOUSE = 'Pruebas Contrato - PIL'
LOCAL_IMPORT = '/api/method/bookstore_imports.local_inventory.'
LOCAL_PRICE = 37000
LOCAL_STOCK = 3
BOGOTA = {'first_name': 'Prueba', 'last_name': 'Recorrido', 'address_1': 'Calle 1', 'city': 'Bogotá',
          'country_code': 'co', 'postal_code': '110111'}
MEDELLIN = {**BOGOTA, 'city': 'Medellín', 'postal_code': '050001'}


# ---------------------------------------------------------------- helpers

def erp_list(erp, doctype, filters, fields):
    return erp.json('/api/resource/' + doctype, params={'filters': json.dumps(filters), 'fields': json.dumps(fields),
        'limit_page_length': 100})['data']


def erp_create(erp, doctype, body):
    return erp.json('/api/resource/' + doctype, method='POST', json=body)['data']


def raw(api, path, method='POST', **kwargs):
    return api.session.request(method, api.url + path, timeout=120, **kwargs)


def business_date(start, days, holidays):
    """Independent oracle: next `days` business days after `start`, skipping weekends/holidays."""
    current = datetime.date.fromisoformat(str(start)[:10])
    while days:
        current += datetime.timedelta(days=1)
        if current.weekday() < 5 and current.isoformat() not in holidays:
            days -= 1
    return current.isoformat()


def next_weekday(day):
    day += datetime.timedelta(days=1)
    while day.weekday() >= 5:
        day += datetime.timedelta(days=1)
    return day


def thousands(amount):
    return f'{int(amount):,}'.replace(',', '.')


def cop(amount):
    """es-CO currency text as rendered by fmtCOP ("$ 41.000", any space)."""
    return re.compile(r'^\$\s?' + re.escape(thousands(amount)) + r'$')


def expect_value(field, expected):
    def check(rows):
        assert rows and rows[0][field] == expected, rows
    return check


def no_overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Desbordamiento horizontal'


def report_path(name):
    path = ROOT / Path(os.environ.get('QUALITY_REPORT_DIR', '.local-quality/reports')) / 'local-journey' / name
    path.parent.mkdir(parents=True, exist_ok=True)
    return str(path)


def public_variants(store, fixture, product_id):
    product = store.json('/store/products/' + product_id, params={'region_id': fixture['region_id'],
        'fields': 'id,*variants,*variants.calculated_price,+variants.inventory_quantity,+variants.metadata'})['product']
    return {v['id']: v for v in product['variants']}


# ------------------------------------------------- ERP + Medusa journey

def apply_local_import(erp, isbn, warehouse, quantity, price):
    """Same reviewed CSV flow a stock manager uses (whitelisted analyze/apply_import)."""
    name = erp_create(erp, 'Local Inventory Import', {'company': COMPANY, 'warehouse': warehouse,
        'source_file': '/private/files/quality-local-placeholder.csv'})['name']
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator='\n')
    writer.writerow(['isbn', 'cantidad', 'precio_cop']); writer.writerow([isbn, quantity, str(price)])
    uploaded = erp.json('/api/method/upload_file', method='POST',
        files={'file': (f'quality-journey-{name}-{time.time_ns()}.csv', buffer.getvalue().encode(), 'text/csv')},
        data={'doctype': 'Local Inventory Import', 'docname': name, 'fieldname': 'source_file', 'is_private': '1'})['message']
    erp.json('/api/resource/Local Inventory Import/' + name, method='PUT', json={'source_file': uploaded['file_url']})
    review = erp.json(LOCAL_IMPORT + 'analyze', method='POST', json={'name': name})['message']
    assert review['valid_count'] == 1 and review['error_count'] == 0, review
    applied = erp.json(LOCAL_IMPORT + 'apply_import', method='POST', json={'name': name})['message']
    assert applied['status'] == 'Importado' and applied['reconciliation'], applied
    return name


def configure_holidays(erp, run):
    """Holiday on the next business day after yesterday/today/tomorrow (runner clock),
    so the ERP order date, whatever its timezone, has a holiday right after it."""
    today = datetime.date.today()
    mine = sorted({next_weekday(today + datetime.timedelta(days=offset)).isoformat() for offset in (-1, 0, 1)})
    marker = f'QA recorrido local {run}'
    company = erp.json('/api/resource/Company/' + COMPANY)['data']
    name = company.get('default_holiday_list')
    start, end = (today - datetime.timedelta(days=30)).isoformat(), (today + datetime.timedelta(days=180)).isoformat()
    if name:
        current = erp.json('/api/resource/Holiday List/' + name)['data']
        existing = {str(h['holiday_date'])[:10] for h in current.get('holidays', [])}
        rows = current.get('holidays', []) + [{'holiday_date': d, 'description': marker} for d in mine if d not in existing]
        mine = [d for d in mine if d not in existing]
        erp.json('/api/resource/Holiday List/' + name, method='PUT', json={'holidays': rows,
            'from_date': min(str(current['from_date'])[:10], start), 'to_date': max(str(current['to_date'])[:10], end)})
    else:
        name = 'Pruebas Recorrido Local'
        if not erp_list(erp, 'Holiday List', {'name': name}, ['name']):
            erp_create(erp, 'Holiday List', {'holiday_list_name': name, 'from_date': start, 'to_date': end,
                'holidays': [{'holiday_date': d, 'description': marker} for d in mine]})
        else:
            current = erp.json('/api/resource/Holiday List/' + name)['data']
            existing = {str(h['holiday_date'])[:10] for h in current.get('holidays', [])}
            mine = [d for d in mine if d not in existing]
            erp.json('/api/resource/Holiday List/' + name, method='PUT', json={'from_date': min(str(current['from_date'])[:10], start),
                'to_date': max(str(current['to_date'])[:10], end),
                'holidays': current.get('holidays', []) + [{'holiday_date': d, 'description': marker} for d in mine]})
        # Kept afterwards: local orders already synced need a company calendar on every cycle.
        erp.json('/api/resource/Company/' + COMPANY, method='PUT', json={'default_holiday_list': name})
    assert erp.json('/api/resource/Company/' + COMPANY)['data']['default_holiday_list'] == name

    def cleanup():
        current = erp.json('/api/resource/Holiday List/' + name)['data']
        kept = [h for h in current.get('holidays', []) if h.get('description') != marker]
        erp.json('/api/resource/Holiday List/' + name, method='PUT', json={'holidays': kept})
    return name, set(mine), cleanup


def holiday_dates(erp, name):
    return {str(h['holiday_date'])[:10] for h in erp.json('/api/resource/Holiday List/' + name)['data'].get('holidays', [])}


def checkout(api, fixture, address, lines):
    cart = api.json('/store/carts', method='POST', json={'region_id': fixture['region_id'], 'email': 'buyer@example.com',
        'shipping_address': address, 'billing_address': address})['cart']
    for variant, quantity in lines:
        api.json(f"/store/carts/{cart['id']}/line-items", method='POST', json={'variant_id': variant, 'quantity': quantity})
    options = api.json('/store/shipping-options', params={'cart_id': cart['id']})['shipping_options']
    assert options, 'Sin opciones de envío'
    api.json(f"/store/carts/{cart['id']}/shipping-methods", method='POST', json={'option_id': options[0]['id']})
    payment = api.json('/store/payment-collections', method='POST', json={'cart_id': cart['id']})['payment_collection']
    api.json(f"/store/payment-collections/{payment['id']}/payment-sessions", method='POST', json={'provider_id': 'pp_system_default'})
    completed = api.json(f"/store/carts/{cart['id']}/complete", method='POST')
    assert completed['type'] == 'order', completed
    return completed['order']


@pytest.mark.catalog
@pytest.mark.erp
@pytest.mark.services('erpnext', 'directus', 'akeneo', 'onix-sync', 'medusa')
def test_mixed_local_celesa_order_reserves_only_local_with_destination_business_dates(
        erp, directus, onix_sync, medusa, store, customer, fixture, source_books, wait_for):
    # Administrative fixture preparation (supplier, warehouse and holiday list)
    # uses the isolated QA administrator, not the restricted bridge account.
    admin = API(erp.url, headers={'Host': 'frontend'})
    admin.json('/api/method/login', method='POST', json={'usr': 'Administrator', 'pwd': 'Quality-ERPNext-local-2026!'})
    erp = admin
    run = int(time.time() * 1000)
    isbn = synthetic_isbn((run + 313) % 10**9)
    code = 'QUALITY-JOURNEY-' + isbn
    local_warehouse_name = f'Pruebas Recorrido {run}'
    local_warehouse = local_warehouse_name + ' - PIL'
    state = {'orders': [], 'enabled': False, 'item': False, 'book': None, 'product': None, 'holidays': None}
    try:
        # 1. Medusa local location for a per-run ERP warehouse; the worker needs exactly one.
        location = medusa.json('/admin/stock-locations', method='POST', json={'name': f'quality-journey-{run}',
            'metadata': {'supply_type': 'local', 'erpnext_warehouse': local_warehouse}})['stock_location']
        warehouse_co = next(l for l in medusa.json('/admin/stock-locations')['stock_locations'] if l['name'] == 'warehouse-co')
        probe = raw(medusa, '/admin/erpnext/local-snapshot', json={'isbn': isbn, 'item_code': code, 'location_id': location['id'],
            'warehouse': 'Bodega ajena - PIL', 'stocked_quantity': 0, 'approved_price_cop': LOCAL_PRICE, 'approval': 'probe',
            'acknowledged_fulfilled_quantity': 0})
        # 503 = PostgreSQL guard missing. Fail before touching ERP so the worker is never left half configured.
        assert probe.status_code == 422 and 'ubicación' in probe.text, f'Guarda local no activa: HTTP {probe.status_code} {probe.text[:200]}'

        # 2. ERP: Celesa supplier, separate local warehouse, book item (commerce still off) and reviewed CSV.
        if not erp_list(erp, 'Supplier', {'name': 'Celesa'}, ['name']):
            erp_create(erp, 'Supplier', {'supplier_name': 'Celesa', 'supplier_type': 'Company',
                'supplier_group': 'All Supplier Groups', 'country': 'Spain', 'default_currency': 'EUR'})
        erp_create(erp, 'Warehouse', {'warehouse_name': local_warehouse_name, 'company': COMPANY, 'parent_warehouse': 'All Warehouses - PIL'})
        assert local_warehouse != MAIN_WAREHOUSE
        erp_create(erp, 'Item', {'item_code': code, 'item_name': 'Recorrido local ' + isbn, 'item_group': 'Pruebas Contrato',
            'stock_uom': 'Nos', 'is_stock_item': 1, 'valuation_rate': 1000, 'custom_commerce_isbn': isbn,
            'custom_commerce_enabled': 0, 'custom_commerce_mode': 'on_demand', 'custom_commerce_supplier': 'Celesa',
            'custom_commerce_lead_days': 15})
        state['item'] = True
        approval = apply_local_import(erp, isbn, local_warehouse, LOCAL_STOCK, LOCAL_PRICE)
        item = erp.json('/api/resource/Item/' + code)['data']
        assert item['custom_local_inventory_warehouse'] == local_warehouse and float(item['custom_local_price_cop']) == LOCAL_PRICE
        assert item['custom_local_delivery_baseline_set'] == 1

        # 3. Medusa canonical book (real Directus/Akeneo/onix-sync chain). Celesa = backorder on zero stock.
        book = directus.json('/items/books', method='POST', json={'identity_key': code, 'record_reference': isbn,
            'isbn13': isbn, 'catalog_status': 'draft'})['data']
        state['book'] = book['id']
        clone_bibliography(directus, source_books[0]['id'], book['id'], isbn, 'Recorrido local ' + isbn)
        onix_sync.json('/sync/products', method='POST', json={'isbns': [isbn]})
        medusa.json('/admin/inventory-items', method='POST', json={'sku': isbn, 'title': isbn, 'requires_shipping': True,
            'location_levels': [{'location_id': warehouse_co['id'], 'stocked_quantity': 0}]})
        def published(r):
            assert len(r['products']) == 1 and r['products'][0]['status'] == 'published'
            assert r['products'][0]['metadata']['catalog_sync_status'] == 'ready'
            assert r['products'][0]['sales_channels']
        product = wait_for(lambda: medusa.json('/admin/products', params={'handle': isbn,
            'fields': 'id,status,metadata,*variants,*sales_channels'}), published, timeout=150)['products'][0]
        state['product'] = product['id']
        base = next(v for v in product['variants'] if v['sku'] == isbn)
        medusa.json(f"/admin/products/{product['id']}/variants/{base['id']}", method='POST', json={'allow_backorder': True})
        for channel in product['sales_channels']:
            medusa.json(f"/admin/stock-locations/{location['id']}/sales-channels", method='POST', json={'add': [channel['id']]})
        # Same absolute snapshot the ERP bridge computes for this item (stock, price, approval, deliveries 0).
        bridge = raw(medusa, '/admin/erpnext/local-snapshot', json={'isbn': isbn, 'item_code': code, 'location_id': location['id'],
            'warehouse': local_warehouse, 'stocked_quantity': LOCAL_STOCK, 'approved_price_cop': LOCAL_PRICE,
            'approval': approval, 'acknowledged_fulfilled_quantity': 0})
        assert bridge.status_code == 200 and bridge.json()['result']['status'] == 'ready', bridge.text[:300]
        local_variant = bridge.json()['result']['variantId']
        local_inventory = medusa.json('/admin/inventory-items', params={'sku': 'literaria-local-' + isbn})['inventory_items']
        assert len(local_inventory) == 1
        local_inventory = local_inventory[0]
        bridged_at = local_inventory['metadata']['erpnext_updated_at']

        public = public_variants(store, fixture, product['id'])
        assert set(public) >= {base['id'], local_variant} and local_variant != base['id']
        celesa_price = public[base['id']]['calculated_price']['calculated_amount']
        assert public[local_variant]['calculated_price']['calculated_amount'] == LOCAL_PRICE
        assert celesa_price > 0 and celesa_price != LOCAL_PRICE, 'Precios no independientes o ausentes'
        assert public[local_variant]['inventory_quantity'] == LOCAL_STOCK
        meta = public[local_variant]['metadata']
        assert (meta['supply_type'], meta['delivery_bogota_business_days'], meta['delivery_colombia_business_days']) == ('local', 1, 5)

        # 4. ERP price for the canonical line (keeps the product published once the worker owns it) and calendar.
        today = datetime.date.today().isoformat()
        price = erp_create(erp, 'Book Commerce Price', {'item_code': code, 'currency': 'COP', 'unit_cost': celesa_price,
            'exchange_rate': 1, 'import_unit_cost': 0, 'margin_percent': 0, 'rounding': 1, 'landed_unit_cost': celesa_price,
            'suggested_price': celesa_price, 'valid_from': today, 'valid_until': '2099-01-01'})
        erp.json('/api/method/frappe.client.submit', method='POST', json={'doc': price})
        holiday_list, added, cleanup = configure_holidays(erp, run)
        state['holidays'] = cleanup

        # 5. Two mixed orders (Bogotá, Medellín): same ISBN, two lines and two variants each.
        lines = [(base['id'], 1), (local_variant, 1)]
        for address in (BOGOTA, MEDELLIN):
            order = checkout(customer, fixture, address, lines)
            state['orders'].append(order)
        # Enable right after checkout: until then the worker cannot resolve the local lines.
        erp.json('/api/resource/Item/' + code, method='PUT', json={'custom_commerce_enabled': 1})
        state['enabled'] = True

        # Exact read projection of workflow 07. Payment data must stay in
        # Medusa, but the session identifiers must survive this list query.
        projection = 'id,status,currency_code,*items,*items.detail,shipping_address.city,payment_collections.payment_sessions.id'
        rows = medusa.json('/admin/orders', params={'limit': 100, 'offset': 0, 'fields': projection})['orders']
        for order in state['orders']:
            projected = next(row for row in rows if row['id'] == order['id'])
            assert projected['shipping_address']['city']
            sessions = [session for group in projected['payment_collections'] for session in group['payment_sessions']]
            assert sessions and all(session['id'] and 'data' not in session for session in sessions)
            by_variant = {i['variant_id']: i for i in order['items']}
            assert len(order['items']) == 2 and set(by_variant) == {base['id'], local_variant}, order['items']
            assert by_variant[local_variant]['unit_price'] == LOCAL_PRICE
            assert by_variant[base['id']]['unit_price'] == celesa_price
        reservations = medusa.json('/admin/reservations', params={'inventory_item_id': local_inventory['id'], 'limit': 100})['reservations']
        local_lines = {next(i['id'] for i in o['items'] if i['variant_id'] == local_variant) for o in state['orders']}
        assert {r['line_item_id'] for r in reservations} == local_lines and all(r['location_id'] == location['id'] for r in reservations)
        assert sum(r['quantity'] for r in reservations) == 2

        # 6. Real worker -> ERP Sales Orders.
        holidays = holiday_dates(erp, holiday_list)
        sales = {}
        for order, address in zip(state['orders'], (BOGOTA, MEDELLIN)):
            def one(rows):
                assert len(rows) == 1 and rows[0]['docstatus'] == 1, rows
            name = wait_for(lambda: erp_list(erp, 'Sales Order', {'custom_medusa_order_id': order['id']}, ['name', 'docstatus']),
                one, timeout=180)[0]['name']
            so = erp.json('/api/resource/Sales Order/' + name)['data']
            sales[order['id']] = so
            line_ids = {i['variant_id']: i['id'] for i in order['items']}
            rows = {row['custom_medusa_line_id']: row for row in so['items']}
            assert set(rows) == set(line_ids.values()), so['items']
            local_row, celesa_row = rows[line_ids[local_variant]], rows[line_ids[base['id']]]
            assert (local_row['item_code'], local_row['warehouse'], local_row['reserve_stock']) == (code, local_warehouse, 1), local_row
            assert (celesa_row['item_code'], celesa_row['warehouse'], celesa_row['reserve_stock']) == (code, MAIN_WAREHOUSE, 0), celesa_row
            assert float(local_row['rate']) == LOCAL_PRICE and float(celesa_row['rate']) == celesa_price
            assert float(local_row['qty']) == 1 and float(celesa_row['qty']) == 1
            entries = erp_list(erp, 'Stock Reservation Entry', {'voucher_type': 'Sales Order', 'voucher_no': name, 'docstatus': 1},
                ['warehouse', 'reserved_qty', 'voucher_detail_no', 'item_code'])
            assert len(entries) == 1, f'Solo la línea local reserva: {entries}'
            assert (entries[0]['warehouse'], float(entries[0]['reserved_qty']), entries[0]['voucher_detail_no']) == (local_warehouse, 1.0, local_row['name'])
            # Calendar: business dates from the ERP order date, excluding weekends and the company holidays.
            start = so['transaction_date']
            local_days = 1 if address is BOGOTA else 5
            expected_local, expected_celesa = business_date(start, local_days, holidays), business_date(start, 15, holidays)
            assert str(local_row['delivery_date'])[:10] == expected_local, (start, local_days, local_row['delivery_date'])
            assert str(celesa_row['delivery_date'])[:10] == expected_celesa, (start, celesa_row['delivery_date'])
            assert str(so['delivery_date'])[:10] == max(expected_local, expected_celesa)
            for value in (expected_local, expected_celesa):
                assert datetime.date.fromisoformat(value).weekday() < 5 and value not in holidays
            if address is BOGOTA:
                assert added, 'No se pudo añadir un feriado de prueba: todas las fechas ya eran feriados'
                assert business_date(start, 1, holidays - added) != expected_local, \
                    f'El feriado configurado no cayó tras la fecha ERP {start}; no se demuestra la exclusión de feriados'
                assert any(start < day <= expected_local for day in added)

        bins = {row['warehouse']: row for row in erp_list(erp, 'Bin', {'item_code': code}, ['warehouse', 'actual_qty', 'reserved_stock'])}
        assert float(bins[local_warehouse]['actual_qty']) == LOCAL_STOCK and float(bins[local_warehouse]['reserved_stock']) == 2, bins
        main = bins.get(MAIN_WAREHOUSE, {'actual_qty': 0, 'reserved_stock': 0})
        assert float(main['actual_qty']) == 0 and float(main['reserved_stock'] or 0) == 0, 'Celesa no reserva ni descuenta stock'

        # 7. The worker's own local snapshot converges on the same balance (reservations are web orders).
        def converged(items):
            meta = items[0]['metadata']
            assert meta['erpnext_updated_at'] != bridged_at and meta['erpnext_item_code'] == code
            assert meta['erpnext_stocked_quantity'] == LOCAL_STOCK and meta['erpnext_local_approval'] == approval
        wait_for(lambda: medusa.json('/admin/inventory-items', params={'sku': 'literaria-local-' + isbn})['inventory_items'],
            converged, timeout=120)
        levels = medusa.json(f"/admin/inventory-items/{local_inventory['id']}/location-levels")['inventory_levels']
        assert [(l['location_id'], l['stocked_quantity'], l['reserved_quantity']) for l in levels] == [(location['id'], LOCAL_STOCK, 2)]

        # 8. Cancellation before dispatch releases ERP and Medusa reservations, keeps physical stock.
        for order in state['orders']:
            medusa.json(f"/admin/orders/{order['id']}/cancel", method='POST')
        for order in state['orders']:
            wait_for(lambda: erp_list(erp, 'Sales Order', {'custom_medusa_order_id': order['id']}, ['docstatus']),
                expect_value('docstatus', 2), timeout=120)
            assert not erp_list(erp, 'Stock Reservation Entry', {'voucher_no': sales[order['id']]['name'], 'docstatus': 1}, ['name'])
        local_bin = erp_list(erp, 'Bin', {'item_code': code, 'warehouse': local_warehouse}, ['actual_qty', 'reserved_stock'])[0]
        assert float(local_bin['actual_qty']) == LOCAL_STOCK and float(local_bin['reserved_stock']) == 0
        assert not medusa.json('/admin/reservations', params={'inventory_item_id': local_inventory['id'], 'limit': 100})['reservations']
    finally:
        # An order with a local line must keep an enabled ERP item, or every worker cycle fails.
        if state['orders'] and not state['enabled']:
            erp.json('/api/resource/Item/' + code, method='PUT', json={'custom_commerce_enabled': 1})
        for order in state['orders']:
            raw(medusa, f"/admin/orders/{order['id']}/cancel")
        if state['holidays']:
            state['holidays']()
        if state['product']:
            raw(medusa, f"/admin/products/{state['product']}", json={'status': 'draft'})
        if state['book']:
            directus.json('/items/books/' + state['book'], method='PATCH', json={'catalog_status': 'draft', 'active': False})
            onix_sync.json('/sync/products', method='POST', json={'isbns': [isbn]})
        if state['item'] and not state['orders']:
            erp.json('/api/resource/Item/' + code, method='PUT', json={'disabled': 1})


# ------------------------------------------------------ storefront (browser)

VIEWPORTS = pytest.mark.parametrize('viewport', [{'width': 1280, 'height': 900}, {'width': 360, 'height': 800}], ids=['desktop', 'mobile'])


@pytest.mark.e2e
@pytest.mark.services('storefront', 'medusa')
@VIEWPORTS
def test_supply_selector_is_accessible_and_price_follows_variant_without_zero_quantity(page, fixture, store, viewport):
    book = fixture['local_book']
    variants = public_variants(store, fixture, book['product_id'])
    local, supplier = variants[book['local_variant_id']], variants[book['variant_id']]
    local_price, supplier_price = local['calculated_price']['calculated_amount'], supplier['calculated_price']['calculated_amount']
    assert local_price != supplier_price and local['inventory_quantity'] > 1
    page.set_viewport_size(viewport)
    page.goto(BASE + '/producto/' + book['isbn13'])
    group = page.get_by_role('group', name='Disponibilidad')
    expect(group.get_by_role('radio')).to_have_count(2)
    local_radio = group.get_by_role('radio', name=re.compile(r'^Inventario local'))
    supplier_radio = group.get_by_role('radio', name=re.compile(r'^Proveedor'))
    expect(local_radio).to_be_checked()  # local with stock is the primary offer
    expect(group).not_to_contain_text('agotado')
    price, stock, delivery = page.locator('.pdp__price'), page.locator('.pdp__stock'), page.locator('.pdp__delivery')
    quantity = page.locator('.pdp__actions .qty span')
    less, more = page.get_by_role('button', name='Disminuir cantidad'), page.get_by_role('button', name='Aumentar cantidad')
    add = page.locator('.pdp__add')
    expect(price).to_have_text(cop(local_price))
    expect(stock).to_have_text(f"Inventario local · {local['inventory_quantity']} disponibles")
    expect(delivery).to_have_text('Entrega local estimada: Bogotá aproximadamente 1 día hábil; '
        'otras ciudades de Colombia aproximadamente 5 días hábiles.')
    expect(page.locator('.pdp__price-row')).not_to_contain_text('EUR')  # no import reference on the local variant
    expect(quantity).to_have_text('1')
    less.click(); less.click()
    expect(quantity).to_have_text('1')
    more.click()
    expect(quantity).to_have_text('2')
    expect(add).to_have_text(re.compile(r'Añadir — \$\s?' + re.escape(thousands(local_price * 2))))
    expect(add).to_be_enabled()
    # Keyboard: arrow keys move the native radio group to the other variant.
    local_radio.focus()
    page.keyboard.press('ArrowDown')
    expect(supplier_radio).to_be_checked()
    expect(supplier_radio).to_be_focused()
    expect(price).to_have_text(cop(supplier_price))
    expect(stock).not_to_contain_text('Inventario local')
    expect(quantity).to_have_text('1')  # choosing another origin resets, never to zero
    less.click()
    expect(quantity).to_have_text('1')
    expect(add).to_be_enabled()
    for label in group.locator('label').all():
        label.scroll_into_view_if_needed()
        box = label.bounding_box()
        assert box and box['height'] >= 24 and box['x'] >= 0 and box['x'] + box['width'] <= viewport['width'], box
    no_overflow(page)
    page.screenshot(path=report_path(f"selector-{viewport['width']}.png"), full_page=True)


@pytest.mark.e2e
@pytest.mark.services('storefront', 'medusa')
@VIEWPORTS
def test_bag_keeps_local_and_supplier_lines_with_own_price_and_destination_lead_time(page, fixture, store, viewport):
    book, imported = fixture['local_book'], fixture['import_book']
    variants = public_variants(store, fixture, book['product_id'])
    local_price = variants[book['local_variant_id']]['calculated_price']['calculated_amount']
    supplier_price = variants[book['variant_id']]['calculated_price']['calculated_amount']
    imported_price = public_variants(store, fixture, imported['product_id'])[imported['variant_id']]['calculated_price']['calculated_amount']
    page.set_viewport_size(viewport)
    page.goto(BASE + '/producto/' + book['isbn13'])
    group = page.get_by_role('group', name='Disponibilidad')
    add = page.locator('.pdp__add')
    expect(group.get_by_role('radio', name=re.compile(r'^Inventario local'))).to_be_checked()
    add.click()
    expect(add).to_contain_text('Añadido a tu bolsa', timeout=15000)
    group.get_by_role('radio', name=re.compile(r'^Proveedor')).check()
    add.click()
    expect(add).to_contain_text('Añadido a tu bolsa', timeout=15000)
    page.goto(BASE + '/producto/' + imported['isbn13'])
    page.locator('.pdp__add').click()
    expect(page.locator('.pdp__add')).to_contain_text('Añadido a tu bolsa', timeout=15000)
    cart_id = next(c['value'] for c in page.context.cookies(BASE) if c['name'] == '_medusa_cart_id')

    cart = store.json('/store/carts/' + cart_id, params={'fields': '*items'})['cart']
    by_variant = {i['variant_id']: i for i in cart['items']}
    assert set(by_variant) == {book['local_variant_id'], book['variant_id'], imported['variant_id']}, cart['items']
    assert [by_variant[v]['quantity'] for v in by_variant] == [1, 1, 1]
    assert by_variant[book['local_variant_id']]['unit_price'] == local_price
    assert by_variant[book['variant_id']]['unit_price'] == supplier_price
    assert by_variant[imported['variant_id']]['unit_price'] == imported_price

    page.goto(BASE + '/bolsa')
    lines = page.locator('.bag-item')
    expect(lines).to_have_count(3)
    local_line = lines.filter(has_text='Inventario local')
    supplier_line = lines.filter(has_text=book['title']).filter(has_not_text='Inventario local')
    imported_line = lines.filter(has_text=imported['title'])
    for line, amount in ((local_line, local_price), (supplier_line, supplier_price), (imported_line, imported_price)):
        expect(line).to_have_count(1)
        expect(line.locator('.bag-item__price')).to_have_text(cop(amount))
        expect(line.get_by_label('Cantidad')).to_have_text('1')
    celesa = 'Celesa · entrega estimada: 15 días hábiles.'
    supplier_text = re.compile(r'Entrega estimada: \d+ días? hábil')
    # No destination yet: both local lead times are quoted.
    expect(local_line).to_contain_text('Inventario local · Bogotá: aproximadamente 1 día hábil; '
        'otras ciudades de Colombia: aproximadamente 5 días hábiles.')
    expect(imported_line).to_contain_text(celesa)
    expect(supplier_line).to_contain_text(supplier_text)
    no_overflow(page)
    page.screenshot(path=report_path(f"bag-no-city-{viewport['width']}.png"), full_page=True)

    for address, local_text in ((BOGOTA, 'Inventario local · entrega estimada en Bogotá: aproximadamente 1 día hábil.'),
                                ({**BOGOTA, 'city': 'Bogotá, D.C.'}, 'Inventario local · entrega estimada en Bogotá: aproximadamente 1 día hábil.'),
                                ({**BOGOTA, 'city': 'Bogotá D. C.'}, 'Inventario local · entrega estimada en Bogotá: aproximadamente 1 día hábil.'),
                                (MEDELLIN, 'Inventario local · entrega estimada: aproximadamente 5 días hábiles en otras ciudades de Colombia.')):
        store.json('/store/carts/' + cart_id, method='POST', json={'shipping_address': address})
        # The bag reads a tag-cached cart: a real quantity action revalidates it, as for a buyer.
        quantity = imported_line.get_by_label('Cantidad')
        imported_line.get_by_role('button', name='Sumar uno').click()
        expect(quantity).to_have_text('2', timeout=15000)
        imported_line.get_by_role('button', name='Restar uno').click()
        expect(quantity).to_have_text('1', timeout=15000)
        page.reload()
        expect(lines).to_have_count(3)
        expect(local_line).to_contain_text(local_text)
        expect(imported_line).to_contain_text(celesa)  # destination never changes the Celesa plazo
        expect(supplier_line).to_contain_text(supplier_text)
        for line, amount in ((local_line, local_price), (supplier_line, supplier_price), (imported_line, imported_price)):
            expect(line.locator('.bag-item__price')).to_have_text(cop(amount))
            expect(line.get_by_label('Cantidad')).to_have_text('1')
        no_overflow(page)
        page.screenshot(path=report_path(f"bag-{address['city'].lower()}-{viewport['width']}.png"), full_page=True)

    # Reach the real local stock limit, then reject one more without leaving the bag.
    maximum = int(variants[book['local_variant_id']]['inventory_quantity'])
    assert 1 <= maximum <= 20, 'QA fixture must have a small positive controlled stock'
    for quantity in range(2, maximum + 1):
        local_line.get_by_role('button', name='Sumar uno').click()
        expect(local_line.get_by_label('Cantidad')).to_have_text(str(quantity), timeout=15000)
    local_line.get_by_role('button', name='Sumar uno').click()
    expect(local_line.get_by_role('alert')).to_contain_text('No pudimos actualizar la cantidad', timeout=15000)
    expect(lines).to_have_count(3)
    expect(local_line.get_by_label('Cantidad')).to_have_text(str(maximum))
    persisted = store.json('/store/carts/' + cart_id, params={'fields': '*items'})['cart']
    assert next(i for i in persisted['items'] if i['variant_id'] == book['local_variant_id'])['quantity'] == maximum
    for quantity in range(maximum - 1, 0, -1):
        local_line.get_by_role('button', name='Restar uno').click()
        expect(local_line.get_by_label('Cantidad')).to_have_text(str(quantity), timeout=15000)

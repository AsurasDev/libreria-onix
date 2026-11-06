"""In-process ERPNext checks for local inventory that HTTP cannot force.

Quality Docker only. Not whitelisted; the coordinator runs it with
``bench --site frontend execute bookstore_imports.local_inventory_integration_tests.run``.
Every change is rolled back in the same transaction. HTTP-observable cases
(permissions, integrity, repetition, absent rows, COP formats, reconciliation
failure on a second row) live in test/quality/tests/integration/test_local_inventory.py.
"""
import json
import os
import sys
import time
import frappe
from .local_inventory import DOCTYPE, analyze, apply_import

COMPANY = 'Pruebas Integracion Libreria'
WAREHOUSE = 'Pruebas Contrato - PIL'


def _guard():
    if os.environ.get('ERP_COMPANY') != COMPANY or os.environ.get('DB_HOST') != 'erp-db' or frappe.local.site != 'frontend':
        raise RuntimeError('Estas pruebas solo admiten el ERP Docker quality.')
    if frappe.db.get_value('Warehouse', WAREHOUSE, 'company') != COMPANY:
        raise RuntimeError('Falta la bodega de pruebas de la empresa quality.')


def _isbns(count):
    prefix = '979' + str(int(time.time() * 1000) % 10**9).zfill(9)
    out = []
    for n in range(count):
        raw = str(int(prefix) + n)
        out.append(raw + str((-sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(raw))) % 10))
    return out


def _item(isbn, **extra):
    return frappe.get_doc({'doctype': 'Item', 'item_code': 'QUALITY-LOCAL-' + isbn, 'item_name': 'Inventario local ' + isbn,
        'item_group': 'Pruebas Contrato', 'stock_uom': 'Nos', 'is_stock_item': 1, 'valuation_rate': 1000,
        'custom_commerce_isbn': isbn, 'custom_commerce_enabled': 0, **extra}).insert().name


def _import(rows, files):
    content = ('isbn,cantidad,precio_cop\n' + ''.join(f'{i},{q},{p}\n' for i, q, p in rows)).encode()
    doc = frappe.get_doc({'doctype': DOCTYPE, 'company': COMPANY, 'warehouse': WAREHOUSE,
        'source_file': '/private/files/quality-local-placeholder.csv'}).insert()
    file = frappe.get_doc({'doctype': 'File', 'file_name': 'quality-local-' + doc.name + '.csv', 'is_private': 1,
        'attached_to_doctype': DOCTYPE, 'attached_to_name': doc.name, 'attached_to_field': 'source_file',
        'content': content}).insert()
    files.append(file.file_url)
    doc.source_file = file.file_url
    doc.save()
    return doc.name


def _reconciliations(code):
    return frappe.db.sql('''SELECT DISTINCT r.name FROM `tabStock Reconciliation` r
      JOIN `tabStock Reconciliation Item` i ON i.parent=r.name
      WHERE r.docstatus=1 AND i.item_code=%s''', (code,), pluck=True)


def _actual(code):
    return float(frappe.db.get_value('Bin', {'item_code': code, 'warehouse': WAREHOUSE}, 'actual_qty') or 0)


def check_second_row_price_failure(files):
    """Row 2 fails while saving local price, after the reconciliation was submitted."""
    first, second = _isbns(2)
    a, b = _item(first), _item(second)
    name = _import([(first, 3, '45000'), (second, 2, '38000.50')], files)
    assert analyze(name)['valid_count'] == 2
    # Corrupt state the review does not inspect; Item validation rejects it on save.
    frappe.db.set_value('Item', b, 'custom_book_condition', 'qa-corrupt', update_modified=False)
    frappe.db.savepoint('qa_local_second_row')
    try:
        apply_import(name)
        raise AssertionError('La aplicación aceptó una segunda fila inválida')
    except frappe.ValidationError as error:
        failure = str(error)
    # Inside the failed transaction row 1 had already been written: proves the failure is mid-document.
    mid = {'reconciliations': len(_reconciliations(a)), 'first_price': frappe.db.get_value('Item', a, 'custom_local_price_cop')}
    assert mid['reconciliations'] == 1 and float(mid['first_price'] or 0) == 45000, {'mid': mid, 'failure': failure}
    # Frappe's request handler rolls back on exception; reproduce that boundary here.
    frappe.db.rollback(save_point='qa_local_second_row')
    doc = frappe.db.get_value(DOCTYPE, name, ['status', 'reconciliation'], as_dict=True)
    assert doc.status == 'Revisado' and not doc.reconciliation, doc
    for code in (a, b):
        assert not _reconciliations(code) and _actual(code) == 0
        values = frappe.db.get_value('Item', code, ['custom_local_price_cop', 'custom_local_inventory_import',
            'custom_local_inventory_warehouse', 'custom_local_delivery_baseline_set'], as_dict=True)
        assert not values.custom_local_price_cop and not values.custom_local_inventory_import
        assert not values.custom_local_inventory_warehouse and not values.custom_local_delivery_baseline_set
    # After fixing the data, the same reviewed document applies once, fully.
    frappe.db.set_value('Item', b, 'custom_book_condition', 'new', update_modified=False)
    result = apply_import(name)
    assert result['status'] == 'Importado'
    assert _reconciliations(a) == _reconciliations(b) == [result['reconciliation']]
    assert _actual(a) == 3 and _actual(b) == 2
    assert float(frappe.db.get_value('Item', b, 'custom_local_price_cop')) == 38000.5
    return {'failure': failure[:160], 'reconciliation': result['reconciliation']}


def _set_fx(rate):
    today = frappe.utils.nowdate()
    doc = frappe.get_doc('Book Daily FX', today) if frappe.db.exists('Book Daily FX', today) else frappe.new_doc('Book Daily FX')
    doc.update({'run_date': today, 'trm': 4000, 'usd_per_eur': rate / 4000, 'eur_cop': rate,
        'valid_from': today, 'valid_to': today, 'ecb_date': today})
    doc.save(ignore_permissions=True)


def check_cop_independent_from_eur(files):
    sys.path.insert(0, '/opt/libreria')
    from commerce_bridge import price_for, local_snapshot, snapshot
    (isbn,) = _isbns(1)
    code = _item(isbn, custom_daily_import_price=1, custom_pvp_eur=20, custom_import_eur=0, custom_import_cop=5000)
    name = _import([(isbn, 2, '61000.25')], files)
    analyze(name)
    apply_import(name)
    locations = [{'id': 'sloc_quality_local', 'metadata': {'supply_type': 'local', 'erpnext_warehouse': WAREHOUSE}}]
    observed = []
    for rate, celesa_expected in [(4500, 95000), (5200, 109000)]:
        _set_fx(rate)
        item = frappe.get_doc('Item', code)
        celesa_price, approval = price_for(item)
        local = local_snapshot(item, locations)
        celesa = snapshot(item, 'sloc_quality_celesa')
        observed.append({'rate': rate, 'celesa': celesa_price, 'local': local['approved_price_cop']})
        assert approval and approval.startswith('daily:') and celesa_price == celesa_expected, observed
        assert local['approved_price_cop'] == 61000.25 and local['stocked_quantity'] == 2, local
        assert local['acknowledged_fulfilled_quantity'] == 0 and local['approval'] == name
        # Celesa variant keeps its own price and never inherits local units.
        assert celesa['approved_price'] == celesa_expected and celesa['stocked_quantity'] == 0 and celesa['mode'] == 'on_demand', celesa
    assert float(frappe.db.get_value('Item', code, 'custom_local_price_cop')) == 61000.25
    return observed


def check_friday_with_configured_holiday():
    sys.path.insert(0, '/opt/libreria')
    from local_order_policy import business_date
    name = 'QUALITY-Friday-' + str(int(time.time() * 1000))
    calendar = frappe.get_doc({'doctype': 'Holiday List', 'holiday_list_name': name,
        'from_date': '2026-10-01', 'to_date': '2026-12-31',
        'holidays': [{'holiday_date': '2026-11-02', 'description': 'QA Monday holiday'}]}).insert()
    frappe.db.set_value('Company', COMPANY, 'default_holiday_list', calendar.name)
    configured = frappe.db.get_value('Company', COMPANY, 'default_holiday_list')
    holidays = frappe.get_all('Holiday', filters={'parent': configured}, pluck='holiday_date')
    actual = {days: business_date('2026-10-30', days, holidays) for days in [1, 5, 15]}
    assert actual == {1: '2026-11-03', 5: '2026-11-09', 15: '2026-11-23'}, actual
    return actual


def run():
    _guard()
    frappe.set_user('Administrator')
    files, results = [], {}
    try:
        results['rollback_second_row_price_step'] = check_second_row_price_failure(files)
        results['cop_independent_from_eur'] = check_cop_independent_from_eur(files)
        results['friday_with_configured_holiday'] = check_friday_with_configured_holiday()
        print(json.dumps({'ok': True, 'checks': sorted(results), 'details': results}, default=str))
    finally:
        frappe.db.rollback()
        frappe.set_user('Administrator')
        for url in files:
            # Physical files survive DB rollback; remove only orphans created here.
            if url and not frappe.db.exists('File', {'file_url': url}):
                path = frappe.get_site_path(*url.lstrip('/').split('/'))
                if os.path.isfile(path):
                    os.remove(path)

"""Read-only verification of demo stock, reservations and linked orders."""
import json
import os
import frappe

os.chdir('/home/frappe/frappe-bench/sites')
frappe.init(site='frontend')
frappe.connect()
frappe.set_user('Administrator')
try:
    assert frappe.is_setup_complete(), 'El asistente de instalacion debe estar completado'
    assert frappe.db.get_default('desktop:home_page') != 'setup-wizard', 'El inicio no debe apuntar al asistente completado'
    assert frappe.db.count('Item', [['name', 'like', 'DEMO-%'], ['name', 'not like', 'DEMO-IMP-%']]) == 9
    assert frappe.db.count('Sales Order', {'custom_caso_demo': ['like', '%'], 'docstatus': 1}) == 3
    assert frappe.db.count('Purchase Order', {'supplier': 'Distribuidora Horizonte Demo', 'docstatus': 1}) == 2
    expected = {
        'DEMO-PED-001': (0, 0, 1), 'DEMO-PED-002': (0, 0, 0), 'DEMO-PED-003': (0, 0, 0),
        'DEMO-INV-001': (8, 2, 0), 'DEMO-INV-002': (5, 0, 0), 'DEMO-INV-003': (3, 0, 0),
        'DEMO-MIX-001': (2, 2, 3), 'DEMO-MIX-002': (4, 0, 0), 'DEMO-MIX-003': (1, 0, 0),
    }
    for item, values in expected.items():
        row = frappe.db.get_value('Bin', {'item_code': item, 'warehouse': 'Estanteria Demo - LAD'},
                                   ['actual_qty', 'reserved_stock', 'ordered_qty']) or (0, 0, 0)
        assert tuple(float(x or 0) for x in row) == values, (item, row, values)
    for label, qty in [('01 - Solo por encargo', 1), ('03 - Mixto: 2 en almacen y 3 por comprar', 3)]:
        so = frappe.db.get_value('Sales Order', {'custom_caso_demo': label}, 'name')
        linked = frappe.get_all('Purchase Order Item', filters={'sales_order': so, 'docstatus': 1},
                              fields=['qty', 'sales_order_item', 'parent'])
        assert sum(x.qty for x in linked) == qty
        assert all(x.sales_order_item for x in linked)
    from frappe.desk.query_report import run
    report = run('Catalogo Libreria Demo', ignore_prepared_report=True)
    assert len(report['result']) >= 9, report
    print(json.dumps({'ok': True, 'books': 9, 'sales_orders': 3, 'purchase_orders': 2,
                      'stock_reservations': frappe.db.count('Stock Reservation Entry', {'docstatus': 1}),
                      'catalog_rows': len(report['result']), 'quantities': expected}, indent=2))
finally:
    frappe.destroy()

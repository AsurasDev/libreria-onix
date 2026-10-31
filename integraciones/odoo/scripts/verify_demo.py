"""Verify the initial comparison fixture without changing any records."""
import json

products = env['product.product'].search([('book_demo', '=', True), ('default_code', 'not like', 'DEMO-IMP-')])
assert len(products) == 9, len(products)
expected = {
    'DEMO-PED-001': (0, 0, 1), 'DEMO-PED-002': (0, 0, 0), 'DEMO-PED-003': (0, 0, 0),
    'DEMO-INV-001': (8, 2, 0), 'DEMO-INV-002': (5, 0, 0), 'DEMO-INV-003': (3, 0, 0),
    'DEMO-MIX-001': (2, 2, 3), 'DEMO-MIX-002': (4, 0, 0), 'DEMO-MIX-003': (1, 0, 0),
}
for product in products:
    actual = (product.qty_available, product.book_reserved_qty, product.incoming_qty)
    assert actual == expected[product.default_code], (product.default_code, actual)
sales = env['sale.order'].search([('book_demo_case', '!=', False)])
purchases = env['purchase.order'].search([('book_demo_sale_id', '!=', False)])
assert len(sales) == 3 and all(s.state == 'sale' for s in sales)
assert len(purchases) == 2 and all(p.state == 'purchase' for p in purchases)
for key, qty in [('demand', 1), ('hybrid', 3)]:
    sale = env.ref(f'bookstore_demo.sale_{key}')
    purchase = env.ref(f'bookstore_demo.purchase_{key}')
    assert purchase.book_demo_sale_id == sale
    assert sum(purchase.order_line.mapped('product_qty')) == qty
    assert sale in purchase.order_line.move_dest_ids.sale_line_id.order_id
    assert all(p.state not in ('done', 'cancel') for p in purchase.picking_ids)
assert not env.ref('bookstore_demo.sale_stock').order_line.move_ids.created_purchase_line_ids
assert env.company.currency_id.name == 'COP'
assert env.ref('base.user_admin').lang == 'es_CO'
assert not sales.invoice_ids
print(json.dumps({'ok': True, 'books': len(products), 'sales_orders': len(sales),
    'purchase_orders': len(purchases), 'quantities': expected, 'currency': 'COP',
    'language': 'es_CO', 'catalog_action': env.ref('bookstore_demo.action_catalog').id}, indent=2))
env.cr.rollback()

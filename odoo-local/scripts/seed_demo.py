"""Run inside odoo shell. Only writes demo records via the ORM."""
import json
from datetime import datetime, timedelta
from odoo import Command

BOOKS = [
    ('DEMO-PED-001', 'Pedro Páramo', 'Juan Rulfo', 'on_demand', 0, 49000, 32000, 7),
    ('DEMO-PED-002', 'Los detectives salvajes', 'Roberto Bolaño', 'on_demand', 0, 89000, 60000, 12),
    ('DEMO-PED-003', 'La invención de Morel', 'Adolfo Bioy Casares', 'on_demand', 0, 54000, 35000, 10),
    ('DEMO-INV-001', 'El principito', 'Antoine de Saint-Exupéry', 'stock', 8, 35000, 22000, 0),
    ('DEMO-INV-002', 'Cien años de soledad', 'Gabriel García Márquez', 'stock', 5, 69000, 45000, 0),
    ('DEMO-INV-003', 'La vorágine', 'José Eustasio Rivera', 'stock', 3, 42000, 27000, 0),
    ('DEMO-MIX-001', 'Rayuela', 'Julio Cortázar', 'hybrid', 2, 75000, 50000, 8),
    ('DEMO-MIX-002', 'Ficciones', 'Jorge Luis Borges', 'hybrid', 4, 59000, 38000, 6),
    ('DEMO-MIX-003', 'La casa de los espíritus', 'Isabel Allende', 'hybrid', 1, 65000, 42000, 9),
]


def existing(key):
    return env.ref('bookstore_demo.' + key, raise_if_not_found=False)


def tag(key, record):
    if not existing(key):
        env['ir.model.data'].create({'module': 'bookstore_demo', 'name': key,
                                    'model': record._name, 'res_id': record.id, 'noupdate': True})
    return record


def ensure(model, key, values):
    return existing(key) or tag(key, env[model].create(values))


company = env.company
cop = env.ref('base.COP')
warehouse = env['stock.warehouse'].search([('company_id', '=', company.id)], limit=1)
warehouse.name = 'Libreria Demo'
location = warehouse.lot_stock_id
mto = env.ref('stock.route_warehouse0_mto')
mto.active = True
buy = env.ref('purchase_stock.route_warehouse0_buy')
supplier = ensure('res.partner', 'supplier', {
    'name': 'Distribuidora Horizonte Demo', 'is_company': True, 'supplier_rank': 1,
    'country_id': env.ref('base.co').id, 'email': False,
})
pricelist = ensure('product.pricelist', 'pricelist', {'name': 'Libreria Demo COP', 'currency_id': cop.id})
customers = []
for index, name in enumerate(['Ana Encargos Demo', 'Bruno Inventario Demo', 'Carla Mixto Demo']):
    customers.append(ensure('res.partner', f'customer_{index}', {
        'name': name, 'customer_rank': 1, 'country_id': env.ref('base.co').id,
        'property_product_pricelist': pricelist.id, 'email': False,
    }))
products = {}
for code, title, author, policy, qty, price, cost, days in BOOKS:
    category = ensure('product.category', f'category_{policy}', {
        'name': {'stock': 'Solo inventario', 'on_demand': 'Solo por encargo', 'hybrid': 'Inventario y encargo'}[policy]})
    routes = (mto | buy) if policy == 'on_demand' else (buy if policy == 'hybrid' else env['stock.route'])
    product = ensure('product.product', code.lower().replace('-', '_'), {
        'name': title, 'default_code': code, 'type': 'consu', 'is_storable': True,
        'sale_ok': True, 'purchase_ok': True, 'list_price': price, 'standard_price': cost,
        'categ_id': category.id, 'book_demo': True, 'book_author': author,
        'book_policy': policy, 'book_edition': 'Edición ficticia DEMO; sin ISBN comercial',
        'book_lead_days': days, 'route_ids': [Command.set(routes.ids)],
        'taxes_id': [Command.clear()], 'supplier_taxes_id': [Command.clear()],
        'description_sale': f'{title} — {author}. Edición y precio ficticios para comparación con ERPNext.',
    })
    ensure('product.supplierinfo', f'vendor_{product.default_code.lower().replace("-", "_")}', {
        'partner_id': supplier.id, 'product_tmpl_id': product.product_tmpl_id.id,
        'product_id': product.id, 'price': cost, 'currency_id': cop.id, 'delay': days, 'min_qty': 1,
    })
    products[code] = product

# Inventory adjustment only on first seed; never reset subsequent user transactions.
marker = env['ir.config_parameter'].sudo()
if not marker.get_param('bookstore_demo.opening_stock_loaded'):
    for book in BOOKS:
        if not book[4]:
            continue
        product = products[book[0]]
        quant = env['stock.quant'].with_context(inventory_mode=True).create({
            'product_id': product.id, 'location_id': location.id, 'inventory_quantity': book[4]})
        quant.action_apply_inventory()
    marker.set_param('bookstore_demo.opening_stock_loaded', '1')

cases = [
    ('demand', '01 - Solo por encargo', customers[0], BOOKS[0], 1, 1),
    ('stock', '02 - Desde inventario', customers[1], BOOKS[3], 2, 0),
    ('hybrid', '03 - Mixto: 2 en almacén y 3 por comprar', customers[2], BOOKS[6], 5, 3),
]
summary = []
for key, label, customer, book, quantity, to_buy in cases:
    product = products[book[0]]
    so = ensure('sale.order', f'sale_{key}', {
        'partner_id': customer.id, 'pricelist_id': pricelist.id, 'warehouse_id': warehouse.id,
        'client_order_ref': 'DEMO-' + key.upper(), 'book_demo_case': label,
        'commitment_date': datetime.now() + timedelta(days=max(book[7], 1)),
        'note': '<p>DEMOSTRACIÓN LOCAL. Sin comunicaciones ni pagos reales.</p>',
        'order_line': [Command.create({'product_id': product.id, 'product_uom_qty': quantity,
            'product_uom_id': product.uom_id.id, 'price_unit': book[5], 'tax_ids': [Command.clear()]})],
    })
    if so.state in ('draft', 'sent'):
        so.action_confirm()
    po = existing(f'purchase_{key}')
    if key == 'demand' and not po:
        lines = env['purchase.order.line'].search([('move_dest_ids.sale_line_id.order_id', '=', so.id)])
        assert len(lines.order_id) == 1, 'MTO debe generar una compra vinculada al pedido'
        po = tag(f'purchase_{key}', lines.order_id)
    if key == 'hybrid' and not po:
        moves = so.order_line.move_ids.filtered(lambda m: m.state not in ('done', 'cancel'))
        po = ensure('purchase.order', f'purchase_{key}', {
            'partner_id': supplier.id, 'currency_id': cop.id, 'origin': so.name,
            'picking_type_id': warehouse.in_type_id.id, 'book_demo_sale_id': so.id,
            'order_line': [Command.create({
                'product_id': product.id, 'name': product.display_name, 'product_qty': to_buy,
                'product_uom_id': product.uom_id.id, 'price_unit': book[6],
                'date_planned': datetime.now() + timedelta(days=book[7]),
                'tax_ids': [Command.clear()], 'move_dest_ids': [Command.set(moves.ids)],
            })],
        })
    if po:
        po.book_demo_sale_id = so
        if po.state in ('draft', 'sent', 'to approve'):
            po.button_confirm()
    for picking in so.picking_ids.filtered(lambda p: p.state not in ('done', 'cancel')):
        picking.action_assign()
    summary.append({'caso': label, 'pedido': so.name, 'pedido_id': so.id,
                    'compra': po.name if po else None, 'compra_id': po.id if po else None})

admin = env.ref('base.user_admin')
lang = env['res.lang'].search([('code', '=', 'es_CO')], limit=1)
admin.write({'lang': lang.code if lang else 'es_ES', 'tz': 'America/Bogota',
             'action_id': env.ref('bookstore_demo.action_catalog').id})
env.cr.commit()
print(json.dumps({'cases': summary, 'catalog_action': env.ref('bookstore_demo.action_catalog').id,
                  'company': company.name}, ensure_ascii=False, indent=2))

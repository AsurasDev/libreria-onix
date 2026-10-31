import json
from datetime import datetime
from zoneinfo import ZoneInfo

po=env.ref('bookstore_demo.import_po_eur')
local=env.ref('bookstore_demo.import_po_local')
lc=env.ref('bookstore_demo.import_landed_cost')
assert po.currency_id.name=='EUR' and po.amount_total==200
assert local.currency_id.name=='COP' and local.amount_total==325000
assert po.state==local.state=='purchase'
assert all(p.state=='done' for p in (po|local).picking_ids)
assert lc.state=='done' and lc.amount_total==135000
assert sum(lc.valuation_adjustment_lines.mapped('additional_landed_cost'))==135000
for product in lc.valuation_adjustment_lines.product_id:
    lines=lc.valuation_adjustment_lines.filtered(lambda l:l.product_id==product)
    qty=lines[0].quantity
    assert abs(sum(lines.mapped('additional_landed_cost'))/qty-9000)<0.01
rows=[]
for key,qty,value in [('demo_imp_001',15,955000),('demo_imp_002',5,405000)]:
    p=env.ref('bookstore_demo.'+key)
    moves=env['stock.move'].search([('product_id','=',p.id),('state','=','done')])
    assert p.qty_available==qty
    assert abs(sum(moves.mapped('value'))-value)<0.01
    assert abs(p.standard_price-value/qty)<0.01
    assert set(p.seller_ids.currency_id.mapped('name'))=={'EUR','COP'}
    rows.append({'sku':p.default_code,'physical':qty,'average_cost':p.standard_price,'stock_value':sum(moves.mapped('value'))})
assert len(env['purchase.order'].search([('book_import_case','!=',False)]))==2
assert not (po|local).invoice_ids
print(json.dumps({'ok':True,'import_total_eur':200,'rate':4500,'additional_costs_cop':135000,
    'import_landed_cop':1035000,'local_purchase_cop':325000,'total_stock_value_cop':1360000,
    'products':rows,'foreign_po':po.name,'local_po':local.name,'landed_cost':lc.name,
    'suppliers_action':env.ref('bookstore_demo.action_suppliers').id,'landed_action':env.ref('bookstore_demo.action_landed').id},indent=2))
env.cr.rollback()

"""EUR/COP suppliers, real demo receipts and native landed costs, via Odoo ORM."""
import json
from datetime import datetime
from zoneinfo import ZoneInfo
from odoo import Command

today = datetime.now(ZoneInfo('America/Bogota')).date()
BOOKS = [
    ('DEMO-IMP-001','El Aleph','Jorge Luis Borges',12,65000,95000,10),
    ('DEMO-IMP-002','Ensayo sobre la ceguera','José Saramago',16,85000,115000,5),
]
COSTS = [('freight','Transporte internacional DEMO',90000),('insurance','Seguro de transporte DEMO',18000),('handling','Gestión aduanera DEMO (servicio, no impuesto)',27000)]

def existing(key):return env.ref('bookstore_demo.'+key,raise_if_not_found=False)
def tag(key,record):
    if not existing(key):env['ir.model.data'].create({'module':'bookstore_demo','name':key,'model':record._name,'res_id':record.id,'noupdate':True})
    return record
def ensure(model,key,values):return existing(key) or tag(key,env[model].create(values))

company=env.company
eur=env.ref('base.EUR');eur.active=True
cop=env.ref('base.COP')
rate=env['res.currency.rate'].search([('currency_id','=',eur.id),('company_id','=',company.id),('name','=',today)],limit=1)
if not rate:
    rate=env['res.currency.rate'].create({'currency_id':eur.id,'company_id':company.id,'name':today,'inverse_company_rate':4500})
assert abs(eur._convert(1,cop,company,today)-4500)<0.001, 'No sobrescribir una tasa existente diferente'
warehouse=env['stock.warehouse'].search([('company_id','=',company.id)],limit=1)
journal=ensure('account.journal','import_cost_journal',{'name':'Costos importación DEMO','code':'IMPD','type':'general','company_id':company.id})
category=ensure('product.category','import_category',{'name':'Libros importación DEMO / promedio',
    'property_cost_method':'average','property_valuation':'periodic','property_stock_journal':journal.id})
foreign=ensure('res.partner','import_supplier_eur',{'name':'Distribuidora Ibérica Demo EUR','is_company':True,
    'supplier_rank':1,'country_id':env.ref('base.es').id,'property_purchase_currency_id':eur.id,'email':False})
local=ensure('res.partner','import_supplier_cop',{'name':'Distribuidora Colombia Demo COP','is_company':True,
    'supplier_rank':1,'country_id':env.ref('base.co').id,'property_purchase_currency_id':cop.id,'email':False})
products={}
for code,title,author,price_eur,price_cop,retail,qty in BOOKS:
    product=ensure('product.product',code.lower().replace('-','_'),{
        'name':title,'default_code':code,'type':'consu','is_storable':True,'sale_ok':True,'purchase_ok':True,
        'categ_id':category.id,'list_price':retail,'book_demo':True,'book_author':author,
        'book_policy':'hybrid','book_edition':'Edición ficticia DEMO importación; mismo producto para ambos proveedores',
        'book_lead_days':15,'route_ids':[Command.set(env.ref('purchase_stock.route_warehouse0_buy').ids)],
        'taxes_id':[Command.clear()],'supplier_taxes_id':[Command.clear()]})
    products[code]=product
    for key,partner,currency,price,delay in [('eur',foreign,eur,price_eur,15),('cop',local,cop,price_cop,2)]:
        ensure('product.supplierinfo',f'import_vendor_{code.lower().replace("-","_")}_{key}',{
            'partner_id':partner.id,'product_tmpl_id':product.product_tmpl_id.id,'product_id':product.id,
            'currency_id':currency.id,'price':price,'min_qty':1,'delay':delay})

def purchase(key,partner,currency,lines):
    po=ensure('purchase.order','import_po_'+key,{
        'partner_id':partner.id,'currency_id':currency.id,'origin':'DEMO-IMP-'+key.upper(),
        'book_import_case':'DEMO-IMP-'+key.upper(),'picking_type_id':warehouse.in_type_id.id,
        'order_line':[Command.create({'product_id':products[code].id,'name':products[code].display_name,
            'product_qty':qty,'product_uom_id':products[code].uom_id.id,'price_unit':price,
            'date_planned':datetime.now(),'tax_ids':[Command.clear()]}) for code,qty,price in lines]})
    if po.state in ('draft','sent','to approve'):po.button_confirm()
    for picking in po.picking_ids.filtered(lambda p:p.state not in ('done','cancel')):
        picking.action_assign()
        for move in picking.move_ids:
            move.quantity=move.product_uom_qty
            move.picked=True
        picking.with_context(skip_backorder=True).button_validate()
    assert all(p.state=='done' for p in po.picking_ids)
    return po

imported=purchase('eur',foreign,eur,[(b[0],b[6],b[3]) for b in BOOKS])
lc=existing('import_landed_cost')
if not lc:
    cost_lines=[]
    for key,name,amount in COSTS:
        service=ensure('product.product','import_cost_'+key,{'name':name,'type':'service','sale_ok':False,
            'purchase_ok':True,'landed_cost_ok':True,'split_method_landed_cost':'by_quantity',
            'taxes_id':[Command.clear()],'supplier_taxes_id':[Command.clear()]})
        cost_lines.append(Command.create({'product_id':service.id,'name':name,'price_unit':amount,'split_method':'by_quantity'}))
    lc=ensure('stock.landed.cost','import_landed_cost',{'picking_ids':[Command.set(imported.picking_ids.ids)],
        'account_journal_id':journal.id,'description':'DEMO-IMP: transporte 90000 + seguro 18000 + gestión aduanera 27000 COP; tasa ficticia EUR/COP 4500; reparto por ejemplar.',
        'cost_lines':cost_lines})
if lc.state=='draft':lc.compute_landed_cost();lc.button_validate()
localpo=purchase('local',local,cop,[(BOOKS[0][0],5,65000)])
env.cr.commit()
print(json.dumps({'foreign_po':imported.name,'foreign_po_id':imported.id,'foreign_receipts':imported.picking_ids.mapped('name'),
    'local_po':localpo.name,'local_po_id':localpo.id,'local_receipts':localpo.picking_ids.mapped('name'),
    'landed_cost':lc.name,'landed_cost_id':lc.id,'landed_state':lc.state,'rate':4500,
    'products':[{'sku':p.default_code,'physical':p.qty_available,'average_cost':p.standard_price,
                 'moves':[(m.id,m.value) for m in env['stock.move'].search([('product_id','=',p.id),('state','=','done')])]} for p in products.values()]},ensure_ascii=False,indent=2))

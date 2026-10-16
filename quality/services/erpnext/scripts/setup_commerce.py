"""Incremental local schema and examples. Never approves prices automatically."""
import os, json
import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from commerce_policy import suggested_price

os.chdir('/home/frappe/frappe-bench/sites')
frappe.init(site='frontend'); frappe.connect(); frappe.set_user('Administrator')
try:
    create_custom_fields({
        'Item': [
            {'fieldname':'custom_commerce_section','fieldtype':'Section Break','label':'Integración ecommerce','insert_after':'item_name'},
            {'fieldname':'custom_commerce_enabled','fieldtype':'Check','label':'Sincronizar con ecommerce','insert_after':'custom_commerce_section'},
            {'fieldname':'custom_commerce_isbn','fieldtype':'Data','label':'ISBN-13 ecommerce','unique':1,'insert_after':'custom_commerce_enabled'},
            {'fieldname':'custom_commerce_mode','fieldtype':'Select','label':'Disponibilidad ecommerce','options':'stock\non_demand\nhybrid','default':'stock','insert_after':'custom_commerce_isbn'},
            {'fieldname':'custom_commerce_supplier','fieldtype':'Link','options':'Supplier','label':'Proveedor para encargos','insert_after':'custom_commerce_mode'},
            {'fieldname':'custom_commerce_lead_days','fieldtype':'Int','label':'Plazo estimado (días)','insert_after':'custom_commerce_supplier'},
            {'fieldname':'custom_commerce_safety','fieldtype':'Int','label':'Unidades de seguridad','default':0,'insert_after':'custom_commerce_lead_days'},
        ],
        'Sales Order': [{'fieldname':'custom_medusa_order_id','fieldtype':'Data','label':'Pedido Medusa','unique':1,'read_only':1,'insert_after':'customer'}],
        'Sales Order Item': [{'fieldname':'custom_medusa_line_id','fieldtype':'Data','label':'Línea Medusa','read_only':1,'insert_after':'item_code'}],
        'Delivery Note': [{'fieldname':'custom_medusa_fulfillment_id','fieldtype':'Data','label':'Despacho Medusa','unique':1,'read_only':1,'insert_after':'customer'}],
    }, update=True)
    if not frappe.db.exists('DocType', 'Book Commerce Price'):
        fields = [
            {'fieldname':'item_code','fieldtype':'Link','options':'Item','label':'Libro','reqd':1},
            {'fieldname':'supplier','fieldtype':'Link','options':'Supplier','label':'Proveedor (vacío para costo de inventario)'},
            {'fieldname':'currency','fieldtype':'Link','options':'Currency','label':'Moneda del costo','default':'COP','reqd':1},
            {'fieldname':'unit_cost','fieldtype':'Float','precision':'6','label':'PVP en moneda origen','reqd':1},
            {'fieldname':'exchange_rate','fieldtype':'Float','precision':'6','label':'COP por unidad de moneda','default':1,'reqd':1},
            {'fieldname':'import_unit_cost','fieldtype':'Currency','options':'COP','label':'Importación estimada por ejemplar (COP)','default':0},
            {'fieldname':'margin_percent','fieldtype':'Percent','label':'Margen adicional (retirado)','default':0,'hidden':1},
            {'fieldname':'rounding','fieldtype':'Int','label':'Redondear hacia arriba a (COP)','default':1,'reqd':1},
            {'fieldname':'landed_unit_cost','fieldtype':'Currency','options':'COP','label':'Costo total estimado (COP)','read_only':1},
            {'fieldname':'suggested_price','fieldtype':'Currency','options':'COP','label':'Precio sugerido (COP)','read_only':1},
            {'fieldname':'valid_until','fieldtype':'Date','label':'Válido hasta','reqd':1},
            {'fieldname':'notes','fieldtype':'Small Text','label':'Notas y supuestos'},
            {'fieldname':'amended_from','fieldtype':'Link','options':'Book Commerce Price','label':'Enmienda de','read_only':1},
        ]
        frappe.get_doc({'doctype':'DocType','name':'Book Commerce Price','module':'Stock','custom':1,
            'autoname':'format:PRECIO-{#####}','is_submittable':1,'track_changes':1,'fields':fields,
            'permissions':[{'role':'Stock Manager','read':1,'write':1,'create':1,'submit':1,'cancel':1,'amend':1,'report':1,'export':1}]}).insert()
    pricing_type=frappe.get_doc('DocType','Book Commerce Price')
    if pricing_type.autoname != 'format:PRECIO-{#####}':
        pricing_type.autoname='format:PRECIO-{#####}'
        pricing_type.save()
    for field in pricing_type.fields:
        if field.fieldname=='unit_cost': field.label='PVP en moneda origen'
        if field.fieldname=='margin_percent': field.hidden=1; field.default='0'
        if field.fieldname=='rounding': field.default='1'
    pricing_type.save()
    script = """frappe.ui.form.on('Book Commerce Price', {
      validate(frm) {
        const d=frm.doc, cost=Number(d.unit_cost), fx=Number(d.exchange_rate), imp=Number(d.import_unit_cost || 0), m=Number(d.margin_percent || 0), r=Number(d.rounding);
        if (!(cost>0 && fx>0 && imp>=0 && m>=0 && m<100 && r>0)) frappe.throw('Revisa costo, tasa, importación, margen y redondeo.');
        if(d.currency==='COP' && fx!==1) frappe.throw('Para COP la tasa debe ser 1.');
        d.landed_unit_cost=cost*fx+imp;
        d.suggested_price=Math.ceil(d.landed_unit_cost/r)*r;
      },
      refresh(frm) { frm.set_intro('Borrador = propuesta. Enviar/Submit = aprobar el precio para ecommerce. Regla: PVP convertido a COP + importación, sin margen adicional.'); }
    });"""
    name='Book Commerce Price calculations'
    doc=frappe.get_doc('Client Script',name) if frappe.db.exists('Client Script',name) else frappe.new_doc('Client Script')
    doc.update({'name':name,'dt':'Book Commerce Price','enabled':1,'script':script}); doc.save()
    if not frappe.db.exists('Price List','Ecommerce COP'):
        frappe.get_doc({'doctype':'Price List','price_list_name':'Ecommerce COP','currency':'COP','selling':1,'enabled':1}).insert()
    if not frappe.db.exists('Customer','Cliente ecommerce Demo'):
        frappe.get_doc({'doctype':'Customer','customer_name':'Cliente ecommerce Demo','customer_type':'Individual','customer_group':'Individual','territory':'All Territories'}).insert()
    # Synthetic ISBNs, assigned explicitly to demo editions, not bibliographic assertions.
    examples=[('DEMO-INV-001','9790000000018','stock',None,2,'COP',30000,1,0),
              ('DEMO-PED-001','9790000000025','on_demand','Distribuidora Iberica Demo EUR',20,'EUR',12,4500,9000),
              ('DEMO-MIX-002','9790000000032','hybrid','Distribuidora Colombia Demo COP',3,'COP',40000,1,0)]
    for code,isbn,mode,supplier,days,cur,cost,fx,imp in (examples if os.environ.get('COMMERCE_SEED_LOCAL','1')=='1' else []):
        item=frappe.get_doc('Item',code)
        item.update({'custom_commerce_enabled':1,'custom_commerce_isbn':isbn,'custom_commerce_mode':mode,'custom_commerce_supplier':supplier,'custom_commerce_lead_days':days}); item.save()
        if not frappe.db.exists('Book Commerce Price',{'item_code':code}):
            landed,price=suggested_price(cost,fx,imp)
            frappe.get_doc({'doctype':'Book Commerce Price','item_code':code,'supplier':supplier,'currency':cur,
                'unit_cost':cost,'exchange_rate':fx,'import_unit_cost':imp,'margin_percent':0,'rounding':1,
                'landed_unit_cost':landed,'suggested_price':price,'valid_until':frappe.utils.add_days(frappe.utils.nowdate(),30),
                'notes':'DEMO: ISBN sintético y costos ficticios. Revisar y enviar para aprobar.'}).insert()
    for name in frappe.get_all('Book Commerce Price',filters={'docstatus':0},pluck='name'):
        proposal=frappe.get_doc('Book Commerce Price',name)
        if (proposal.notes or '').startswith('DEMO:'):
            proposal.margin_percent=0; proposal.rounding=1
            proposal.landed_unit_cost,proposal.suggested_price=suggested_price(proposal.unit_cost,proposal.exchange_rate,proposal.import_unit_cost)
            proposal.save()
    frappe.db.commit(); frappe.clear_cache()
    print(json.dumps({'ok':True,'prices':'draft','examples':3}))
finally: frappe.destroy()

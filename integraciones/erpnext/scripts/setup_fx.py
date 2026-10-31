import os,json,frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
try:
    create_custom_fields({'Item':[
      {'fieldname':'custom_daily_import_price','fieldtype':'Check','label':'Actualizar PVP importado diariamente','insert_after':'custom_commerce_safety'},
      {'fieldname':'custom_pvp_eur','fieldtype':'Float','precision':'6','label':'PVP proveedor español (EUR)','insert_after':'custom_daily_import_price'},
      {'fieldname':'custom_import_eur','fieldtype':'Float','precision':'6','label':'Importación por ejemplar (EUR)','default':0,'insert_after':'custom_pvp_eur'},
      {'fieldname':'custom_import_cop','fieldtype':'Currency','options':'COP','label':'Importación por ejemplar (COP)','default':0,'insert_after':'custom_import_eur'},
    ]},update=True)
    if not frappe.db.exists('DocType','Book Daily FX'):
        fields=[{'fieldname':'run_date','fieldtype':'Data','label':'Fecha de cálculo','reqd':1}]
        for name,label in [('trm','TRM COP por USD'),('usd_per_eur','USD por EUR'),('eur_cop','COP por EUR')]:
            fields.append({'fieldname':name,'fieldtype':'Float','precision':'9','label':label,'reqd':1})
        for name,label in [('valid_from','TRM válida desde'),('valid_to','TRM válida hasta'),('ecb_date','Fecha de referencia BCE')]:
            fields.append({'fieldname':name,'fieldtype':'Date','label':label,'reqd':1})
        for name,label in [('sfc_id','Identificador SFC'),('sfc_url','Fuente SFC'),('ecb_url','Fuente BCE')]:
            fields.append({'fieldname':name,'fieldtype':'Data','label':label})
        fields.append({'fieldname':'prices_updated','fieldtype':'Int','label':'Precios actualizados'})
        frappe.get_doc({'doctype':'DocType','name':'Book Daily FX','module':'Stock','custom':1,'autoname':'field:run_date',
            'track_changes':1,'fields':fields,'permissions':[{'role':'Stock Manager','read':1,'report':1,'export':1}]}).insert()
    if os.environ.get('COMMERCE_SEED_LOCAL','1')=='1':
        item=frappe.get_doc('Item','DEMO-PED-001')
        item.update({'custom_daily_import_price':1,'custom_pvp_eur':12,'custom_import_cop':9000,'custom_import_eur':0});item.save()
    frappe.db.commit();frappe.clear_cache();print(json.dumps({'ok':True,'policy':'PVP + importación','daily_example':'DEMO-PED-001'}))
finally: frappe.destroy()

import os,json,frappe
os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
try:
 for dt,fields in {'Item':['custom_commerce_isbn','custom_commerce_enabled','custom_daily_import_price','custom_pvp_eur'],
                   'Book Daily FX':['run_date','trm','usd_per_eur','eur_cop'],
                   'Sales Order':['custom_medusa_order_id'],'Delivery Note':['custom_medusa_fulfillment_id']}.items():
  meta=frappe.get_meta(dt)
  for field in fields: assert meta.has_field(field),(dt,field)
 assert frappe.get_meta('Item').get_field('custom_commerce_isbn').unique
 print(json.dumps({'ok':True,'schema':'commerce API fields installed'}))
finally:frappe.destroy()

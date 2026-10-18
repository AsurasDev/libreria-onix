import os,json,frappe
from frappe.utils import nowdate
os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
try:
    company=os.environ['ERP_COMPANY']
    if not frappe.db.exists('Company',company):
        from erpnext.setup.setup_wizard.setup_wizard import setup_complete
        year=nowdate()[:4]
        setup_complete(frappe._dict(company_name=company,company_abbr='PIL',currency='COP',country='Colombia',chart_of_accounts='Standard',domain='Retail',fy_start_date=year+'-01-01',fy_end_date=year+'-12-31'))
    system=frappe.get_single('System Settings');system.update({'language':'es','time_zone':'America/Bogota','country':'Colombia','currency':'COP','setup_complete':1,'enable_telemetry':0});system.save()
    from frappe.desk.page.setup_wizard.setup_wizard import enable_setup_wizard_complete,disable_future_access
    for app in ['frappe','erpnext']:enable_setup_wizard_complete(app)
    disable_future_access()
    stock=frappe.get_single('Stock Settings');stock.update({'allow_negative_stock':0,'enable_stock_reservation':1,'allow_partial_reservation':1,'auto_indent':0});stock.save()
    if not frappe.db.exists('Warehouse',os.environ['ERP_WAREHOUSE']):
        frappe.get_doc({'doctype':'Warehouse','warehouse_name':'Pruebas Contrato','company':company,'parent_warehouse':'All Warehouses - PIL'}).insert()
    if not frappe.db.exists('Item Group','Pruebas Contrato'):
        frappe.get_doc({'doctype':'Item Group','item_group_name':'Pruebas Contrato','parent_item_group':'All Item Groups'}).insert()
    for name,currency,country in [('Proveedor Ficticio Espana','EUR','Spain'),('Proveedor Ficticio Colombia','COP','Colombia')]:
        if not frappe.db.exists('Supplier',name):
            frappe.get_doc({'doctype':'Supplier','supplier_name':name,'supplier_type':'Company','supplier_group':'All Supplier Groups','default_currency':currency,'country':country}).insert()
    name='contratos-erp@libreria.invalid'
    if not frappe.db.exists('User',name):
        frappe.get_doc({'doctype':'User','email':name,'first_name':'Contrato Produccion','enabled':1,'send_welcome_email':0,'roles':[{'role':r} for r in ['Stock Manager','Sales Manager','Purchase Manager','Accounts Manager','Sales Master Manager','Item Manager']]}).insert()
    d=frappe.get_doc('User',name)
    if not d.api_key:
        d.api_key=os.environ['ERP_API_KEY'];d.api_secret=os.environ['ERP_API_SECRET'];d.save()
    frappe.db.commit();print(json.dumps({'initialized':True,'company':company}))
finally:frappe.destroy()

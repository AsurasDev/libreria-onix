"""Native ERP contract/integration: source observation -> rates -> Item Price."""
import os,json
from decimal import Decimal,ROUND_CEILING
import frappe
from daily_fx import daily_fx
from erpnext.setup.utils import get_exchange_rate
os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
try:
    day=frappe.utils.nowdate();doc=frappe.get_doc('Book Daily FX',day)
    expected=Decimal(str(doc.trm))*Decimal(str(doc.usd_per_eur))
    assert abs(Decimal(str(doc.eur_cop))-expected)<Decimal('0.000001')
    assert abs(Decimal(str(get_exchange_rate('EUR','COP',day,'for_buying')))-expected)<Decimal('0.000001')
    item=frappe.get_doc('Item','DEMO-PED-001')
    target=((Decimal(str(item.custom_pvp_eur))+Decimal(str(item.custom_import_eur or 0)))*expected+Decimal(str(item.custom_import_cop or 0))).to_integral_value(rounding=ROUND_CEILING)
    rows=frappe.get_all('Item Price',filters={'item_code':item.name,'price_list':'Ecommerce COP','valid_from':day},fields=['name','price_list_rate'])
    assert len(rows)==1;assert Decimal(str(rows[0].price_list_rate))==target
    before=frappe.db.count('Item Price')
    assert daily_fx()['already_applied'] is True
    assert frappe.db.count('Item Price')==before
    print(json.dumps({'ok':True,'run_date':day,'eur_cop':str(expected),'item':item.name,'price_cop':str(target),'repeated_daily_run':'no duplicate'}))
finally:frappe.destroy()

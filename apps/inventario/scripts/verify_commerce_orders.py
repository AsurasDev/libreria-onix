"""Native ERP integration with synthetic order input; not a Medusa E2E substitute."""
import os,json,time
import frappe
from commerce_orders import sync_order
os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
try:
 suffix=str(time.time_ns())[-9:];base='979'+suffix
 isbn=base+str((-sum(int(n)*(1 if i%2==0 else 3) for i,n in enumerate(base)))%10)
 code='E2E-NATIVE-'+isbn;warehouse='Estanteria Demo - LAD'
 frappe.get_doc({'doctype':'Item','item_code':code,'item_name':code,'item_group':'Solo inventario','stock_uom':'Nos',
   'is_stock_item':1,'custom_commerce_enabled':1,'custom_commerce_isbn':isbn,'custom_commerce_mode':'stock'}).insert()
 entry=frappe.get_doc({'doctype':'Stock Entry','stock_entry_type':'Material Receipt','company':'Libreria Aurora Demo',
   'remarks':'Fixture propio E2E nativo '+code,'items':[{'item_code':code,'qty':5,'t_warehouse':warehouse,'basic_rate':30000}]}).insert();entry.submit();frappe.db.commit()
 order={'id':'native-'+isbn,'status':'pending','currency_code':'cop','items':[{'id':'line-'+isbn,'variant_sku':isbn,'quantity':2,'unit_price':50000,'detail':{'fulfilled_quantity':0}}]}
 sync_order(order);sync_order(order)
 assert frappe.db.count('Sales Order',{'custom_medusa_order_id':order['id']})==1
 so=frappe.get_doc('Sales Order',{'custom_medusa_order_id':order['id']})
 assert so.items[0].rate==50000
 def stock():return frappe.db.get_value('Bin',{'item_code':code,'warehouse':warehouse},['actual_qty','reserved_stock'])
 assert tuple(stock())==(5,2),stock()
 order['items'][0]['detail']['fulfilled_quantity']=1
 sync_order(order);sync_order(order)
 assert tuple(stock())==(4,1),stock()
 order['items'][0]['detail']['fulfilled_quantity']=2
 sync_order(order);sync_order(order)
 assert tuple(stock())==(3,0),stock()
 assert frappe.db.count('Delivery Note Item',{'against_sales_order':so.name,'docstatus':1})==2
 canceled={'id':'cancel-'+isbn,'status':'pending','currency_code':'cop','items':[{'id':'cancel-line-'+isbn,'variant_sku':isbn,'quantity':1,'unit_price':50000,'detail':{'fulfilled_quantity':0}}]}
 sync_order(canceled);assert tuple(stock())==(3,1),stock()
 canceled['status']='canceled';sync_order(canceled);sync_order(canceled)
 assert tuple(stock())==(3,0),stock()
 print(json.dumps({'ok':True,'fixture':code,'sales_order':so.name,'reservation':'5/2','partial':'4/1','final':'3/0','cancel':'3/0','retry':'no duplicate'}))
finally:frappe.destroy()

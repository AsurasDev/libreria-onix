import json
import os
import frappe
os.chdir('/home/frappe/frappe-bench/sites')
frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
try:
    po=frappe.get_doc('Purchase Order',frappe.db.get_value('Purchase Order',{'custom_importacion_demo':'DEMO-IMP-EUR'},'name'))
    assert po.docstatus==1 and po.currency=='EUR' and po.conversion_rate==4500
    assert po.grand_total==200 and po.base_grand_total==900000
    receipt=frappe.get_doc('Purchase Receipt',frappe.db.get_value('Purchase Receipt',{'custom_importacion_demo':'DEMO-IMP-EUR'},'name'))
    assert receipt.docstatus==1
    lcv=frappe.get_doc('Landed Cost Voucher',frappe.db.get_value('Landed Cost Voucher',{'custom_importacion_demo':'DEMO-IMP-EUR'},'name'))
    assert lcv.docstatus==1 and lcv.total_taxes_and_charges==135000
    assert lcv.distribute_charges_based_on=='Qty'
    assert sum(r.applicable_charges for r in lcv.items)==135000
    for r in lcv.items:
        assert abs(r.applicable_charges/r.qty-9000)<0.01
    quantities={}
    for sku,qty,value in [('DEMO-IMP-001',15,955000),('DEMO-IMP-002',5,405000)]:
        row=frappe.db.get_value('Bin',{'item_code':sku,'warehouse':'Estanteria Demo - LAD'},['actual_qty','stock_value','valuation_rate'],as_dict=True)
        assert row.actual_qty==qty and abs(row.stock_value-value)<0.01,(sku,row)
        prices=frappe.get_all('Item Price',filters={'item_code':sku,'buying':1},fields=['currency','supplier','price_list_rate'])
        assert {p.currency for p in prices}=={'COP','EUR'}
        quantities[sku]=dict(row)
    assert frappe.db.count('Purchase Order',{'custom_importacion_demo':['like','DEMO-IMP-%']})==2
    assert frappe.db.count('Purchase Receipt',{'custom_importacion_demo':['like','DEMO-IMP-%']})==2
    from frappe.desk.query_report import run
    assert len(run('Proveedores Libros DEMO',ignore_prepared_report=True)['result'])==4
    print(json.dumps({'ok':True,'import_total_eur':200,'rate':4500,'import_base_cop':900000,
        'additional_costs_cop':135000,'import_landed_cop':1035000,'local_purchase_cop':325000,
        'total_stock_value_cop':1360000,'stock':quantities},indent=2))
finally:frappe.destroy()

"""Additional, idempotent EUR/COP purchasing and landed-cost examples."""
import os
import json
import frappe
from frappe.utils import nowdate, add_days
from seed_demo import COMPANY, WAREHOUSE, ensure

BOOKS = [
    ('DEMO-IMP-001', 'El Aleph', 'Jorge Luis Borges', 12, 65000, 95000, 10),
    ('DEMO-IMP-002', 'Ensayo sobre la ceguera', 'Jose Saramago', 16, 85000, 115000, 5),
]
FOREIGN = 'Distribuidora Iberica Demo EUR'
LOCAL = 'Distribuidora Colombia Demo COP'
COSTS = [('Transporte internacional DEMO',90000), ('Seguro de transporte DEMO',18000), ('Gestion aduanera DEMO (servicio, no impuesto)',27000)]


def main():
    os.chdir('/home/frappe/frappe-bench/sites')
    frappe.init(site='frontend'); frappe.connect(); frappe.set_user('Administrator')
    try:
        from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
        create_custom_fields({d:[{'fieldname':'custom_importacion_demo','label':'Caso local / importacion DEMO',
            'fieldtype':'Data','insert_after':'company','in_list_view':1}] for d in ['Purchase Order','Purchase Receipt','Landed Cost Voucher']})
        frappe.db.set_value('Currency','EUR','enabled',1)
        rate = frappe.db.get_value('Currency Exchange', {'from_currency':'EUR','to_currency':'COP','date':nowdate()}, ['name','exchange_rate'], as_dict=True)
        if rate:
            assert abs(rate.exchange_rate-4500)<0.001, 'Existe una tasa diferente; no sobrescribir'
        else:
            frappe.get_doc({'doctype':'Currency Exchange','from_currency':'EUR','to_currency':'COP',
                'date':nowdate(),'exchange_rate':4500,'for_buying':1,'for_selling':0}).insert()
        for name,currency in [('Compras Espana DEMO EUR','EUR'),('Compras Colombia DEMO COP','COP')]:
            ensure('Price List',name, {'price_list_name':name,'currency':currency,'buying':1,'selling':0,'enabled':1})
        for name,currency,plist,country in [(FOREIGN,'EUR','Compras Espana DEMO EUR','Spain'),(LOCAL,'COP','Compras Colombia DEMO COP','Colombia')]:
            ensure('Supplier',name, {'supplier_name':name,'supplier_type':'Company','supplier_group':'Proveedores Demo',
                  'country':country,'default_currency':currency,'default_price_list':plist})
        for code,title,author,eur,local,retail,qty in BOOKS:
            ensure('Item',code, {'item_code':code,'item_name':title,'item_group':'Inventario y encargo','stock_uom':'Nos',
                'is_stock_item':1,'is_sales_item':1,'is_purchase_item':1,'valuation_method':'Moving Average',
                'custom_modalidad_libreria':'Inventario y encargo','custom_autor':author,
                'custom_edicion_demo':'Edicion ficticia DEMO importacion; mismo producto para ambos proveedores',
                'description':f'{title}. Edicion ficticia para comparar proveedores COP/EUR; sin ISBN comercial.',
                'item_defaults':[{'company':COMPANY,'default_warehouse':WAREHOUSE,'default_supplier':FOREIGN}],
                'supplier_items':[{'supplier':FOREIGN,'supplier_part_no':code},{'supplier':LOCAL,'supplier_part_no':code}],
                'lead_time_days':15})
            for plist,price,supplier in [('Compras Espana DEMO EUR',eur,FOREIGN),('Compras Colombia DEMO COP',local,LOCAL),('Standard Selling',retail,None)]:
                if not frappe.db.exists('Item Price',{'item_code':code,'price_list':plist}):
                    frappe.get_doc({'doctype':'Item Price','item_code':code,'price_list':plist,
                        'price_list_rate':price,'supplier':supplier,'note':'DEMO: precio ficticio; tasa de ejemplo 1 EUR = 4500 COP'}).insert()
        frappe.db.commit()
        def purchase(case,supplier,currency,lines):
            name=frappe.db.get_value('Purchase Order',{'custom_importacion_demo':case},'name')
            if name: return frappe.get_doc('Purchase Order',name)
            po=frappe.get_doc({'doctype':'Purchase Order','company':COMPANY,'supplier':supplier,'currency':currency,
                'conversion_rate':4500 if currency=='EUR' else 1,'buying_price_list':'Compras Espana DEMO EUR' if currency=='EUR' else 'Compras Colombia DEMO COP',
                'price_list_currency':currency,'plc_conversion_rate':4500 if currency=='EUR' else 1,
                'transaction_date':nowdate(),'schedule_date':nowdate(),'custom_importacion_demo':case,
                'items':[{'item_code':code,'qty':qty,'rate':price,'warehouse':WAREHOUSE,'schedule_date':nowdate()} for code,qty,price in lines],
                'terms':'<p>DEMOSTRACION. Tasa ficticia 1 EUR = 4500 COP. Sin pagos ni comunicaciones reales.</p>'})
            po.insert();po.submit();frappe.db.commit();return po
        def receive(po,case):
            name=frappe.db.get_value('Purchase Receipt',{'custom_importacion_demo':case},'name')
            if name:return frappe.get_doc('Purchase Receipt',name)
            from erpnext.buying.doctype.purchase_order.purchase_order import make_purchase_receipt
            pr=make_purchase_receipt(po.name)
            pr.custom_importacion_demo=case
            pr.conversion_rate=4500 if po.currency=='EUR' else 1
            pr.insert();pr.submit();frappe.db.commit();return pr
        imported=purchase('DEMO-IMP-EUR',FOREIGN,'EUR',[(b[0],b[6],b[3]) for b in BOOKS])
        receipt=receive(imported,'DEMO-IMP-EUR')
        account_name='Importacion por distribuir Demo - LAD'
        if not frappe.db.exists('Account',account_name):
            parent=frappe.db.get_value('Account',{'company':COMPANY,'root_type':'Expense','is_group':1},'name')
            frappe.get_doc({'doctype':'Account','account_name':'Importacion por distribuir Demo','company':COMPANY,
                'parent_account':parent,'account_type':'Expenses Included In Valuation','account_currency':'COP'}).insert()
        name=frappe.db.get_value('Landed Cost Voucher',{'custom_importacion_demo':'DEMO-IMP-EUR'},'name')
        if name: lcv=frappe.get_doc('Landed Cost Voucher',name)
        else:
            lcv=frappe.get_doc({'doctype':'Landed Cost Voucher','company':COMPANY,'posting_date':nowdate(),
                'custom_importacion_demo':'DEMO-IMP-EUR','distribute_charges_based_on':'Qty',
                'purchase_receipts':[{'receipt_document_type':'Purchase Receipt','receipt_document':receipt.name}],
                'taxes':[{'description':desc,'expense_account':account_name,'amount':amount,'exchange_rate':1} for desc,amount in COSTS]})
            lcv.get_items_from_purchase_receipts();lcv.insert();lcv.submit();frappe.db.commit()
        localpo=purchase('DEMO-IMP-LOCAL',LOCAL,'COP',[(BOOKS[0][0],5,65000)])
        localpr=receive(localpo,'DEMO-IMP-LOCAL')
        # Extend the existing live report without replacing user-added records.
        report=frappe.get_doc('Report','Catalogo Libreria Demo')
        if 'Costo unitario COP' not in report.query:
            report.query=report.query.replace("p.price_list_rate AS 'Precio COP:Currency:110',", "p.price_list_rate AS 'Precio COP:Currency:110', COALESCE(b.valuation_rate,0) AS 'Costo unitario COP:Currency:140',")
            report.save()
        name='Proveedores Libros DEMO'
        r=frappe.get_doc('Report',name) if frappe.db.exists('Report',name) else frappe.new_doc('Report')
        r.update({'report_name':name,'ref_doctype':'Item Price','report_type':'Query Report','is_standard':'No','module':'Stock',
            'query':"SELECT ip.item_code AS 'Libro:Link/Item:150', i.item_name AS 'Titulo:Data:200', ip.supplier AS 'Proveedor:Link/Supplier:230', ip.price_list AS 'Lista:Link/Price List:210', ip.currency AS 'Moneda:Data:80', CONCAT(ip.currency, ' ', FORMAT(ip.price_list_rate, 2, 'de_DE')) AS 'Precio proveedor:Data:150' FROM `tabItem Price` ip JOIN `tabItem` i ON i.name=ip.item_code WHERE ip.item_code LIKE 'DEMO-IMP-%%' AND ip.buying=1 ORDER BY ip.item_code,ip.currency",
            'roles':[{'role':'System Manager'},{'role':'Stock Manager'},{'role':'Purchase Manager'}]})
        r.save()
        guide=frappe.get_doc('Custom HTML Block','Guia Libreria Demo')
        addition=f'''<section id="import-demo"><h4>Compras locales e importación</h4>
        <p>DEMO: 1 EUR = 4.500 COP. La tasa es ficticia. <a href="/desk/query-report/Proveedores%20Libros%20DEMO">Comparar precios de proveedores</a>.</p>
        <p><a href="/desk/purchase-order/{imported.name}">Compra EUR</a> → <a href="/desk/purchase-receipt/{receipt.name}">Recepción de 15 libros</a> → <a href="/desk/landed-cost-voucher/{lcv.name}">Costos adicionales: 135.000 COP</a>.</p>
        <p>Transporte 90.000, seguro 18.000 y gestión aduanera 27.000 COP. Reparto por cantidad: 9.000 COP por ejemplar. El Aleph importado: 63.000 COP/unidad; Ensayo sobre la ceguera: 81.000 COP/unidad.</p>
        <p><a href="/desk/purchase-order/{localpo.name}">Compra local</a>: 5 ejemplares adicionales de El Aleph a 65.000 COP. Stock combinado: 15; costo promedio aproximado: 63.666,67 COP. Sin facturas ni pagos; costos y recepciones de demostración.</p></section>'''
        if 'id="import-demo"' not in guide.html:
            guide.html=guide.html.replace('Nueve titulos','Once titulos')+addition;guide.save()
        if 'Las compras estan confirmadas solo' in guide.html:
            guide.html=guide.html.replace('Las compras estan confirmadas solo','Las dos compras de los pedidos iniciales estan confirmadas solo')
            guide.save()
        ws=frappe.get_doc('Workspace','Libreria Demo')
        if not any(x.link_to==name for x in ws.shortcuts):
            ws.append('shortcuts',{'label':'Precios de proveedores','type':'Report','link_to':name})
            content=json.loads(ws.content);content.append({'id':'proveedores','type':'shortcut','data':{'shortcut_name':'Precios de proveedores','col':4}})
            ws.content=json.dumps(content);ws.save()
        frappe.db.commit();frappe.clear_cache()
        print(json.dumps({'eur_purchase':imported.name,'eur_receipt':receipt.name,'landed_cost':lcv.name,
            'local_purchase':localpo.name,'local_receipt':localpr.name,'rate':4500,'extra_costs':135000},indent=2))
    finally:frappe.destroy()

if __name__=='__main__':main()

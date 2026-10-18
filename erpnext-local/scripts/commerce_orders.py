"""Medusa orders -> ERP sales orders, reservations and deliveries.
Order IDs and cumulative fulfillment targets make retries idempotent. This local
adapter intentionally doesn't create invoices, payments or supplier commitments.
"""
import os,hashlib,json
import frappe
from frappe.utils import nowdate,add_days


def sync_order(order):
    from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note
    warehouse=os.environ.get('ERP_WAREHOUSE','Estanteria Demo - LAD')
    lines=[]
    for line in order.get('items',[]):
        code=frappe.db.get_value('Item',{'custom_commerce_isbn':line.get('variant_sku'),'custom_commerce_enabled':1},'name') if line.get('variant_sku') else None
        if code: lines.append((line,frappe.get_doc('Item',code)))
    if not lines:return
    if order.get('currency_code')!='cop':raise ValueError('Pedido ecommerce debe estar en COP')
    existing=frappe.db.get_value('Sales Order',{'custom_medusa_order_id':order['id']},'name')
    if order.get('status')=='canceled':
        if existing:
            so=frappe.get_doc('Sales Order',existing)
            if so.docstatus==1:
                if any(row.delivered_qty for row in so.items):raise ValueError('Cancelación con entrega requiere devolución explícita')
                so.cancel_stock_reservation_entries(notify=False);so.cancel()
        return
    if existing:so=frappe.get_doc('Sales Order',existing)
    else:
        so=frappe.get_doc({'doctype':'Sales Order','customer':'Cliente ecommerce Demo','company':os.environ.get('ERP_COMPANY','Libreria Aurora Demo'),
          'transaction_date':nowdate(),'delivery_date':add_days(nowdate(),max(1,max(int(item.custom_commerce_lead_days or 0) for _,item in lines))),
          'currency':'COP','conversion_rate':1,'selling_price_list':'Ecommerce COP','set_warehouse':warehouse,
          'custom_medusa_order_id':order['id'],'reserve_stock':1,
          'items':[{'item_code':item.name,'qty':float(line['quantity']),'rate':float(line['unit_price']),
                    'warehouse':warehouse,'reserve_stock':1,'custom_medusa_line_id':line['id']} for line,item in lines],
          'terms':'Pedido local sincronizado desde Medusa. Precio congelado al comprar.'})
        so.insert();so.submit()
    if so.docstatus!=1:raise ValueError('Pedido ERP cancelado; no reabrir automáticamente')
    # Native routine skips quantities already reserved and reserves available stock.
    so.create_stock_reservation_entries(notify=False);so.reload()
    source={line['id']:line for line,_ in lines}
    deltas={}
    targets={}
    for row in so.items:
        line=source.get(row.custom_medusa_line_id)
        if not line:raise ValueError('Cambio de líneas de pedido requiere conciliación')
        target=float((line.get('detail') or {}).get('fulfilled_quantity',line.get('fulfilled_quantity',0)) or 0)
        if target<float(row.delivered_qty):raise ValueError('Entrega revertida: requiere devolución explícita')
        if target>float(row.qty):raise ValueError('Medusa solicita entregar más unidades que las compradas')
        targets[row.custom_medusa_line_id]=target
        if target>float(row.delivered_qty):deltas[row.name]=target-float(row.delivered_qty)
    if deltas:
        key=order['id']+':'+hashlib.sha256(json.dumps(targets,sort_keys=True).encode()).hexdigest()[:20]
        if not frappe.db.exists('Delivery Note',{'custom_medusa_fulfillment_id':key}):
            dn=make_delivery_note(so.name)
            rows=[row for row in dn.items if row.so_detail in deltas]
            dn.set('items',rows)
            for row in dn.items:row.qty=deltas[row.so_detail]
            dn.custom_medusa_fulfillment_id=key
            dn.insert();dn.submit()
    frappe.db.commit()


def sync_orders(api):
    offset=0
    while True:
        result=api.call('/admin/orders?limit=100&offset='+str(offset)+'&fields=id,status,currency_code,*items,*items.detail')
        orders=result.get('orders',[])
        for order in orders:sync_order(order)
        if len(orders)<100:break
        offset+=100

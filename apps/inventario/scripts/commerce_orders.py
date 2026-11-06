"""Medusa orders -> ERP sales orders, reservations and deliveries.
Order IDs and cumulative fulfillment targets make retries idempotent. This local
adapter intentionally doesn't create invoices, payments or supplier commitments.
"""
import os,hashlib,json
import frappe
from frappe.utils import nowdate
from local_order_policy import order_identity, local_lead_days, business_date


def sync_order(order):
    from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note
    warehouse=os.environ.get('ERP_WAREHOUSE','Estanteria Demo - LAD')
    lines=[]
    for line in order.get('items',[]):
        field,value,local=order_identity(line.get('variant_sku'))
        code=frappe.db.get_value('Item',{field:value,'custom_commerce_enabled':1},'name') if value else None
        if not code:
            if local:raise ValueError('Variante local sin artículo ERP habilitado')
            continue
        item=frappe.get_doc('Item',code)
        if local and (item.get('custom_bookstore_id') not in (None,'','literaria') or item.get('custom_book_condition')=='used' or not item.get('custom_local_inventory_import') or not item.get('custom_local_inventory_warehouse')):
            raise ValueError('Variante local sin aprobación/bodega propia')
        imported=not local and bool(item.get('custom_local_inventory_import')) and item.get('custom_commerce_supplier')=='Celesa'
        import_warehouse=os.environ.get('ERP_CELESA_WAREHOUSE',warehouse)
        if imported and import_warehouse==item.get('custom_local_inventory_warehouse'):
            raise ValueError('Configura una bodega Celesa distinta de la local para no descontar stock propio')
        policy={'warehouse':item.custom_local_inventory_warehouse if local else import_warehouse if imported else warehouse,
          'reserve':0 if imported else 1,
          'days':local_lead_days((order.get('shipping_address') or {}).get('city')) if local else 15 if imported else max(1,int(item.custom_commerce_lead_days or 0))}
        lines.append((line,item,policy))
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
    company=os.environ.get('ERP_COMPANY','Libreria Aurora Demo')
    holiday_list=frappe.db.get_value('Company',company,'default_holiday_list')
    holidays=frappe.get_all('Holiday',filters={'parent':holiday_list},pluck='holiday_date') if holiday_list else []
    if any(str(line.get('variant_sku') or '').startswith('literaria-local-') for line,_,_ in lines) and not holiday_list:
        raise ValueError('Configura calendario de días hábiles de la empresa antes de sincronizar pedidos locales')
    if existing:so=frappe.get_doc('Sales Order',existing)
    else:
        so=frappe.get_doc({'doctype':'Sales Order','customer':'Cliente ecommerce Demo','company':company,
          'transaction_date':nowdate(),'delivery_date':business_date(nowdate(),max(policy['days'] for _,_,policy in lines),holidays),
          'currency':'COP','conversion_rate':1,'ignore_pricing_rule':1,'selling_price_list':'Ecommerce COP','set_warehouse':warehouse,
          'custom_medusa_order_id':order['id'],'reserve_stock':1,
          'items':[{'item_code':item.name,'qty':float(line['quantity']),'rate':float(line['unit_price']),
                    'warehouse':policy['warehouse'],'reserve_stock':policy['reserve'],
                    'delivery_date':business_date(nowdate(),policy['days'],holidays),
                    'custom_medusa_line_id':line['id']} for line,item,policy in lines],
          'terms':'Pedido local sincronizado desde Medusa. Precio congelado al comprar.'})
        so.insert();so.submit()
    if so.docstatus!=1:raise ValueError('Pedido ERP cancelado; no reabrir automáticamente')
    # Native routine skips quantities already reserved and reserves available stock.
    so.create_stock_reservation_entries(notify=False);so.reload()
    source={line['id']:line for line,_,_ in lines}
    policies={line['id']:(item.name,policy['warehouse']) for line,item,policy in lines}
    deltas={}
    targets={}
    for row in so.items:
        line=source.get(row.custom_medusa_line_id)
        if not line:raise ValueError('Cambio de líneas de pedido requiere conciliación')
        if (row.item_code,row.warehouse)!=policies[row.custom_medusa_line_id] or float(row.qty)!=float(line['quantity']) or float(row.rate)!=float(line['unit_price']):
            raise ValueError('Cambió identidad, bodega, cantidad o precio del pedido; requiere conciliación explícita')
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
    failures=0
    while True:
        result=api.call('/admin/orders?limit=100&offset='+str(offset)+'&fields=id,status,currency_code,*items,*items.detail,*shipping_address')
        orders=result.get('orders',[])
        for order in orders:
            try:
                sync_order(order)
            except Exception as error:
                frappe.db.rollback()
                failures+=1
                print(json.dumps({'status':'order_sync_error','order_id':order.get('id'),'type':type(error).__name__,'message':str(error)[:240]}),flush=True)
        if len(orders)<100:break
        offset+=100

    return failures

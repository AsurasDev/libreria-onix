"""Single local worker: poll source of truth, ensure draft, reconcile current snapshot.
No HTTP write is replayed as a quantity delta. ERP and remote operations are
separately idempotent so that a network failure can safely retry the next pass.
"""
import os,json,time,hashlib,re
from datetime import datetime
from zoneinfo import ZoneInfo
from urllib.parse import urlencode, urlsplit
import frappe
from commerce_policy import isbn13,projected_stock,suggested_price
from daily_fx import daily_fx
from commerce_orders import sync_orders
from pending_books import sync_pending


from commerce_api import API


def ensure_book(api,isbn):
    path='/items/books?'+urlencode({'filter[isbn13][_eq]':isbn,'fields':'id,isbn13,catalog_status'})
    result=api.call(path)['data']
    if result:
        if len(result)!=1: raise ValueError('ISBN duplicado en Directus')
        return result[0]
    try:
        return api.call('/items/books','POST',{'isbn13':isbn,'identity_key':'erpnext:'+isbn,'record_reference':isbn,'catalog_status':'draft','active':False})['data']
    except RuntimeError:
        # A competing create may have committed the unique ISBN.
        rows=api.call(path)['data']
        if len(rows)==1:return rows[0]
        raise


def price_for(item):
    today=frappe.utils.nowdate()
    if item.custom_daily_import_price:
        rates=frappe.get_all('Book Daily FX',filters={'run_date':['<=',today]},fields=['name','run_date','eur_cop'],order_by='run_date desc',limit=1)
        if not rates or frappe.utils.date_diff(today,rates[0].run_date)>1: return None,None
        _,amount=suggested_price(item.custom_pvp_eur,rates[0].eur_cop,item.custom_import_cop or 0,import_eur=item.custom_import_eur or 0)
        filters={'item_code':item.name,'price_list':'Ecommerce COP','currency':'COP','valid_from':str(rates[0].run_date)}
        name=frappe.db.get_value('Item Price',filters,'name')
        doc=frappe.get_doc('Item Price',name) if name else frappe.new_doc('Item Price')
        if not name or float(doc.price_list_rate)!=amount:
            doc.update({**filters,'price_list_rate':amount,'selling':1});doc.save()
        return amount,'daily:'+rates[0].name
    prices=frappe.get_all('Book Commerce Price',filters={'item_code':item.name,'docstatus':1,'valid_until':['>=',today]},fields=['name','suggested_price'],order_by='modified desc',limit=1)
    return (float(prices[0].suggested_price),prices[0].name) if prices else (None,None)


def supplier_available(item):
    supplier=item.custom_commerce_supplier
    if not supplier:return False
    offers=frappe.get_all('Book Supplier Offer',filters={'item_code':item.name,'supplier':supplier},fields=['availability'])
    if offers:return any(o.availability=='Disponible' for o in offers)
    # Preserve existing manually managed suppliers; Celesa always needs a current offer.
    return supplier!='Celesa'


def stock_projection(item,warehouse):
    bin=frappe.db.get_value('Bin',{'item_code':item.name,'warehouse':warehouse},['actual_qty','reserved_stock','reserved_qty'],as_dict=True) or frappe._dict(actual_qty=0,reserved_stock=0,reserved_qty=0)
    # Only reservations in this origin are already counted by its Medusa.
    # Pending legacy orders still consume stock after the move.
    store = item_bookstore(item)
    prefix = store + ':%' if store in split_stores(os.environ) else '%'
    web=frappe.db.sql('''SELECT COALESCE(SUM(sre.reserved_qty-sre.delivered_qty),0)
      FROM `tabStock Reservation Entry` sre JOIN `tabSales Order` so ON sre.voucher_no=so.name
      WHERE sre.docstatus=1 AND sre.voucher_type='Sales Order' AND sre.item_code=%s
      AND sre.warehouse=%s AND COALESCE(so.custom_medusa_order_id,'')!='' AND so.custom_medusa_order_id LIKE %s ''',(item.name,warehouse,prefix))[0][0] or 0
    web_pending=frappe.db.sql("""SELECT COALESCE(SUM((i.qty-i.delivered_qty)*i.conversion_factor),0)
      FROM `tabSales Order Item` i JOIN `tabSales Order` so ON i.parent=so.name
      WHERE so.docstatus=1 AND so.status NOT IN ('Closed','Completed') AND i.item_code=%s
      AND i.warehouse=%s AND COALESCE(so.custom_medusa_order_id,'')!='' AND so.custom_medusa_order_id LIKE %s """,(item.name,warehouse,prefix))[0][0] or 0
    others=max(0,float(bin.reserved_stock or 0)-float(web),float(bin.reserved_qty or 0)-float(web_pending))
    return projected_stock(bin.actual_qty,others,item.custom_commerce_safety or 0)


def snapshot(item,location):
    from bookstore_imports.secondhand import STORE, images
    used=item.get('custom_bookstore_id')==STORE
    copy_data=({'bookstore_id':STORE,'book_condition':'used','sku':item.custom_copy_sku,
      'condition_description':item.custom_condition_description,'inventory_images':images(item)} if used else {'bookstore_id':item.get('custom_bookstore_id') or 'literaria','book_condition':'new','sku':item.get('custom_store_sku') if item.get('custom_bookstore_id')=='filosofica' else item.custom_commerce_isbn})
    warehouse=os.environ.get('ERP_WAREHOUSE','Estanteria Demo - LAD')
    quantity=stock_projection(item,warehouse)
    supplier_country=frappe.db.get_value('Supplier',item.custom_commerce_supplier,'country') if item.custom_commerce_supplier else None
    company=frappe.db.get_value('Warehouse',warehouse,'company')
    company_country=frappe.db.get_value('Company',company,'country') if company else None
    supply_origin=('import' if supplier_country!=company_country else 'domestic') if supplier_country and company_country else 'unknown'
    price,approval=price_for(item)
    reference=None
    if approval and approval.startswith('daily:') and item.custom_daily_import_price:
        fx=frappe.get_doc('Book Daily FX',approval.removeprefix('daily:'))
        reference={'amount':float(item.custom_pvp_eur),'currency':'EUR','cop_per_unit':float(fx.eur_cop),'rate_date':str(fx.run_date)}
    return {**copy_data,'original_price_reference':reference,'isbn':isbn13(item.custom_copy_isbn if used else item.custom_store_isbn if item.get('custom_bookstore_id')=='filosofica' else item.custom_commerce_isbn),'item_code':item.name,'location_id':location,
      'stocked_quantity':0 if item.get('custom_local_inventory_import') and not used else quantity,
      'approved_price':price,'price_approval':approval,'mode':'on_demand' if item.get('custom_local_inventory_import') and not used else item.custom_commerce_mode or 'stock',
      'metadata_workflow':'publisher' if frappe.db.exists('Book Supplier Offer',{'item_code':item.name,'supplier':'Celesa'}) else None,
      'supply_origin':supply_origin,'lead_days':int(item.custom_commerce_lead_days or 0),'supplier_available':supplier_available(item)}


def local_snapshot(item,locations):
    from decimal import Decimal
    if not item.get('custom_local_inventory_import'): return None
    if item.get('custom_bookstore_id') not in (None,'','literaria') or item.get('custom_book_condition')=='used':
        raise ValueError('Inventario local reservado a libros nuevos Literaria')
    approval=frappe.get_doc('Local Inventory Import',item.custom_local_inventory_import)
    warehouse=item.get('custom_local_inventory_warehouse')
    if approval.status!='Importado' or approval.warehouse!=warehouse:
        raise ValueError('Falta aprobación de inventario local para esta bodega')
    matches=[location for location in locations if location.get('metadata',{}).get('supply_type')=='local' and location.get('metadata',{}).get('erpnext_warehouse')==warehouse]
    if len(matches)!=1:raise ValueError('Configura una ubicación Medusa local única para '+str(warehouse))
    price=Decimal(str(item.get('custom_local_price_cop') or 0))
    if not price.is_finite() or price<=0 or price!=price.quantize(Decimal('0.01')):
        raise ValueError('Precio local COP inválido')
    if not item.get('custom_local_delivery_baseline_set'):
        raise ValueError('Falta base explícita de entregas locales')
    from bookstore_imports.local_stock_ledger import delivered_total
    from bookstore_imports.local_inventory_policy import acknowledged_deliveries
    moved = 'literaria' in split_stores(os.environ)
    def deliveries():
        if not moved:
            return delivered_total(item.name, warehouse)
        return frappe.db.sql('''SELECT COALESCE(SUM(i.stock_qty),0)
            FROM `tabDelivery Note Item` i JOIN `tabDelivery Note` d ON d.name=i.parent
            WHERE d.docstatus=1 AND i.item_code=%s AND i.warehouse=%s
            AND d.custom_medusa_fulfillment_id LIKE %s''', (item.name, warehouse, 'literaria:%'))[0][0]
    before=deliveries()
    quantity=stock_projection(item,warehouse)
    after=deliveries()
    if before!=after:raise ValueError('Las entregas cambiaron al leer stock local; reintentar tras sincronizar pedidos')
    if not float(quantity).is_integer():raise ValueError('Existencias locales deben ser enteras')
    acknowledged=acknowledged_deliveries(after,0 if moved else item.custom_local_delivery_baseline)
    return {'isbn':isbn13(item.custom_commerce_isbn),'item_code':item.name,
      'location_id':matches[0]['id'],'warehouse':warehouse,'stocked_quantity':int(quantity),
      'approved_price_cop':float(price),'approval':approval.name,'acknowledged_fulfilled_quantity':acknowledged}


# Bookstore id (Item.custom_bookstore_id) and the suffix of its optional variables.
BOOKSTORES=(('literaria','LITERARIA'),('filosofica','FILOSOFICA'),('segundazo-libros','SEGUNDAZO'))


def split_stores(env):
    configured = env.get('MEDUSA_SPLIT_STORES')
    if not configured:
        return []
    stores = configured.split(',')
    if len(set(stores)) != len(stores) or not set(stores) <= dict(BOOKSTORES).keys():
        raise ValueError('MEDUSA_SPLIT_STORES inválido.')
    return stores


def split_targets(env, stores):
    retired = env.get('MEDUSA_LEGACY_ORDERS_RETIRED') == 'true'
    shared = env.get('MEDUSA_BASE_URL')
    if (retired and len(stores) != 3) or (not retired and not shared):
        raise ValueError('Comprueba el origen de los pedidos anteriores.')
    targets = {}
    origins = {shared.rstrip('/').lower()} if shared else set()
    for store, suffix in BOOKSTORES:
        origin = shared
        if store in stores:
            origin = env.get('MEDUSA_BASE_URL_' + suffix, '')
            if not re.fullmatch(r'https://[a-z0-9.-]+', origin) or origin in origins:
                raise ValueError('Cada librería trasladada requiere su propio origen HTTPS.')
            origins.add(origin)
        # No direct Medusa logins or credentials in split mode.
        targets[store] = (origin, None, None)
    return targets


class RoutedMedusa:
    """A fixed store and origin for a whole poll, including its acknowledgments."""
    def __init__(self, relay, store, origin, topology):
        self.api, self.path = relay
        self.route = {'bookstore_id': store, 'expected_origin': origin, 'split_stores': topology}

    def read(self, operation, **parameters):
        return self.api.post_confirmed_snapshot(self.path, {
            **self.route, 'operation': operation, **parameters,
        })


def split_sessions(targets, heartbeat, env):
    topology = env['MEDUSA_SPLIT_STORES']
    stores = split_stores(env)
    relay = webhook(heartbeat, env, 'N8N_ERP_INVENTORY')
    used = webhook(heartbeat, env, 'N8N_COMMERCE')
    if relay[0].url != used[0].url or relay[1] == used[1] or relay[0].token == used[0].token:
        raise ValueError('Se requieren webhooks y tokens distintos en el mismo n8n.')
    sessions = []
    for store, (origin, _, _) in targets.items():
        api = RoutedMedusa(relay, store, origin, topology)
        sessions.append({'api': api, 'stores': [store], 'source': store if store in stores else None})
    if env.get('MEDUSA_LEGACY_ORDERS_RETIRED') != 'true':
        # Orders only. This source is still polled after the last store moves.
        legacy = RoutedMedusa(relay, 'shared', env['MEDUSA_BASE_URL'], topology)
        sessions.append({'api': legacy, 'stores': [], 'source': 'shared'})
    return sessions, {store: used if store == 'segundazo-libros' else relay for store in targets}


def medusa_targets(env=None):
    """Backend of each bookstore (ADR 0002): MEDUSA_BASE_URL_<STORE> with its own
    MEDUSA_ADMIN_EMAIL/PASSWORD_<STORE>; a store without them uses the shared backend."""
    env=os.environ if env is None else env
    stores = split_stores(env)
    if stores:
        return split_targets(env, stores)
    targets={}
    for store,suffix in BOOKSTORES:
        own=env.get('MEDUSA_BASE_URL_'+suffix)
        url=own or env.get('MEDUSA_BASE_URL')
        if not url: raise KeyError('Falta MEDUSA_BASE_URL o MEDUSA_BASE_URL_'+suffix)
        email=(own and env.get('MEDUSA_ADMIN_EMAIL_'+suffix)) or env['MEDUSA_ADMIN_EMAIL']
        password=(own and env.get('MEDUSA_ADMIN_PASSWORD_'+suffix)) or env['MEDUSA_ADMIN_PASSWORD']
        targets[store]=(url.rstrip('/'),email,password)
    return targets


def medusa_sessions(targets):
    """One login per distinct backend and account, shared by the stores it serves."""
    sessions={}
    for store,(url,email,password) in targets.items():
        if (url,email) not in sessions:
            api=API(url);api.login('/auth/user/emailpass',email,password)
            sessions[(url,email)]={'api':api,'stores':[]}
        sessions[(url,email)]['stores'].append(store)
    return list(sessions.values())


def inventory_relays(heartbeat, env=None):
    env = os.environ if env is None else env
    configured = env.get('ERP_INVENTORY_RELAY_STORES', '').strip()
    if not configured:
        return {}
    stores = {store.strip() for store in configured.split(',')}
    if not stores <= {'literaria', 'filosofica'}:
        raise ValueError('ERP_INVENTORY_RELAY_STORES admite literaria y filosofica.')

    relay = webhook(heartbeat, env, 'N8N_ERP_INVENTORY')
    return {store: relay for store in stores}


def webhook(heartbeat, env, prefix):
    url = env.get(prefix + '_WEBHOOK_URL', '').strip()
    token = env.get(prefix + '_WEBHOOK_TOKEN', '')
    try:
        endpoint = urlsplit(url)
        valid_url = (endpoint.scheme in {'http', 'https'} and endpoint.hostname and endpoint.port != 0 and
                     endpoint.path not in {'', '/'} and endpoint.username is None and endpoint.password is None and
                     not endpoint.query and not endpoint.fragment and url.isprintable() and
                     not any(c.isspace() for c in url))
    except ValueError:
        valid_url = False
    if not valid_url:
        raise ValueError(prefix + '_WEBHOOK_URL debe ser una URL HTTP(S) de webhook válida.')
    if not token or not token.isascii() or not token.isprintable() or any(c.isspace() for c in token):
        raise ValueError(prefix + '_WEBHOOK_TOKEN debe contener un token sin espacios.')

    api = API(f'{endpoint.scheme}://{endpoint.netloc}')
    api.token = token
    api.heartbeat = heartbeat
    return api, endpoint.path


def send_inventory_snapshot(medusa, relay, bookstore, kind, payload):
    route = medusa.route if isinstance(medusa, RoutedMedusa) else {}
    if route and (relay is None or route['bookstore_id'] != bookstore):
        raise ValueError('Destino de inventario incoherente.')
    if relay is None:
        path = '/admin/erpnext/local-snapshot' if kind == 'local' else '/admin/erpnext/snapshot'
        return medusa.call(path, 'POST', payload)
    api, path = relay
    envelope = {**route, 'bookstore_id': bookstore, 'snapshot_kind': kind, 'snapshot': payload}
    response = api.post_confirmed_snapshot(path, envelope)
    result = response.get('result') if isinstance(response, dict) else None
    if (not isinstance(result, dict) or not isinstance(result.get('status'), str) or not result['status'] or
            not isinstance(result.get('inventoryItemId'), str) or not result['inventoryItemId']):
        raise RuntimeError('El webhook n8n no devolvió el resultado de inventario de Medusa.')
    return response


_next_fx_attempt=0

# Native ERP database state, not an in-memory/Redis cursor lost on a restart.
# A checkpoint means both import and local snapshots returned successfully.
CHECKPOINT_KEY='bookstore_commerce_checkpoint_v1'


def checkpoint_scope(targets):
    values={'directus':os.environ['DIRECTUS_URL'],
            'warehouse':os.environ.get('ERP_WAREHOUSE','Estanteria Demo - LAD'),
            'targets':sorted((store,target[0]) for store,target in targets.items())}
    if os.environ.get('MEDUSA_SPLIT_STORES'):
        values['topology'] = os.environ['MEDUSA_SPLIT_STORES']
    return hashlib.sha256(json.dumps(values,sort_keys=True).encode()).hexdigest()


def resume_after(scope):
    raw=frappe.db.get_global(CHECKPOINT_KEY)
    if not raw:return None
    try:
        saved=json.loads(raw)
        if (not isinstance(saved,dict) or saved.get('version')!=1 or
                not isinstance(saved.get('last_item'),str) or not saved['last_item'] or
                saved.get('last_bookstore') not in ('literaria','filosofica','segundazo-libros') or
                not isinstance(saved.get('scope'),str)):
            raise ValueError()
    except (ValueError,TypeError):
        raise ValueError('Checkpoint de comercio inválido; no se omitieron artículos.') from None
    if saved['scope']!=scope:
        print(json.dumps({'status':'commerce_checkpoint_reset','reason':'target_scope_changed'}),flush=True)
        return None
    return saved['last_bookstore'],saved['last_item']


def acknowledge_item(scope,code,store='literaria'):
    frappe.db.set_global(CHECKPOINT_KEY,json.dumps({'version':1,'scope':scope,'last_bookstore':store,'last_item':code}))
    # Commit only after every remote snapshot for this item was acknowledged.
    # A later failure must not roll back this progress or its ERP price approval.
    frappe.db.commit()


def item_bookstore(item):
    value=item.get('custom_bookstore_id')
    return value if isinstance(value,str) and value else 'literaria'

def sync_routed_order(order, source):
    """Validate the remote identity before invoking the native reservation adapter."""
    from local_order_policy import order_identity
    from commerce_orders import sync_order
    stores = []
    for line in order['items']:
        field, value, _ = order_identity(line.get('variant_sku'))
        item = frappe.db.get_value('Item', {field: value, 'custom_commerce_enabled': 1},
                                   ['name', 'custom_bookstore_id'], as_dict=True) if value else None
        if item:
            stores.append(item_bookstore(item))
    if not stores and source == 'shared':
        return  # The historical backend can also contain non-commerce orders.
    if not stores or len(set(stores)) != 1 or len(stores) != len(order['items']):
        raise ValueError('Pedido con líneas desconocidas o de distintas librerías.')
    store = stores[0]
    if store not in dict(BOOKSTORES) or source not in ('shared', store):
        raise ValueError('El pedido no corresponde al Medusa de esta librería.')
    sessions = {session['id'] for group in order['payment_collections'] for session in group['payment_sessions']}
    if not all(isinstance(key, str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,100}', key)
               for key in [order['id'], *sessions]):
        raise ValueError('Identificador de pedido o sesión de pago inválido.')
    # Old operations keep the existing reservation and fulfillment keys.
    identity = order['id'] if source == 'shared' else store + ':' + order['id']
    filters = {'custom_medusa_order_id': identity}
    existing = frappe.db.get_value('Sales Order', filters,
        ['name', 'custom_medusa_bookstore', 'custom_medusa_payment_sessions'], as_dict=True)
    if existing:
        if existing.custom_medusa_bookstore not in (None, '', store):
            raise ValueError('La librería del pedido cambió.')
        sessions.update(json.loads(existing.custom_medusa_payment_sessions or '[]'))
    sync_order({**order, 'id': identity})
    # The adapter commits native reservations. A crash before these fields are
    # saved is repaired by replaying the same identity on the next poll.
    sales_id = existing.name if existing else frappe.db.get_value('Sales Order', filters, 'name')
    if not sales_id and order['status'] != 'canceled':
        raise RuntimeError('Falta el pedido ERP tras sincronizar.')
    refs = {'custom_medusa_bookstore': store, 'custom_medusa_payment_sessions': json.dumps(sorted(sessions))}
    if sales_id and (not existing or any(existing.get(k) != v for k, v in refs.items())):
        frappe.db.set_value('Sales Order', sales_id, refs, update_modified=False)
    frappe.db.commit()


def sync_routed_orders(api, source):
    offset = failures = 0
    while True:
        result = api.read('orders', offset=offset)
        if not isinstance(result, dict) or not isinstance(result.get('orders'), list):
            raise RuntimeError('Respuesta de pedidos incompleta.')
        for order in result['orders']:
            try:
                sync_routed_order(order, source)
            except Exception as error:
                frappe.db.rollback()
                failures += 1
                print(json.dumps({'status': 'order_sync_error', 'source': source,
                                  'order_id': order.get('id'), 'type': type(error).__name__}), flush=True)
        if len(result['orders']) < 100:
            return failures
        offset += 100


def cycle(heartbeat=None):
    global _next_fx_attempt
    if heartbeat: heartbeat()
    now=datetime.now(ZoneInfo('America/Bogota'))
    if (now.hour,now.minute)>=(12,15) and time.monotonic()>=_next_fx_attempt:
        try: daily_fx()
        except Exception as error:
            frappe.db.rollback()
            print(json.dumps({'status':'fx_error','message':str(error)[:160]}),flush=True)
        _next_fx_attempt=time.monotonic()+900
    directus=API(os.environ['DIRECTUS_URL']);directus.heartbeat=heartbeat
    directus.login('/auth/login',os.environ['DIRECTUS_EMAIL'],os.environ['DIRECTUS_PASSWORD'])
    try:
        pending_count=sync_pending(directus)
        if pending_count:print(json.dumps({'pending_books_sent':pending_count}),flush=True)
    except Exception as error:
        frappe.db.rollback()
        print(json.dumps({'status':'pending_books_retry','message':str(error)[:160]}),flush=True)
    targets=medusa_targets()
    scope=checkpoint_scope(targets)
    last_key=resume_after(scope)
    routed = bool(os.environ.get('MEDUSA_SPLIT_STORES'))
    if routed:
        sessions, relays = split_sessions(targets, heartbeat, os.environ)
    else:
        sessions = medusa_sessions(targets)
        for session in sessions: session['api'].heartbeat=heartbeat
        relays = inventory_relays(heartbeat)
    order_failures = 0
    for session in sessions:
        if not routed:
            order_failures += sync_orders(session['api'])
        elif session['source']:
            order_failures += sync_routed_orders(session['api'], session['source'])
    # Publish acknowledgments only after native deliveries are durable. Otherwise
    # a later HTTP failure rolls back ERP stock after Medusa accepted its balance.
    frappe.db.commit()
    if routed and order_failures:
        raise RuntimeError('Pedidos sin conciliar. No se publicó inventario.')
    for session in sessions:
        if not session['stores']:
            continue
        api = session['api']
        result = api.read('locations') if routed else api.call('/admin/stock-locations')
        session['locations'] = result['stock_locations']
        matches = [x['id'] for x in session['locations'] if x['name'] == 'warehouse-co']
        if len(matches) != 1 or not matches[0]:
            raise ValueError('Configura una ubicación warehouse-co única.')
        session['location'] = matches[0]
    by_store={store:session for session in sessions for store in session['stores']}
    rows=frappe.get_all('Item',filters={'custom_commerce_enabled':1,'disabled':0},fields=['name','custom_bookstore_id'],order_by='name asc')
    codes=sorted((item_bookstore(row),row['name']) for row in rows)
    if last_key:
        print(json.dumps({'status':'commerce_resume','after_bookstore':last_key[0],'after_item':last_key[1],
                          'confirmed_prefix':sum(key<=last_key for key in codes),'total':len(codes)}),flush=True)
    for processed,key in enumerate(codes,1):
        if last_key and key<=last_key:continue
        ordered_store,code=key
        try:
            item=frappe.get_doc('Item',code)
            store=item_bookstore(item)
            if store not in by_store: raise ValueError('Librería desconocida: '+str(store))
            session=by_store[store];medusa=session['api']
            payload=snapshot(item,session['location'])
            ensure_book(directus,payload['isbn'])
            relay = relays.get(store)
            result=send_inventory_snapshot(medusa,relay,store,'standard',payload)
            if result['result']['status']=='error': raise RuntimeError('Medusa rechazó reconciliación de '+code)
            local=local_snapshot(item,session['locations'])
            if local:
                local_result=send_inventory_snapshot(medusa,relay,store,'local',local)
                if local_result['result']['status']=='error': raise RuntimeError('Medusa rechazó variante local de '+code)
            acknowledge_item(scope,code,ordered_store)
        except Exception as error:
            # Log the original failure before an expired lock can mask it on exit.
            print(json.dumps({'status':'commerce_item_error','item_code':code,'processed':processed-1,'total':len(codes),'type':type(error).__name__,'message':str(error)[:240]}),flush=True)
            raise
        if processed%50==0 or processed==len(codes):
            print(json.dumps({'status':'commerce_progress','processed':processed,'total':len(codes),'item_code':code}),flush=True)
    # A finished pass starts again from the beginning on the next poll, including
    # newly added/changed items before the cursor. Absent rows never erase stock.
    frappe.db.set_global(CHECKPOINT_KEY,None)
    frappe.db.commit()
    return order_failures


def run_cycle():
    with frappe.cache.lock('bookstore-commerce-worker',timeout=900,blocking_timeout=1) as lease:
        return cycle(heartbeat=lease.reacquire)


if __name__=='__main__':
    os.chdir('/home/frappe/frappe-bench/sites')
    while True:
        try:
            frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
            failures=run_cycle()
            print(json.dumps({'status':'partial' if failures else 'ok','order_failures':failures,'at':datetime.now().isoformat()}),flush=True)
        except Exception as error:
            if frappe.db: frappe.db.rollback()
            print(json.dumps({'status':'error','type':type(error).__name__,'message':str(error)[:240]}),flush=True)
        finally: frappe.destroy()
        if '--once' in __import__('sys').argv: break
        time.sleep(int(os.environ.get('COMMERCE_POLL_SECONDS','30')))

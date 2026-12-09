import hashlib
import json
import frappe
from .parser import parse
from . import costs, catalog
from .bookstores import import_bookstore, catalog_sku, offer_key

ROLES = {'Stock Manager','Purchase Manager','System Manager'}

def authorize():
    if frappe.session.user=='Guest' or not ROLES.intersection(frappe.get_roles()):
        frappe.throw('Se requiere el rol de compras o inventario.',frappe.PermissionError)

def get_import(name):
    authorize()
    doc=frappe.get_doc('Celesa Import',name)
    doc.check_permission('write')
    return doc

def read_source(doc):
    if not doc.source_file or not doc.source_file.lower().endswith('.csv'):
        frappe.throw('Adjunta un archivo CSV de Celesa.')
    files=frappe.get_all('File',filters={'file_url':doc.source_file,'attached_to_doctype':'Celesa Import','attached_to_name':doc.name},pluck='name')
    if not files:frappe.throw('El archivo debe estar adjunto a esta importación.')
    file=frappe.get_doc('File',files[0]);file.check_permission('read')
    data=file.get_content()
    if isinstance(data,str):data=data.encode('utf-8')
    try:return parse(data)
    except (ValueError,UnicodeError) as exc:frappe.throw(str(exc))

def find_item(isbn,store='literaria'):
    if store=='filosofica':
        names=set(frappe.get_all('Item',filters={'custom_bookstore_id':store,'custom_store_isbn':isbn},pluck='name'))
    else:
        names=set(frappe.get_all('Item',filters={'custom_commerce_isbn':isbn},pluck='name'))
        names.update(frappe.get_all('Item Barcode',filters={'barcode':isbn},pluck='parent'))
        if frappe.db.exists('Item',isbn):names.add(isbn)
        names={name for name in names if (frappe.db.get_value('Item',name,'custom_bookstore_id') or 'literaria')=='literaria'}
    if len(names)>1:frappe.throw('Más de un artículo coincide con ISBN '+isbn+' en '+store)
    return next(iter(names),None)

def preview_rows(result,store='literaria'):
    result['bookstore_id']=store
    for row in result['rows']:
        code=find_item(row['isbn'],store)
        row['action']='Actualizar oferta' if code else 'Crear libro y oferta'
        row['item_code']=code
        if code and frappe.db.get_value('Item',code,'disabled'):
            row['warnings'].append('Artículo desactivado: se actualizará la oferta sin reactivar el libro')
    return result

@frappe.whitelist(methods=['POST'])
def analyze(name):
    doc=get_import(name)
    if doc.status in ('En cola','Importando','Importado'):frappe.throw('Crea otra importación para analizar un archivo nuevo.')
    result=catalog.plan(doc,costs.plan(doc,preview_rows(read_source(doc),import_bookstore(doc))))
    doc.update({'file_hash':result['sha256'],'cost_review_hash':result['cost_review_hash'],'catalog_review_hash':result['catalog_review_hash'],'status':'Revisado','valid_rows':result['valid_count'],'error_rows':result['error_count'],'preview_json':json.dumps(result,ensure_ascii=False,default=str),'result_json':None})
    doc.save();return {'valid_rows':result['valid_count'],'error_rows':result['error_count']}

@frappe.whitelist(methods=['POST'])
def apply_import(name):
    doc=get_import(name)
    if doc.status=='Importado':return {'status':'Importado'}
    if doc.status in ('En cola','Importando'):return {'status':doc.status}
    if doc.status!='Revisado':frappe.throw('Primero analiza el archivo.')
    result=read_source(doc)
    if result['sha256']!=doc.file_hash:frappe.throw('El archivo cambió. Analízalo de nuevo.')
    if result['error_count']:frappe.throw('Corrige las filas con errores y vuelve a analizar. No se ha importado ninguna fila.')
    validate_cost_review(doc,result)
    validate_catalog_review(doc,result)
    doc.db_set('status','En cola')
    frappe.enqueue('bookstore_imports.api.run_import',queue='long',timeout=1800,enqueue_after_commit=True,name=doc.name,user=frappe.session.user)
    return {'status':'En cola'}

def apply_rows(doc,result):
    result=catalog.plan(doc,costs.plan(doc,preview_rows(result,import_bookstore(doc))))
    # One transaction for the complete file. Native documents preserve permission checks.
    if not frappe.db.exists('Supplier','Celesa'):
        frappe.get_doc({'doctype':'Supplier','supplier_name':'Celesa','supplier_type':'Company','supplier_group':'All Supplier Groups','default_currency':'EUR','country':'Spain'}).insert()
    if not frappe.db.exists('Price List','Celesa EUR'):
        frappe.get_doc({'doctype':'Price List','price_list_name':'Celesa EUR','currency':'EUR','buying':1,'selling':0,'enabled':1}).insert()
    else:
        pl=frappe.get_doc('Price List','Celesa EUR')
        if pl.currency!='EUR' or not pl.buying or pl.selling:frappe.throw('La lista Celesa EUR debe ser exclusivamente de compra en EUR.')
    if not frappe.db.exists('Item Group','Libros'):
        frappe.get_doc({'doctype':'Item Group','item_group_name':'Libros','parent_item_group':'All Item Groups'}).insert()
    counts={'created_items':0,'updated_offers':0,'rows':len(result['rows']),'stock_changes':0,'published':0,'offer_costs_updated':0,'item_costs_updated':0}
    store=import_bookstore(doc)
    for row in result['rows']:
        code=find_item(row['isbn'],store)
        if code:item=frappe.get_doc('Item',code)
        else:
            item=frappe.get_doc({'doctype':'Item','item_code':catalog_sku(row['isbn'],store),'custom_bookstore_id':store,'custom_book_condition':'new','item_name':row['title'],'item_group':'Libros','stock_uom':'Nos','is_stock_item':1,'is_purchase_item':1,'is_sales_item':1,'custom_commerce_isbn':row['isbn'] if store=='literaria' else None,'custom_store_isbn':row['isbn'] if store=='filosofica' else None,'custom_commerce_enabled':0,'custom_daily_import_price':0,'custom_commerce_mode':'on_demand'})
            counts['created_items']+=1
        supplier_row=next((x for x in item.get('supplier_items',[]) if x.supplier=='Celesa'),None)
        if supplier_row:
            if row['reference']:supplier_row.supplier_part_no=row['reference']
        else:item.append('supplier_items',{'supplier':'Celesa','supplier_part_no':row['reference']})
        item.save()
        offer_name=offer_key(row['isbn'],store)
        offer=frappe.get_doc('Book Supplier Offer',offer_name) if frappe.db.exists('Book Supplier Offer',offer_name) else frappe.new_doc('Book Supplier Offer')
        costs.apply_row(doc,row,item,offer)
        catalog.configure_item(doc,row,item)
        item.save()
        if row.get('write_item_costs'):counts['item_costs_updated']+=1
        if row.get('write_offer_costs'):counts['offer_costs_updated']+=1
        offer.update({'directus_pending_checked':0,'directus_pending_status':'Pendiente de envío','offer_key':offer_name,'bookstore_id':store,'supplier':'Celesa','item_code':item.name,'isbn':row['isbn'],'currency':'EUR','net_price':row['net_eur'],'retail_ex_vat':row['retail_ex_vat_eur'],'supplier_reference':row['reference'],'publisher':row['source'].get('EDITORIAL',''),'publisher_key':catalog.publisher_key(row['source'].get('EDITORIAL','')),'availability':'Disponible' if (doc.get('complete_catalog') or doc.get('included_available')) else offer.get('availability') or 'Desconocida','availability_import':doc.name if doc.get('complete_catalog') else offer.get('availability_import'),'last_import':doc.name,'source_line':row['line'],'source_metadata':json.dumps(row['source'],ensure_ascii=False),'observed_at':frappe.utils.now()});offer.save()
        prices=frappe.get_all('Item Price',filters={'item_code':item.name,'price_list':'Celesa EUR','supplier':'Celesa','uom':'Nos'},pluck='name')
        if len(prices)>1:frappe.throw('Hay precios de compra duplicados para '+row['isbn'])
        price=frappe.get_doc('Item Price',prices[0]) if prices else frappe.new_doc('Item Price')
        price.update({'item_code':item.name,'price_list':'Celesa EUR','supplier':'Celesa','uom':'Nos','price_list_rate':row['net_eur'],'note':'PRECIO NETO del catálogo Celesa; sin existencias ni plazo confirmados.'});price.save()
        counts['updated_offers']+=1
    counts['withdrawn_offers']=catalog.withdraw(doc,result)
    return counts

def run_import(name,user):
    frappe.set_user(user)
    with frappe.cache.lock('celesa-import-write',timeout=1900,blocking_timeout=5):
        doc=get_import(name)
        if doc.status=='Importado':return
        try:
            if doc.status!='En cola':frappe.throw('La importación no está en cola.')
            result=read_source(doc)
            if result['sha256']!=doc.file_hash or result['error_count']:frappe.throw('El archivo cambió o tiene errores; analiza de nuevo.')
            validate_cost_review(doc,result)
            validate_catalog_review(doc,result)
            doc.db_set('status','Importando')
            counts=apply_rows(doc,result)
            doc.update({'status':'Importado','result_json':json.dumps(counts),'imported_at':frappe.utils.now()});doc.save()
            frappe.db.commit()
        except Exception:
            frappe.db.rollback()
            frappe.log_error(title='Importación Celesa '+name)
            frappe.db.set_value('Celesa Import',name,{'status':'Error','result_json':json.dumps({'error':'No se aplicaron cambios. Revisa el registro de errores y vuelve a analizar.'})})
            frappe.db.commit()
            raise


def validate_cost_review(doc,result):
    reviewed=costs.plan(doc,preview_rows(result,import_bookstore(doc)))
    if reviewed['cost_review_hash']!=doc.get('cost_review_hash'):
        frappe.throw('Los costos o los libros cambiaron desde la revisión. Analiza de nuevo.')
    return reviewed

@frappe.whitelist(methods=['POST'])
def analyze_costs(name):
    doc=get_import(name)
    if doc.status!='Importado':frappe.throw('Para una carga nueva utiliza Analizar archivo.')
    result=read_source(doc)
    if result['sha256']!=doc.file_hash or result['error_count']:frappe.throw('El archivo original cambió o tiene errores.')
    result=costs.plan(doc,preview_rows(result,import_bookstore(doc)))
    doc.update({'cost_review_hash':result['cost_review_hash'],'preview_json':json.dumps(result,ensure_ascii=False,default=str)})
    doc.save()
    return {'rows':len(result['rows'])}

@frappe.whitelist(methods=['POST'])
def apply_import_costs(name):
    with frappe.cache.lock('celesa-import-write',timeout=1900,blocking_timeout=5):
        doc=get_import(name)
        if doc.status!='Importado':frappe.throw('La carga debe estar importada.')
        if not doc.get('apply_costs'):frappe.throw('Confirma explícitamente los costos antes de aplicarlos.')
        result=read_source(doc)
        if result['sha256']!=doc.file_hash or result['error_count']:frappe.throw('El archivo original cambió o tiene errores.')
        result=validate_cost_review(doc,result)
        counts={'offer_costs_updated':0,'item_costs_updated':0,'rows':len(result['rows']),'stock_changes':0,'published':0}
        for row in result['rows']:
            if not row['write_offer_costs']:continue
            if not row['item_code'] or not frappe.db.exists('Book Supplier Offer',offer_key(row['isbn'],import_bookstore(doc))):
                frappe.throw('Falta el libro o la oferta para '+row['isbn']+'. No se aplicaron cambios.')
            item=frappe.get_doc('Item',row['item_code'])
            offer=frappe.get_doc('Book Supplier Offer',offer_key(row['isbn'],import_bookstore(doc)))
            costs.apply_row(doc,row,item,offer)
            offer.save();counts['offer_costs_updated']+=1
            if row['write_item_costs']:item.save();counts['item_costs_updated']+=1
        doc.update({'cost_result':json.dumps(counts),'cost_review_hash':None})
        doc.save()
        return counts


def validate_catalog_review(doc,result):
    reviewed=catalog.plan(doc,result)
    if reviewed['catalog_review_hash']!=doc.get('catalog_review_hash'):
        frappe.throw('El catálogo o la disponibilidad cambió desde la revisión. Analiza de nuevo.')

"""A complete supplier catalogue is scoped to one explicitly named publisher."""
import hashlib
import json
import unicodedata
import frappe
from .bookstores import import_bookstore, enforce_publisher_bookstores


def publisher_key(value):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFKD',value or '') if not unicodedata.combining(c)).upper().split())


def plan(doc,result):
    complete=bool(doc.get('complete_catalog'))
    publisher=publisher_key(doc.get('catalog_publisher'))
    if complete and not publisher and result['rows'] and not result['error_count']:
        publishers={publisher_key(r['source'].get('EDITORIAL')) for r in result['rows']}
        if len(publishers)==1:
            publisher=publishers.pop()
            from .publishers import ensure_publisher
            doc.catalog_publisher=ensure_publisher(publisher)
    # Checked on analysis, review and the queued import, also for files without a selected publisher.
    enforce_publisher_bookstores([publisher,*(publisher_key(r['source'].get('EDITORIAL')) for r in result['rows'])],import_bookstore(doc))
    activate=bool(doc.get('activate_commerce'))
    settings={'bookstore_id':import_bookstore(doc),'complete':complete,'included_available':bool(doc.get('included_available')),'publisher':publisher,'activate':activate,
              'use_catalog_pvp':bool(doc.get('use_catalog_pvp')),'lead_days':int(doc.get('lead_days') or 0)}
    missing=[];offers=[]
    if activate and (not (complete or settings['included_available']) or not settings['use_catalog_pvp'] or not doc.get('apply_costs') or settings['lead_days']<=0):
        frappe.throw('Para activar la venta confirma disponibilidad de las filas, PVP sin IVA, costos de importación y plazo positivo.')
    if complete:
        if not publisher:frappe.throw('Indica la editorial del catálogo completo.')
        if result['error_count']:frappe.throw('Un catálogo completo no admite filas con errores. No se retiró ninguna oferta.')
        if not result['rows']:frappe.throw('El catálogo está vacío. No se retiró ninguna oferta; usa una carga válida de la editorial.')
        if any(publisher_key(r['source'].get('EDITORIAL'))!=publisher for r in result['rows']):
            frappe.throw('Todas las filas deben pertenecer a la editorial indicada. Divide los archivos por editorial.')
        offers=frappe.get_all('Book Supplier Offer',filters={'supplier':'Celesa','publisher_key':publisher,'bookstore_id':settings['bookstore_id']},fields=['name','isbn','item_code','availability'],order_by='name')
        present={r['isbn'] for r in result['rows']}
        missing=[dict(o) for o in offers if o.isbn not in present and o.availability!='No disponible']
    result['catalog']={**settings,'missing':missing,'missing_count':len(missing),'included_count':len(result['rows'])}
    result['catalog_review_hash']=hashlib.sha256(json.dumps([result['sha256'],settings,[dict(o) for o in offers]],sort_keys=True,default=str).encode()).hexdigest()
    return result


def configure_item(doc,row,item):
    # Never switch the price source or selling mode of an existing multi-source book.
    eligible=item.custom_commerce_mode=='on_demand' and item.custom_commerce_supplier in (None,'','Celesa')
    if doc.get('activate_commerce') and eligible:
        if not item.get('custom_import_costs_confirmed'):
            frappe.throw('Faltan costos de importación confirmados para '+row['isbn'])
        item.update({'custom_commerce_supplier':'Celesa','custom_commerce_lead_days':int(doc.lead_days),
            'custom_pvp_eur':float(row['retail_ex_vat_eur']),'custom_daily_import_price':1,'custom_commerce_enabled':1})


def withdraw(doc,result):
    for row in result['catalog']['missing']:
        offer=frappe.get_doc('Book Supplier Offer',row['name'])
        offer.update({'availability':'No disponible','availability_import':doc.name,'observed_at':frappe.utils.now()})
        offer.save()
    return len(result['catalog']['missing'])

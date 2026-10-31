"""Durable supplier-offer outbox: send only missing ISBNs to Directus."""
import json
from urllib.parse import urlencode
from commerce_policy import isbn13


def lookup(api,collection,isbns):
    if not isbns:return {}
    query=urlencode({'filter':json.dumps({'isbn13':{'_in':list(isbns)}}),'fields':'id,isbn13,title' if collection=='books' else 'id,isbn13','limit':-1})
    return {r['isbn13']:r for r in api.call('/items/'+collection+'?'+query)['data']}


def ensure_pending(api,offers):
    # ISBN, not supplier or batch, identifies a pending book.
    rows={}
    for offer in offers:
        isbn=isbn13(offer['isbn'])
        source=json.loads(offer.get('source_metadata') or '{}')
        rows.setdefault(isbn,{'isbn13':isbn,'publisher':str(source.get('EDITORIAL') or '').strip(),
            'source_title':str(source.get('DESCRIPCION') or '').strip(),'source_metadata':source,'supplier':offer['supplier'],'erp_item_code':offer['item_code'],'erp_import':offer.get('last_import')})
    loaded=lookup(api,'books',rows)
    pending=lookup(api,'pending_books',rows)
    loaded={k:v for k,v in loaded.items() if str(v.get('title') or '').strip()}
    missing=[v for k,v in rows.items() if k not in loaded and k not in pending]
    if missing:
        # A unique ISBN constraint handles races. On an uncertain response the next
        # cycle re-reads both collections before attempting any write again.
        api.call('/items/pending_books','POST',missing)
    return {isbn:('Ya existe en catálogo' if isbn in loaded else 'Pendiente en Directus') for isbn in rows}


def sync_pending(api,limit=100):
    import frappe
    if not frappe.db.exists('DocType','Book Supplier Offer') or not frappe.get_meta('Book Supplier Offer').has_field('directus_pending_checked'):
        return 0
    offers=frappe.get_all('Book Supplier Offer',filters={'directus_pending_checked':0},
        fields=['name','isbn','supplier','item_code','last_import','source_metadata'],order_by='modified asc',limit=limit)
    if not offers:return 0
    results=ensure_pending(api,offers)
    for offer in offers:
        frappe.db.set_value('Book Supplier Offer',offer.name,{'directus_pending_checked':1,'directus_pending_status':results[isbn13(offer.isbn)]},update_modified=False)
    frappe.db.commit()
    return len(offers)

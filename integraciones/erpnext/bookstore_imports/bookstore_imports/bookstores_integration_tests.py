"""Native ERPNext checks for destination-scoped imports. Local quality only."""
import json, os, time
import frappe
from .parser import HEADERS, parse
from .api import apply_rows, find_item
from .bookstores import offer_key, validate_stock_load
from . import catalog, costs

def run():
    if os.environ.get('ERP_COMPANY')!='Pruebas Integracion Libreria':
        raise RuntimeError('Estas pruebas solo admiten el entorno Docker quality.')
    frappe.set_user('Administrator')
    prefix='979'+str(int(time.time()*1000)%1000000000).zfill(9)
    def isbn_for(n):
        raw=str(int(prefix)+n)
        return raw+str((-sum(int(c)*(1 if i%2==0 else 3) for i,c in enumerate(raw)))%10)
    isbns=[isbn_for(0),isbn_for(1)]
    def csv_for(ids):
        return (';'.join(HEADERS)+';\n'+''.join(i+';LIBRO CONTRATO LIBRERIAS;AUTOR;EDITORIAL CONTRATO LIBRERIAS;10,00;20,00;;;;01-01-2020;;100;Bolsillo;\n' for i in ids)).encode()
    try:
        docs={}
        for store,amount in [('literaria',2),('filosofica',7)]:
            doc=frappe.get_doc({'doctype':'Celesa Import','source_file':'/private/files/store-contract.csv',
                'bookstore_id':store,'complete_catalog':0,'apply_costs':1,'default_import_eur':amount,'default_import_cop':0}).insert()
            docs[store]=doc
            result=apply_rows(doc,parse(csv_for(isbns)))
            assert result['created_items']==2 and result['stock_changes']==0
            assert apply_rows(doc,parse(csv_for(isbns)))['created_items']==0
        legacy=frappe.get_doc('Item',find_item(isbns[0],'literaria'))
        philosophy=frappe.get_doc('Item',find_item(isbns[0],'filosofica'))
        assert legacy.name!=philosophy.name
        assert legacy.custom_commerce_isbn==isbns[0] and not philosophy.custom_commerce_isbn
        assert philosophy.custom_store_isbn==isbns[0] and philosophy.custom_store_sku=='filosofica-'+isbns[0]
        assert legacy.custom_import_eur==2 and philosophy.custom_import_eur==7
        for store,amount in [('literaria',2),('filosofica',7)]:
            offer=frappe.get_doc('Book Supplier Offer',offer_key(isbns[0],store))
            assert offer.bookstore_id==store and offer.import_eur==amount
        bad=frappe.get_doc({'doctype':'Stock Entry','custom_bookstore_id':'literaria','items':[{'item_code':philosophy.name}]})
        try:
            validate_stock_load(bad)
            raise AssertionError('Se aceptaron artículos de otra librería')
        except frappe.ValidationError as error:assert 'pertenece' in str(error)
        bad.custom_bookstore_id='filosofica';validate_stock_load(bad)
        selected=docs['filosofica'];selected.complete_catalog=1
        apply_rows(selected,parse(csv_for([isbns[1]])))
        assert frappe.db.get_value('Book Supplier Offer',offer_key(isbns[0],'filosofica'),'availability')=='No disponible'
        assert frappe.db.get_value('Book Supplier Offer',offer_key(isbns[0],'literaria'),'availability')!='No disponible'
        # The destination is part of the review, even for the same CSV.
        def review(store):
            doc=docs[store]
            return costs.plan(doc,parse(csv_for(isbns)))['cost_review_hash']
        assert review('literaria')!=review('filosofica')
        print(json.dumps({'passed':['same_isbn_different_items','per_store_costs','per_store_offers','idempotent_import','stock_load_owner','scoped_catalog_withdrawal','destination_review_hash']}))
    finally:frappe.db.rollback()

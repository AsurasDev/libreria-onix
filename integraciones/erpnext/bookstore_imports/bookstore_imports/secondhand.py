"""Secondhand copy fields and validation; bibliographic ISBN remains separate from SKU."""
import hashlib
import frappe
from .bookstores import bookstore, catalog_sku
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

STORE = 'segundazo-libros'

def install():
    if not frappe.db.exists('DocType', 'Book Copy Image'):
        frappe.get_doc({'doctype':'DocType','name':'Book Copy Image','module':'Stock',
            'custom':1,'istable':1,'fields':[{'fieldname':'image','fieldtype':'Attach Image','label':'Fotografía del ejemplar','reqd':1,'in_list_view':1}]}).insert(ignore_permissions=True)
    specs=[
        ('custom_bookstore_id','Librería','Select',{'options':'literaria\nfilosofica\nsegundazo-libros','default':'literaria','in_list_view':1,'in_standard_filter':1}),
        ('custom_book_condition','Tipo de libro','Select',{'options':'new\nused','default':'new'}),
        ('custom_store_isbn','ISBN bibliográfico de la librería','Data',{}),
        ('custom_store_sku','SKU de la librería','Data',{'unique':1,'read_only':1}),
        ('custom_copy_sku','SKU del ejemplar','Data',{'unique':1,'read_only':1}),
        ('custom_copy_isbn','ISBN del ejemplar usado','Data',{}),
        ('custom_condition_description','Condición del ejemplar','Small Text',{}),
        ('custom_copy_cover','Portada del ejemplar','Attach Image',{}),
        ('custom_copy_images','Otras fotografías del ejemplar','Table',{'options':'Book Copy Image'}),
    ]
    previous='item_name'; fields=[]
    for name,label,kind,extra in specs:
        fields.append(dict(fieldname=name,label=label,fieldtype=kind,insert_after=previous,**extra));previous=name
    create_custom_fields({'Item':fields, **{doctype:[dict(fieldname='custom_bookstore_id',label='Librería de destino',fieldtype='Select',options='literaria\nfilosofica\nsegundazo-libros',default='literaria',reqd=1,in_list_view=1,insert_after=after)] for doctype,after in [('Stock Entry','stock_entry_type'),('Stock Reconciliation','purpose')]}},update=True)

def validate(doc,method=None):
    try: store=bookstore(doc.get('custom_bookstore_id'))
    except ValueError as error:frappe.throw(str(error))
    used=doc.get('custom_book_condition')=='used' or doc.get('custom_bookstore_id')==STORE
    old=doc.get_doc_before_save()
    defaults={'custom_bookstore_id':'literaria','custom_book_condition':'new'}
    if old and old.get('custom_commerce_enabled') and any((old.get(k) or defaults.get(k))!=(doc.get(k) or defaults.get(k)) for k in ['custom_bookstore_id','custom_book_condition','custom_copy_isbn','custom_copy_sku','custom_store_isbn','custom_store_sku']):
        frappe.throw('La librería e identidad de un ejemplar integrado son inmutables. Crea otro artículo.')
    if not used:
        if doc.get('custom_book_condition') not in (None,'','new'):frappe.throw('Tipo de libro inválido.')
        if store=='filosofica':
            if doc.get('custom_commerce_isbn'):frappe.throw('En Filosófica usa ISBN bibliográfico de la librería; el ISBN ecommerce está reservado a Literaria.')
            isbn=str(doc.get('custom_store_isbn') or '')
            if len(isbn)!=13 or not isbn.isascii() or not isbn.isdigit() or sum(int(c)*(1 if i%2==0 else 3) for i,c in enumerate(isbn))%10:frappe.throw('Filosófica requiere un ISBN-13 válido.')
            doc.custom_store_sku=catalog_sku(isbn,store)
        return
    if doc.get('custom_book_condition')!='used' or doc.get('custom_bookstore_id')!=STORE:
        frappe.throw('Segundazo requiere librería segundazo-libros y tipo used.')
    if doc.get('custom_commerce_isbn'):
        frappe.throw('Para usados registra el ISBN en ISBN del ejemplar usado; el ISBN ecommerce se reserva para Literaria.')
    if not doc.get('custom_copy_sku'):
        doc.custom_copy_sku='segundazo-'+hashlib.sha256(doc.name.encode()).hexdigest()[:24]
    if doc.get('custom_daily_import_price'):
        frappe.throw('Los usados requieren precio COP propio aprobado; desactiva el precio diario de importación.')
    if doc.get('custom_commerce_enabled'):
        isbn=str(doc.get('custom_copy_isbn') or '')
        if len(isbn)!=13 or not isbn.isascii() or not isbn.isdigit() or sum(int(c)*(1 if i%2==0 else 3) for i,c in enumerate(isbn))%10:
            frappe.throw('El ejemplar requiere un ISBN-13 válido.')
        if not str(doc.get('custom_condition_description') or '').strip() or not doc.get('custom_copy_cover'):
            frappe.throw('Completa condición y portada antes de sincronizar el ejemplar.')
        if doc.get('custom_commerce_mode')!='stock':frappe.throw('Un usado solo admite disponibilidad stock.')
        images(doc)

def images(doc):
    from urllib.parse import urljoin
    urls=[doc.get('custom_copy_cover')]+[row.image for row in doc.get('custom_copy_images') or []]
    result=[]
    for url in filter(None,urls):
        files=frappe.get_all('File',filters={'file_url':url,'attached_to_doctype':'Item','attached_to_name':doc.name,'is_private':0},fields=['name'],limit=1)
        if not files:frappe.throw('Cada fotografía debe cargarse como archivo público adjunto a este artículo.')
        result.append({'file_id':files[0].name,'url':urljoin(frappe.utils.get_url()+'/',url)})
    return result

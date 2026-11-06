"""Store-scoped inventory identities; bibliography continues to use shared ISBNs."""
STORES=('literaria','filosofica','segundazo-libros')
NEW_STORES=('literaria','filosofica')

def bookstore(value=None):
    value=value or 'literaria'
    if value not in STORES:raise ValueError('Librería no reconocida: '+str(value))
    return value

def import_bookstore(doc):
    value=bookstore(doc.get('bookstore_id'))
    if value not in NEW_STORES:raise ValueError('Las cargas de catálogo nuevo admiten Literaria o Filosófica. Segundazo se registra por ejemplar, con fotos y condición.')
    return value

def catalog_sku(isbn,store='literaria'):
    store=bookstore(store)
    if store not in NEW_STORES:raise ValueError('Segundazo requiere identidad por ejemplar.')
    return isbn if store=='literaria' else store+'-'+isbn

def offer_key(isbn,store='literaria'):
    return 'CELESA-'+catalog_sku(isbn,store)

def validate_import(doc,method=None):
    import frappe
    try: destination=import_bookstore(doc)
    except ValueError as error:frappe.throw(str(error))
    old=doc.get_doc_before_save()
    if old and old.get('status') in ('En cola','Importando','Importado') and (old.get('bookstore_id') or 'literaria')!=destination:
        frappe.throw('La librería de una carga en cola o importada no se puede cambiar. Crea otra carga para otra librería.')

def validate_stock_load(doc,method=None):
    import frappe
    try: destination=bookstore(doc.get('custom_bookstore_id'))
    except ValueError as error:frappe.throw(str(error))
    for row in doc.get('items') or []:
        if not row.get('item_code'):continue
        owner=frappe.db.get_value('Item',row.item_code,'custom_bookstore_id') or 'literaria'
        if owner!=destination:
            frappe.throw('El artículo '+row.item_code+' pertenece a '+owner+' y esta carga es para '+destination+'. Divide la carga por librería.')

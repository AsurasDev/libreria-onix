"""Reviewed local inventory snapshots through native ERPNext reconciliation."""
import csv
import hashlib
import json
import frappe
from .api import authorize, find_item
from .local_inventory_parser import parse_local_inventory, TEMPLATE
from .local_inventory_policy import applying, validate_transition

DOCTYPE = 'Local Inventory Import'

def document(name):
    authorize()
    doc = frappe.get_doc(DOCTYPE, name)
    doc.check_permission('write')
    return doc

def source(doc):
    files = frappe.get_all('File', filters={'file_url': doc.source_file,
        'attached_to_doctype': DOCTYPE, 'attached_to_name': doc.name}, pluck='name')
    if len(files) != 1 or not str(doc.source_file or '').lower().endswith('.csv'):
        frappe.throw('Adjunta un único archivo CSV a esta carga.')
    file = frappe.get_doc('File', files[0]); file.check_permission('read')
    content = file.get_content()
    try:
        return parse_local_inventory(content.encode('utf-8') if isinstance(content, str) else content)
    except (ValueError, UnicodeError, csv.Error) as error:
        frappe.throw(str(error))

def plan(doc):
    warehouse = frappe.get_doc('Warehouse', doc.warehouse)
    warehouse.check_permission('read')
    if warehouse.is_group or warehouse.disabled or warehouse.company != doc.company:
        frappe.throw('Selecciona una bodega activa de la empresa indicada.')
    result = source(doc)
    for row in result['rows']:
        if row['errors']: continue
        code = find_item(row['isbn'], 'literaria')
        if not code:
            row['errors'].append('Primero crea el libro en el catálogo; no se inventan metadatos.')
            continue
        item = frappe.get_doc('Item', code); item.check_permission('write')
        if item.disabled or not item.is_stock_item or item.get('custom_book_condition') == 'used':
            row['errors'].append('Se requiere un libro nuevo activo con control de existencias.')
            continue
        if item.get('custom_local_inventory_import') and not item.get('custom_local_delivery_baseline_set'):
            row['errors'].append('Falta base inicial de entregas locales; requiere conciliación explícita.')
        if item.get('custom_local_inventory_warehouse') and item.custom_local_inventory_warehouse != doc.warehouse:
            row['errors'].append('El libro ya tiene bodega local configurada; requiere traslado explícito, no otra carga.')
        bins = frappe.get_all('Bin', filters={'item_code': code, 'warehouse': doc.warehouse},
            fields=['actual_qty', 'valuation_rate', 'reserved_qty', 'reserved_stock'])
        stock = bins[0] if bins else frappe._dict(actual_qty=0, valuation_rate=0, reserved_qty=0, reserved_stock=0)
        reserved = max(float(stock.reserved_qty or 0), float(stock.reserved_stock or 0))
        if frappe.db.exists('Stock Reservation Entry', {'item_code': code, 'warehouse': doc.warehouse, 'docstatus': 1}):
            row['errors'].append('Hay reservas activas; concilia tras resolverlas para no sobrescribir stock comprometido.')
        elif row['quantity'] < reserved:
            row['errors'].append('La cantidad es menor que las reservas de la bodega.')
        valuation = float(stock.valuation_rate or item.get('valuation_rate') or 0)
        if row['quantity'] > 0 and valuation <= 0:
            row['errors'].append('Falta costo de valoración ERP. Regístralo antes; el precio de venta no es costo.')
        row.update(item_code=code, current_quantity=float(stock.actual_qty or 0), valuation_rate=valuation)
    result.update(company=doc.company, warehouse=doc.warehouse)
    result['valid_count'] = sum(not row['errors'] for row in result['rows'])
    result['error_count'] = sum(bool(row['errors']) for row in result['rows'])
    result['review_hash'] = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result

@frappe.whitelist(methods=['POST'])
def analyze(name):
    doc = document(name)
    if doc.status == 'Importado': frappe.throw('La carga ya está aplicada. Crea otra para cambiar existencias.')
    result = plan(doc)
    doc.update({'status': 'Revisado', 'preview_json': json.dumps(result, ensure_ascii=False),
        'review_hash': result['review_hash'], 'valid_rows': result['valid_count'], 'error_rows': result['error_count']})
    with applying('review'): doc.save()
    return result

@frappe.whitelist(methods=['POST'])
def apply_import(name):
    from frappe.exceptions import QueryDeadlockError
    for attempt in range(3):
        try:
            return _apply_import(name)
        except QueryDeadlockError:
            frappe.db.rollback()
            if attempt == 2:
                raise

def _apply_import(name):
    # DB row lock spans the native reconciliation and document save transaction.
    authorize()
    frappe.db.sql('SELECT name FROM `tabLocal Inventory Import` WHERE name=%s FOR UPDATE', (name,))
    doc = document(name)
    if doc.status == 'Importado': return {'status': 'Importado', 'reconciliation': doc.reconciliation}
    if doc.status != 'Revisado': frappe.throw('Primero revisa el archivo.')
    frappe.db.sql('SELECT name FROM `tabWarehouse` WHERE name=%s FOR UPDATE', (doc.warehouse,))
    result = plan(doc)
    if result['error_count']: frappe.throw('Corrige todas las filas antes de aplicar. No se aplicó ninguna.')
    if result['review_hash'] != doc.review_hash:
        frappe.throw('El archivo, bodega o existencias cambiaron. Revisa de nuevo.')
    from erpnext.stock.doctype.stock_reconciliation.stock_reconciliation import get_difference_account
    purpose = 'Stock Reconciliation' if frappe.db.exists('Stock Ledger Entry') else 'Opening Stock'
    reconciliation = frappe.get_doc({'doctype': 'Stock Reconciliation', 'company': doc.company,
        'purpose': purpose, 'expense_account': get_difference_account(purpose, doc.company),
        'custom_bookstore_id': 'literaria',
        'items': [{'item_code': row['item_code'], 'warehouse': doc.warehouse,
                   'qty': row['quantity'], 'valuation_rate': row['valuation_rate']}
                  for row in result['rows']]})
    reconciliation.insert(); reconciliation.submit()
    for row in result['rows']:
        item = frappe.get_doc('Item', row['item_code'])
        if not item.get('custom_local_inventory_import'):
            from .local_stock_ledger import delivered_total
            from .local_inventory_policy import acknowledged_deliveries
            baseline = delivered_total(item.name, doc.warehouse)
            acknowledged_deliveries(baseline, baseline)
            item.custom_local_delivery_baseline = baseline
            item.custom_local_delivery_baseline_set = 1
        item.update({'custom_local_price_cop': row['price_cop'], 'custom_local_inventory_import': doc.name,
                    'custom_local_inventory_warehouse': doc.warehouse})
        item.save()
    doc.update({'status': 'Importado', 'reconciliation': reconciliation.name,
               'imported_at': frappe.utils.now_datetime()})
    with applying('apply'): doc.save()
    return {'status': doc.status, 'reconciliation': doc.reconciliation}

@frappe.whitelist(methods=['GET'])
def template():
    authorize()
    frappe.local.response.filename = 'inventario-local.csv'
    frappe.local.response.filecontent = TEMPLATE
    frappe.local.response.type = 'download'


def validate(doc, method=None):
    old = doc.get_doc_before_save()
    try:
        validate_transition(doc.as_dict(), old.as_dict() if old else None)
    except ValueError as error:
        frappe.throw(str(error))

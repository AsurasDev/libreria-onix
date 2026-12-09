"""Automated Celesa reception; destination authority remains in ERPNext."""
import base64
import csv
import hashlib
import io
import json
import re
import time
import unicodedata
from contextlib import contextmanager


def publisher_key(value):
    return " ".join("".join(c for c in unicodedata.normalize("NFKD", value or "")
                            if not unicodedata.combining(c)).upper().split())

from .parser import HEADERS, MAX_BYTES, MAX_ROWS, parse
from .bookstores import NEW_STORES, catalog_sku


def decode_csv(encoded):
    if not isinstance(encoded, str) or len(encoded) > (MAX_BYTES * 4 // 3 + 8):
        raise ValueError('Máximo 10 MB por archivo')
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, TypeError) as error:
        raise ValueError('Archivo base64 inválido') from error
    if len(data) > MAX_BYTES:
        raise ValueError('Máximo 10 MB por archivo')
    return data


def partition_csv(data, identified_publishers):
    """Verify n8n's identification against all rows, including invalid ISBNs.

    Preserve the original separately. Derived publisher files retain original
    headers, order and text values; none of their omissions imply withdrawals.
    """
    if len(data) > MAX_BYTES:
        raise ValueError('Máximo 10 MB por archivo')
    try:
        text, encoding = data.decode('utf-8-sig'), 'utf-8'
    except UnicodeDecodeError:
        text, encoding = data.decode('cp1252'), 'cp1252'
    reader = csv.reader(io.StringIO(text, newline=''), delimiter=';', strict=True)
    header = next(reader, [])
    if header and header[-1] == '':
        header.pop()
    if [value.strip() for value in header] != HEADERS:
        raise ValueError('Columnas inesperadas de Celesa')
    groups = {}
    original_lines = {}
    count = 0
    isbn_publishers = {}
    for row in reader:
        original_line = reader.line_num
        if not any(value.strip() for value in row):
            continue
        if len(row) == len(HEADERS) + 1 and not row[-1].strip():
            row.pop()
        if len(row) != len(HEADERS):
            raise ValueError('Fila con columnas incompletas: ' + str(reader.line_num))
        key = publisher_key(row[HEADERS.index('EDITORIAL')])
        if not key:
            raise ValueError('Editorial vacía en fila ' + str(reader.line_num))
        isbn = re.sub(r'[\s-]','',row[HEADERS.index('EAN')])
        if isbn in isbn_publishers and isbn_publishers[isbn] != key:
            raise ValueError('Un ISBN aparece en editoriales distintas: ' + isbn)
        isbn_publishers[isbn] = key
        groups.setdefault(key, []).append(row)
        original_lines.setdefault(key, []).append(original_line)
        count += 1
        if count > MAX_ROWS:
            raise ValueError('Máximo 20.000 filas')
    if not groups:
        raise ValueError('El archivo no contiene libros')
    if not isinstance(identified_publishers, list) or not all(isinstance(p, str) for p in identified_publishers):
        raise ValueError('n8n debe identificar las editoriales del archivo')
    if set(groups) != {publisher_key(p) for p in identified_publishers}:
        raise ValueError('Las editoriales identificadas por n8n no coinciden con el CSV')
    result = {}
    for key, rows in groups.items():
        output = io.StringIO(newline='')
        writer = csv.writer(output, delimiter=';', lineterminator='\r\n')
        writer.writerow(header)
        writer.writerows(rows)
        content = output.getvalue().encode(encoding)
        analysis = parse(content)
        derived_reader = csv.reader(io.StringIO(output.getvalue(),newline=''),delimiter=';')
        next(derived_reader)
        line_map = {derived_reader.line_num:original for _,original in zip(derived_reader,original_lines[key])}
        for issue in analysis['issues']:
            issue['line'] = line_map[issue['line']]
        result[key] = {'content': content, 'analysis': analysis}
    return result


def destination_profiles(publisher):
    """No implicit store, and no secondhand copy fabricated from a supplier CSV."""
    profiles = publisher.get('destinations') or []
    stores = [row.get('bookstore_id') for row in profiles]
    if not stores:
        raise ValueError('La editorial no tiene librerías asociadas')
    if len(stores) != len(set(stores)) or any(store not in NEW_STORES for store in stores):
        raise ValueError('Destinos duplicados o incompatibles con catálogo nuevo')
    exclusive = publisher.get('exclusive_bookstore_id')
    if exclusive and stores != [exclusive]:
        raise ValueError('Los destinos contradicen la librería exclusiva')
    return profiles


def application_key(data, publisher, destination):
    return hashlib.sha256(json.dumps([hashlib.sha256(data).hexdigest(), publisher, destination],
                                     ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def receipt_document(name):
    import frappe
    from .api import authorize
    authorize()
    doc = frappe.get_doc('Celesa Receipt', name)
    doc.check_permission('write')
    return doc


@contextmanager
def plan_transaction():
    import frappe
    with frappe.cache.lock('celesa-intake-plan', timeout=300, blocking_timeout=30):
        # End any permission/read snapshot taken before waiting on Redis. Commit
        # before releasing it so the next request observes the completed plan.
        frappe.db.rollback()
        try:
            yield
            frappe.db.commit()
        except Exception:
            frappe.db.rollback()
            raise


def receipt_bytes(doc):
    import frappe
    if not isinstance(doc.source_file,str) or not doc.source_file.startswith('/private/files/'):
        raise ValueError('Adjunta el CSV original como archivo privado; no se descargan enlaces externos')
    files = frappe.get_all('File', filters={'file_url': doc.source_file,
        'attached_to_doctype': 'Celesa Receipt', 'attached_to_name': doc.name,'is_private':1}, pluck='name')
    # Frappe may register the same URL again when saving an Attach field.
    # All candidates belong to this receipt and address the same original bytes.
    if not files:
        raise ValueError('Adjunta el CSV original a esta recepción')
    file = frappe.get_doc('File', files[0])
    file.check_permission('read')
    if not file.file_name.lower().endswith('.csv'):
        raise ValueError('Se requiere un CSV')
    data = file.get_content(encodings=[])
    if isinstance(data, str):
        data = data.encode('utf-8')
    if len(data) > MAX_BYTES:
        raise ValueError('Máximo 10 MB por archivo')
    return data


def validate_receipt(doc, method=None):
    import frappe
    old = doc.get_doc_before_save()
    if old and old.source_hash and doc.source_file != old.source_file:
        frappe.throw('Crea otra recepción para otro archivo. Se conserva el original.')
    if not old:
        doc.update({'status':'Pendiente','source_hash':None,'attempts':0,'result_json':None,'last_error':None})
    if old:
        # These fields are only changed by the service using db_set, never by a form/API save.
        for key in ('status', 'source_hash', 'attempts', 'result_json', 'last_error'):
            if doc.get(key) != old.get(key):
                frappe.throw('El estado de recepción solo puede cambiar mediante el proceso automático.')


def queue_receipt(doc, method=None):
    import frappe
    if doc.source_file and doc.status == 'Pendiente':
        frappe.enqueue('bookstore_imports.celesa_intake.dispatch', name=doc.name,
                       queue='long', enqueue_after_commit=True, user=doc.owner)


def dispatch_pending():
    import frappe
    queued = 0
    for row in frappe.get_all('Celesa Receipt', filters={'status':['in',['Pendiente','Procesando','Aplicando','Aplicado']]},
                              fields=['name','owner','source_file','status','result_json'], limit_page_length=0, order_by='modified asc'):
        # Completed/empty receipts must not occupy the first page forever and
        # starve a later receipt after its initial dispatch was interrupted.
        if not row.source_file or verification_is_settled(row):
            continue
        if queued >= 20:
            break
        frappe.enqueue('bookstore_imports.celesa_intake.dispatch', name=row.name, user=row.owner, queue='long')
        queued += 1


def verification_is_settled(doc):
    previous = json.loads(doc.result_json or '{}').get('verification', {})
    return doc.status == 'Aplicado' and (previous.get('status') in ('confirmed','expired') or
        time.time()-previous.get('checked_at_epoch',0)<600)


def dispatch(name, user):
    import frappe
    import requests
    frappe.set_user(user)
    with frappe.cache.lock('celesa-receipt-dispatch-' + name, timeout=150, blocking_timeout=1):
        try:
            from urllib.parse import urlparse
            with plan_transaction():
                doc = receipt_document(name)
                if doc.status == 'Bloqueado' or not doc.source_file or verification_is_settled(doc):
                    return
                url = frappe.conf.get('celesa_intake_webhook_url')
                token = frappe.conf.get('celesa_intake_webhook_token')
                if not url or not token or urlparse(url).scheme not in ('http','https'):
                    raise ValueError('Configura el webhook y su credencial de n8n en el sitio ERPNext')
                data = receipt_bytes(doc)
                digest = hashlib.sha256(data).hexdigest()
                if doc.source_hash and doc.source_hash != digest:
                    raise ValueError('El archivo original cambió')
                doc.db_set({'source_hash':digest, 'status':doc.status if doc.status == 'Aplicado' else 'Procesando', 'attempts':int(doc.attempts or 0)+1})
            response = requests.post(url, headers={'Authorization':'Bearer '+token},
                json={'receipt':name, 'sha256':digest, 'csv_base64':base64.b64encode(data).decode()}, timeout=15,
                allow_redirects=False)
            response.raise_for_status()
            # n8n calls process_receipt on this ERP; that method owns status and result.
        except ValueError as error:
            frappe.db.rollback()
            frappe.db.set_value('Celesa Receipt', name, {'status':'Bloqueado','last_error':str(error)})
        except requests.RequestException:
            frappe.db.rollback()
            # Do not expose URLs, credential headers or the CSV in logs.
            frappe.db.set_value('Celesa Receipt', name, 'last_error', 'n8n no confirmó el procesamiento; se reintentará sin duplicar lotes.')
        frappe.db.commit()


def resolve_publisher(label):
    import frappe
    matches = []
    for row in frappe.get_all('Celesa Publisher', fields=['name','publisher_name','aliases']):
        names = [row.publisher_name, *(row.aliases or '').splitlines()]
        if publisher_key(label) in {publisher_key(value) for value in names if value}:
            matches.append(row.name)
    if len(matches) != 1:
        raise ValueError('Editorial desconocida o alias ambiguo: ' + label)
    doc = frappe.get_doc('Celesa Publisher', matches[0])
    doc.check_permission('read')
    destination_profiles(doc)
    return doc


def _process_receipt(name, publishers, sha256):
    import frappe
    from .api import analyze, apply_import
    from frappe.utils.file_manager import save_file
    doc = receipt_document(name)
    if isinstance(publishers, str):
        publishers = json.loads(publishers)
    # Global lock also serializes duplicate uploads of the same original.
    with plan_transaction():
        doc.reload()
        data = receipt_bytes(doc)
        if hashlib.sha256(data).hexdigest() != sha256 or doc.source_hash != sha256:
            raise ValueError('La huella del original no coincide')
        if doc.status == 'Aplicado':
            result = json.loads(doc.result_json)
            result['verification_cases'] = verification_cases(result['batches'])
            return result
        plans = []
        groups = partition_csv(data, publishers)
        # Validate the entire file and all destinations before creating any batch.
        for label, group in groups.items():
            if group['analysis']['error_count']:
                doc.db_set({'status':'Bloqueado','last_error':'Corrige las filas indicadas y sube un archivo nuevo.',
                            'result_json':json.dumps({'editorial':label,'issues':group['analysis']['issues']})})
                return {'status':'Bloqueado','issues':group['analysis']['issues']}
            publisher = resolve_publisher(label)
            for profile in destination_profiles(publisher):
                plans.append((label, group, publisher, profile))
        results = []
        for label, group, publisher, profile in plans:
            key = application_key(data, label, profile.bookstore_id)
            existing = frappe.db.get_value('Celesa Import', {'intake_key':key}, 'name')
            if existing:
                batch = frappe.get_doc('Celesa Import', existing)
                batch.check_permission('write')
            else:
                batch = frappe.get_doc({'doctype':'Celesa Import','bookstore_id':profile.bookstore_id,
                    'intake_key':key,'complete_catalog':0,'activate_commerce':profile.activate_commerce or 0,
                    'included_available':profile.confirm_availability or 0,'use_catalog_pvp':profile.use_catalog_pvp or 0,
                    'lead_days':profile.lead_days or 0,
                    'apply_costs':profile.apply_costs,'default_import_eur':profile.default_import_eur,
                    'default_import_cop':profile.default_import_cop})
                # Attach field is required by the native form. A private derived File
                # is created first and attached to the native batch in this transaction.
                file = save_file(key+'.csv', group['content'], None, None, is_private=1)
                batch.source_file = file.file_url
                batch.insert()
                file.db_set({'attached_to_doctype':'Celesa Import','attached_to_name':batch.name})
            if batch.status not in ('En cola','Importando','Importado','Error'):
                analyze(batch.name)
                apply_import(batch.name)
                batch.reload()
            results.append({'publisher':publisher.name,'source_publisher':label,'bookstore_id':profile.bookstore_id,
                            'import':batch.name,'status':batch.status})
        state = ('Bloqueado' if any(row['status']=='Error' for row in results) else
                 'Aplicado' if all(row['status']=='Importado' for row in results) else 'Aplicando')
        result = {'status':state,'batches':results,
                  'publication':'La aplicación nativa no acredita publicación; consulta verification.',
                  'verification_cases':verification_cases(results) if state=='Aplicado' else [],
                  'verification_started_at_epoch':time.time() if state=='Aplicado' else None}
        doc.db_set({'status':state,'result_json':json.dumps(result,ensure_ascii=False),'last_error':'Una importación nativa falló. Revisa el lote antes de reintentar.' if state=='Bloqueado' else None})
        return result


def expected_sale_price(item):
    """Read the same approved source as commerce_bridge, never its stale projection."""
    import frappe
    today = frappe.utils.nowdate()
    if item.custom_daily_import_price:
        import sys
        from pathlib import Path
        directory = Path('/opt/libreria')
        if not directory.is_dir():
            directory = Path(__file__).resolve().parents[2]/'scripts'
        if str(directory) not in sys.path:
            sys.path.insert(0,str(directory))
        from commerce_policy import suggested_price
        rates = frappe.get_all('Book Daily FX',filters={'run_date':['<=',today]},
            fields=['name','run_date','eur_cop'],order_by='run_date desc',limit_page_length=1)
        if not rates or frappe.utils.date_diff(today,rates[0].run_date)>1:
            return None
        return suggested_price(item.custom_pvp_eur,rates[0].eur_cop,
            item.custom_import_cop or 0,import_eur=item.custom_import_eur or 0)[1]
    approved = frappe.get_all('Book Commerce Price',filters={'item_code':item.name,'docstatus':1,
        'valid_until':['>=',today]},fields=['suggested_price'],order_by='modified desc',limit_page_length=1)
    return float(approved[0].suggested_price) if approved else None


def verification_cases(batches):
    import frappe
    cases = []
    for batch in batches:
        if batch['status'] != 'Importado':
            continue
        doc = frappe.get_doc('Celesa Import',batch['import'])
        doc.check_permission('read')
        preview = json.loads(doc.preview_json or '{}')
        for row in preview.get('rows',[])[:3]:
            if len(cases) >= 10:
                break
            item = frappe.get_doc('Item', row.get('item_code') or catalog_sku(row['isbn'],batch['bookstore_id']))
            if any(c['isbn']==row['isbn'] and c['bookstore_id']==batch['bookstore_id'] for c in cases):
                continue
            cases.append({'isbn':row['isbn'],'bookstore_id':batch['bookstore_id'],
                          'expected_public':bool(item.custom_commerce_enabled),
                          'expected_price_cop':expected_sale_price(item),
                          'expected_lead_days':int(item.custom_commerce_lead_days or 0)})
    for case in cases:
        case['review_key']=hashlib.sha256(json.dumps(case,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return cases


def record_verification(name, reports):
    with plan_transaction():
        return _record_verification(name, reports)


def _record_verification(name, reports):
    import frappe
    import time
    doc = receipt_document(name)
    if doc.status != 'Aplicado':
        raise ValueError('Primero debe terminar la aplicación nativa')
    if isinstance(reports,str):
        reports = json.loads(reports)
    result = json.loads(doc.result_json or '{}')
    snapshots = verification_cases(result['batches'])
    expected = {(c['isbn'],c['bookstore_id']) for c in snapshots}
    keys = {(c['isbn'],c['bookstore_id']):c.get('review_key') for c in snapshots}
    if not isinstance(reports,list) or any(not isinstance(r,dict) for r in reports) or len(reports)>10 or len(reports)!=len(expected) or {(r.get('isbn'),r.get('bookstore_id')) for r in reports} != expected:
        raise ValueError('El informe no corresponde a los casos de esta recepción')
    if any(r.get('review_key') != keys[(r['isbn'],r['bookstore_id'])] for r in reports):
        raise ValueError('El precio o la expectativa de publicación cambió; verifica de nuevo')
    if any(r.get('status') not in ('confirmed','pending') for r in reports):
        raise ValueError('Estado de verificación inválido')
    started = result.get('verification_started_at_epoch') or time.time()
    state = 'confirmed' if reports and all(r['status']=='confirmed' for r in reports) else 'expired' if time.time()-started>=3600 else 'pending'
    result['verification_started_at_epoch']=started
    result['verification_cases']=snapshots
    result['verification']={'status':state,'checked_at_epoch':time.time(),'reports':reports,
                            'scope':'Muestra: primeros tres ISBN por lote, máximo diez casos por recepción. No certifica todo el fondo.'}
    doc.db_set('result_json',json.dumps(result,ensure_ascii=False))
    return result


def process_receipt(name, publishers, sha256):
    import frappe
    doc = receipt_document(name)
    try:
        return _process_receipt(name, publishers, sha256)
    except (ValueError, csv.Error, getattr(frappe,'ValidationError',ValueError)) as error:
        frappe.db.rollback()
        doc.reload()
        doc.db_set({'status':'Bloqueado','last_error':str(error)})
        return {'status':'Bloqueado','reason':str(error)}


def retry(name):
    with plan_transaction():
        return _retry(name)


def _retry(name):
    import frappe
    doc = receipt_document(name)
    expired = doc.status=='Aplicado' and json.loads(doc.result_json or '{}').get('verification',{}).get('status')=='expired'
    if doc.status != 'Bloqueado' and not expired:
        return {'status':doc.status}
    from .api import analyze, apply_import
    previous = json.loads(doc.result_json or '{}')
    for row in previous.get('batches', []):
        batch = frappe.get_doc('Celesa Import', row['import'])
        batch.check_permission('write')
        if batch.status == 'Error':
            analyze(batch.name)
            apply_import(batch.name)
    doc.db_set({'status':'Pendiente','last_error':None})
    queue_receipt(doc)
    return {'status':'Pendiente'}


# Importing pure CSV helpers on a host without Frappe remains supported.
try:
    import frappe
except ImportError:
    pass
else:
    process_receipt = frappe.whitelist(methods=['POST'])(process_receipt)
    record_verification = frappe.whitelist(methods=['POST'])(record_verification)
    retry = frappe.whitelist(methods=['POST'])(retry)

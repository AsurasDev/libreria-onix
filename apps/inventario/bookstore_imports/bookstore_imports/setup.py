from pathlib import Path
import frappe

def field(name,label,kind='Data',**kw):
    # DocField.default is text; stable types also make repeated schema installs idempotent.
    if isinstance(kw.get('default'),(int,float)):
        kw['default']=str(kw['default'])
    return dict(fieldname=name,label=label,fieldtype=kind,**kw)

def install():
    from bookstore_imports.secondhand import install as install_secondhand
    install_secondhand()
    permissions=[dict(role=r,read=1,write=1,create=1,report=1,export=1) for r in ['Stock Manager','Purchase Manager','System Manager']]
    schemas={
      'Local Inventory Import':dict(autoname='format:LOCAL-IMP-{#####}',fields=[
        field('company','Empresa','Link',options='Company',reqd=1),
        field('warehouse','Bodega local','Link',options='Warehouse',reqd=1),
        field('source_file','Archivo CSV de inventario local','Attach',reqd=1),
        field('policy','Política','Small Text',read_only=1,default='Cantidades absolutas por ISBN incluido; los ausentes se conservan. Precios en COP sin conversión.'),
        field('status','Estado','Select',options='Borrador\nRevisado\nImportado',default='Borrador',read_only=1,in_list_view=1),
        field('valid_rows','Filas válidas','Int',read_only=1),field('error_rows','Filas con errores','Int',read_only=1),
        field('preview','Revisión','HTML'),field('preview_json','Análisis','Code',options='JSON',read_only=1,hidden=1),
        field('review_hash','Huella de revisión',read_only=1,hidden=1),
        field('reconciliation','Conciliación ERP','Link',options='Stock Reconciliation',read_only=1),
        field('imported_at','Importado el','Datetime',read_only=1)]),
      'Celesa Publisher Destination':dict(istable=1,fields=[
        field('bookstore_id','Librería','Select',options='literaria\nfilosofica',reqd=1,in_list_view=1),
        field('confirm_availability','Confirmo disponibilidad de las filas recibidas','Check',default=0),
        field('activate_commerce','Activar venta bajo demanda','Check',default=0),
        field('use_catalog_pvp','Confirmo PRECIO S/IVA como PVP EUR','Check',default=0),
        field('lead_days','Plazo de entrega en días hábiles','Int',default=15),
        field('apply_costs','Costos confirmados','Check',default=0,in_list_view=1),
        field('default_import_eur','Costo por ejemplar EUR','Float',precision='6',default=0),
        field('default_import_cop','Costo por ejemplar COP','Float',precision='6',default=0)]),
      'Celesa Receipt':dict(autoname='format:CELESA-REC-{#####}',fields=[
        field('source_file','CSV descargado manualmente','Attach'),
        field('status','Estado','Select',options='Pendiente\nProcesando\nAplicando\nAplicado\nBloqueado',default='Pendiente',read_only=1,in_list_view=1),
        field('source_hash','SHA-256 original',read_only=1),
        field('attempts','Intentos','Int',read_only=1),
        field('summary','Resultado por editorial y librería','HTML'),
        field('result_json','Evidencia técnica','Code',options='JSON',read_only=1,hidden=1),
        field('last_error','Motivo pendiente','Small Text',read_only=1)]),
      'Celesa Publisher':dict(autoname='field:publisher_key',title_field='publisher_name',show_title_field_in_link=1,quick_entry=1,fields=[
        field('publisher_name','Nombre de la editorial',reqd=1,in_list_view=1,description='Nombre de EDITORIAL en el archivo de Celesa.'),
        field('aliases','Alias del CSV, uno por línea','Small Text'),
        field('destinations','Librerías para recepción automática','Table',options='Celesa Publisher Destination'),
        field('publisher_key','Identificador normalizado',unique=1,read_only=1,hidden=1),
        field('exclusive_bookstore_id','Librería exclusiva','Select',options='\nliteraria\nfilosofica',in_list_view=1,description='Vacío: cualquier librería. Si se indica, las cargas de Celesa con esta editorial solo se admiten en esa librería.')]),
      'Celesa Import Cost':dict(istable=1,fields=[
        field('isbn','ISBN',reqd=1,in_list_view=1),
        field('import_eur','Importación por ejemplar EUR','Float',precision='6',in_list_view=1,reqd=1),
        field('import_cop','Importación por ejemplar COP','Float',precision='6',in_list_view=1,reqd=1)]),
      'Celesa Import':dict(autoname='format:CELESA-IMP-{#####}',fields=[
        field('bookstore_id','Librería de destino','Select',options='literaria\nfilosofica',default='literaria',reqd=1,in_list_view=1,description='Toda esta carga, sus costos y sus existencias pertenecen exclusivamente a esta librería.'),
        field('included_available','Disponibilidad confirmada de filas incluidas','Check',default=0,description='Confirma disponibilidad solo de las filas incluidas; no retira ofertas ausentes.'),
        field('intake_key','Identidad de recepción automática',unique=1,read_only=1,hidden=1),
        field('source_file','Archivo CSV de Celesa','Attach',reqd=1),
        field('status','Estado','Select',options='Borrador\nRevisado\nEn cola\nImportando\nImportado\nError',default='Borrador',read_only=1,in_list_view=1),
        field('valid_rows','Filas válidas','Int',read_only=1,in_list_view=1),field('error_rows','Filas con errores','Int',read_only=1,in_list_view=1),
        field('catalog_section','Disponibilidad por editorial','Section Break'),
        field('complete_catalog','El archivo es el catálogo completo disponible de esta editorial','Check',default=1,description='Los libros incluidos quedan disponibles en Celesa. Los ausentes de esta editorial quedan no disponibles en Celesa; se conservan stock propio y otros proveedores.'),
        field('catalog_publisher','Editorial del catálogo','Link',options='Celesa Publisher',description='Selecciona una editorial o créala desde este campo. Debe coincidir con EDITORIAL en todas las filas del CSV.'),
        field('activate_commerce','Activar venta bajo demanda de Celesa','Check',default=0),
        field('use_catalog_pvp','Confirmo PRECIO S/IVA como PVP base EUR','Check',default=0),
        field('lead_days','Plazo de entrega en días','Int',default=0),
        field('catalog_review_hash','Huella de disponibilidad',read_only=1,hidden=1),
        field('cost_section','Costos de importación por ejemplar','Section Break'),
        field('apply_costs','Confirmo los costos de importación','Check',default=0,description='Activa para aplicar los valores indicados, incluido cero. Si está desactivado, conserva los costos existentes.'),
        field('default_import_eur','Costo por ejemplar EUR','Float',precision='6',default=0),
        field('default_import_cop','Costo por ejemplar COP','Float',precision='6',default=0),
        field('cost_overrides','Excepciones por ISBN','Table',options='Celesa Import Cost',description='Cada fila reemplaza ambos costos para ese ISBN. Los demás libros usan los valores anteriores.'),
        field('replace_costs','Reemplazar costos ya configurados','Check',default=0),
        field('cost_review_hash','Huella de revisión de costos',read_only=1,hidden=1),
        field('cost_result','Resultado de aplicación de costos','Code',options='JSON',read_only=1,hidden=1),
        field('preview_section','Revisión','Section Break'),
        field('preview','Vista previa','HTML'),field('file_hash','Huella del archivo',read_only=1,hidden=1),
        field('preview_json','Análisis completo','Code',options='JSON',read_only=1,hidden=1),field('result_json','Resultado','Code',options='JSON',read_only=1,hidden=1),field('imported_at','Importado el','Datetime',read_only=1)]),
      'Book Supplier Offer':dict(autoname='field:offer_key',fields=[
        field('offer_key','Identificador',unique=1,reqd=1),field('supplier','Proveedor','Link',options='Supplier',reqd=1,in_list_view=1),
        field('bookstore_id','Librería','Select',options='literaria\nfilosofica',default='literaria',reqd=1,in_list_view=1),
        field('item_code','Libro','Link',options='Item',reqd=1,in_list_view=1),field('isbn','ISBN',reqd=1,in_list_view=1),
        field('currency','Moneda','Link',options='Currency',default='EUR',reqd=1),field('net_price','Precio neto de compra','Currency',options='currency'),
        field('retail_ex_vat','Precio de catálogo sin IVA','Currency',options='currency'),field('supplier_reference','Referencia del proveedor'),
        field('publisher','Editorial',read_only=1,in_list_view=1),
        field('publisher_key','Editorial normalizada',read_only=1,hidden=1),
        field('availability_import','Carga de disponibilidad','Link',options='Celesa Import',read_only=1),
        field('availability','Disponibilidad informada','Select',options='Desconocida\nDisponible\nNo disponible',default='Desconocida',read_only=1),
        field('observed_at','Actualizado el','Datetime',read_only=1),field('last_import','Última importación','Link',options='Celesa Import',read_only=1),
        field('import_costs_confirmed','Costos de importación confirmados','Check',default=0,read_only=1),
        field('import_eur','Importación por ejemplar EUR','Float',precision='6',read_only=1),
        field('import_cop','Importación por ejemplar COP','Float',precision='6',read_only=1),
        field('cost_import','Carga de costos','Link',options='Celesa Import',read_only=1),
        field('cost_updated_at','Costos actualizados el','Datetime',read_only=1),
        field('source_line','Fila de origen','Int',read_only=1),field('source_metadata','Metadatos originales de Celesa','Code',options='JSON',read_only=1,hidden=1)])}
    for name,spec in schemas.items():
        if not frappe.db.exists('DocType',name):
            frappe.get_doc(dict(doctype='DocType',name=name,module='Stock',custom=1,track_changes=1,permissions=[] if spec.get('istable') else permissions,**spec)).insert()
        else:
            dt=frappe.get_doc('DocType',name)
            for f in spec['fields']:
                existing=next((x for x in dt.fields if x.fieldname==f['fieldname']),None)
                if existing:existing.update(f)
                else:dt.append('fields',f)
            order={f['fieldname']:i for i,f in enumerate(spec['fields'])}
            dt.fields.sort(key=lambda f:order.get(f.fieldname,len(order)))
            for idx,f in enumerate(dt.fields,1):f.idx=idx
            dt.save()
    from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
    create_custom_fields({'Sales Order':[
        field('custom_medusa_bookstore','Librería Medusa',read_only=1,hidden=1),
        field('custom_medusa_payment_sessions','Sesiones de pago Medusa','Small Text',read_only=1,hidden=1)
    ],'Item':[
        field('custom_local_price_cop','Precio de venta local COP','Currency',options='COP',read_only=1),
        field('custom_local_delivery_baseline','Base inicial de entregas locales','Float',read_only=1,hidden=1),
        field('custom_local_delivery_baseline_set','Base local establecida','Check',read_only=1,hidden=1,default=0),
        field('custom_local_inventory_import','Carga local','Link',options='Local Inventory Import',read_only=1),
        field('custom_local_inventory_warehouse','Bodega de inventario local','Link',options='Warehouse',read_only=1),
        field('custom_import_costs_confirmed','Costos de importación confirmados','Check',default=0,read_only=1,insert_after='custom_import_cop'),
        field('custom_import_costs_batch','Carga de costos','Link',options='Celesa Import',read_only=1,insert_after='custom_import_costs_confirmed')
    ]},update=True)
    offer_type=frappe.get_doc('DocType','Book Supplier Offer')
    for f in [field('directus_pending_checked','Envío a Directus comprobado','Check',default=0,read_only=1),field('directus_pending_status','Estado en Directus',default='Pendiente de envío',read_only=1,in_list_view=1)]:
        if not any(x.fieldname==f['fieldname'] for x in offer_type.fields):offer_type.append('fields',f)
    offer_type.save()
    import json
    from .catalog import publisher_key
    for offer in frappe.get_all('Book Supplier Offer',filters={'supplier':'Celesa'},fields=['name','source_metadata','publisher_key']):
        if offer.publisher_key:continue
        try:publisher=json.loads(offer.source_metadata or '{}').get('EDITORIAL','')
        except (TypeError,ValueError):publisher=''
        if publisher:frappe.db.set_value('Book Supplier Offer',offer.name,{'publisher':publisher,'publisher_key':publisher_key(publisher)},update_modified=False)
    from .publishers import ensure_publisher
    # Preserve existing imports while moving their free text into the master.
    for row in frappe.get_all('Celesa Import',filters={'catalog_publisher':['is','set']},fields=['name','catalog_publisher']):
        key=ensure_publisher(row.catalog_publisher)
        if key!=row.catalog_publisher:
            frappe.db.set_value('Celesa Import',row.name,'catalog_publisher',key,update_modified=False)
    for row in frappe.get_all('Book Supplier Offer',filters={'supplier':'Celesa'},fields=['publisher']):
        if row.publisher:ensure_publisher(row.publisher)
    name='Celesa Import review'
    script=frappe.get_doc('Client Script',name) if frappe.db.exists('Client Script',name) else frappe.new_doc('Client Script')
    script.update({'name':name,'dt':'Celesa Import','enabled':1,'script':Path(__file__).with_name('import_form.js').read_text()});script.save()
    local_name='Local Inventory Import review'
    local_script=frappe.get_doc('Client Script',local_name) if frappe.db.exists('Client Script',local_name) else frappe.new_doc('Client Script')
    local_script.update({'name':local_name,'dt':'Local Inventory Import','enabled':1,'script':Path(__file__).with_name('local_inventory_form.js').read_text()});local_script.save()
    receipt_script=frappe.get_doc('Client Script','Celesa Receipt status') if frappe.db.exists('Client Script','Celesa Receipt status') else frappe.new_doc('Client Script')
    receipt_script.update({'name':'Celesa Receipt status','dt':'Celesa Receipt','enabled':1,'script':Path(__file__).with_name('celesa_receipt_form.js').read_text()});receipt_script.save()
    # Preserve legacy imports and supplier offers as Literaria; never reassign stock.
    for doctype in ['Celesa Import','Book Supplier Offer']:
        frappe.db.sql('UPDATE `tab'+doctype+"` SET bookstore_id='literaria' WHERE bookstore_id IS NULL OR bookstore_id='' ")
    frappe.db.commit();frappe.clear_cache()

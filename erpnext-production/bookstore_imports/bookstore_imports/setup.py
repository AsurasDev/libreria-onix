from pathlib import Path
import frappe

def field(name,label,kind='Data',**kw):return dict(fieldname=name,label=label,fieldtype=kind,**kw)

def install():
    permissions=[dict(role=r,read=1,write=1,create=1,report=1,export=1) for r in ['Stock Manager','Purchase Manager','System Manager']]
    schemas={
      'Celesa Import Cost':dict(istable=1,fields=[
        field('isbn','ISBN',reqd=1,in_list_view=1),
        field('import_eur','Importación por ejemplar EUR','Float',precision='6',in_list_view=1,reqd=1),
        field('import_cop','Importación por ejemplar COP','Float',precision='6',in_list_view=1,reqd=1)]),
      'Celesa Import':dict(autoname='format:CELESA-IMP-{#####}',fields=[
        field('source_file','Archivo CSV de Celesa','Attach',reqd=1),
        field('status','Estado','Select',options='Borrador\nRevisado\nEn cola\nImportando\nImportado\nError',default='Borrador',read_only=1,in_list_view=1),
        field('valid_rows','Filas válidas','Int',read_only=1,in_list_view=1),field('error_rows','Filas con errores','Int',read_only=1,in_list_view=1),
        field('catalog_section','Disponibilidad por editorial','Section Break'),
        field('complete_catalog','El archivo es el catálogo completo disponible de esta editorial','Check',default=0,description='Los libros incluidos quedan disponibles en Celesa. Los ausentes de esta editorial quedan no disponibles en Celesa; se conservan stock propio y otros proveedores.'),
        field('catalog_publisher','Editorial del catálogo',description='Debe coincidir con EDITORIAL en todas las filas, por ejemplo ANAGRAMA.'),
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
    create_custom_fields({'Item':[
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
    name='Celesa Import review'
    script=frappe.get_doc('Client Script',name) if frappe.db.exists('Client Script',name) else frappe.new_doc('Client Script')
    script.update({'name':name,'dt':'Celesa Import','enabled':1,'script':Path(__file__).with_name('import_form.js').read_text()});script.save()
    frappe.db.commit();frappe.clear_cache()

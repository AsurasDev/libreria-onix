"""Explicit, reviewed unit import costs. Never infer cost zero from missing data."""
import hashlib
import json
from decimal import Decimal, InvalidOperation, ROUND_CEILING
import frappe
from .bookstores import import_bookstore, offer_key


def amount(value):
    try:
        n=Decimal(str(value if value is not None else 0))
        if not n.is_finite() or n<0 or n>Decimal('1000000000'):raise ValueError()
        return float(n.quantize(Decimal('0.000001')))
    except (InvalidOperation, ValueError, TypeError):
        frappe.throw('Los costos deben ser números no negativos y finitos, hasta 1.000.000.000.')


def settings(doc, rows):
    cfg={'bookstore_id':import_bookstore(doc),'confirmed':bool(doc.get('apply_costs')),'replace':bool(doc.get('replace_costs')),
         'eur':amount(doc.get('default_import_eur')),'cop':amount(doc.get('default_import_cop')),'overrides':{}}
    isbns={r['isbn'] for r in rows}
    for r in doc.get('cost_overrides',[]):
        isbn=str(r.isbn or '').strip()
        if isbn not in isbns:frappe.throw('El ISBN '+isbn+' no pertenece al archivo.')
        if isbn in cfg['overrides']:frappe.throw('Costo duplicado para ISBN '+isbn)
        cfg['overrides'][isbn]=[amount(r.import_eur),amount(r.import_cop)]
    return cfg


def plan(doc,result):
    cfg=settings(doc,result['rows'])
    state=[]
    rates=frappe.get_all('Book Daily FX',filters={'run_date':['<=',frappe.utils.today()]},fields=['name','eur_cop','run_date'],order_by='run_date desc',limit=1)
    rate=rates[0] if rates else None
    for row in result['rows']:
        isbn=row['isbn']; code=row.get('item_code')
        offer=frappe.db.get_value('Book Supplier Offer',offer_key(isbn,import_bookstore(doc)),['import_costs_confirmed','import_eur','import_cop'],as_dict=True)
        item=frappe.db.get_value('Item',code,['custom_import_costs_confirmed','custom_import_eur','custom_import_cop','custom_commerce_supplier','custom_commerce_mode','custom_pvp_eur'],as_dict=True) if code else None
        previous=bool(offer and (offer.import_costs_confirmed or offer.import_eur or offer.import_cop))
        eur,cop=cfg['overrides'].get(isbn,[cfg['eur'],cfg['cop']])
        write_offer=cfg['confirmed'] and (not previous or cfg['replace'])
        if not write_offer:
            eur,cop=(offer.import_eur or 0,offer.import_cop or 0) if previous else (None,None)
        eligible=not item or (item.custom_commerce_mode=='on_demand' and item.custom_commerce_supplier in (None,'','Celesa'))
        configured=bool(item and (item.custom_import_costs_confirmed or item.custom_import_eur or item.custom_import_cop))
        write_item=write_offer and eligible and (not configured or cfg['replace'])
        row['cost_action']='Aplicar a oferta y libro' if write_item else ('Aplicar solo a oferta (conservar configuración del libro)' if write_offer else 'Conservar costos existentes / pendientes')
        row['import_eur']=eur;row['import_cop']=cop
        row['write_offer_costs']=write_offer;row['write_item_costs']=write_item
        pvp=float(row['retail_ex_vat_eur']) if doc.get('activate_commerce') and doc.get('use_catalog_pvp') and eligible else item.custom_pvp_eur if item else None
        row['sale_preview_cop']=float(((Decimal(str(pvp))+Decimal(str(eur)))*Decimal(str(rate.eur_cop))+Decimal(str(cop))).quantize(Decimal('1'),rounding=ROUND_CEILING)) if pvp and rate and eur is not None and (write_item or (item and item.custom_import_costs_confirmed)) else None
        if row['sale_preview_cop'] is not None and not write_item:
            row['sale_preview_cop']=float(((Decimal(str(pvp))+Decimal(str(item.custom_import_eur or 0)))*Decimal(str(rate.eur_cop))+Decimal(str(item.custom_import_cop or 0))).quantize(Decimal('1'),rounding=ROUND_CEILING))
        state.append([isbn,dict(offer) if offer else None,dict(item) if item else None])
    result['cost_settings']=cfg
    result['fx_reference']=dict(rate) if rate else None
    result['cost_review_hash']=hashlib.sha256(json.dumps([result['sha256'],cfg,state],sort_keys=True,default=str).encode()).hexdigest()
    return result


def apply_row(doc,row,item,offer):
    if row.get('write_offer_costs'):
        offer.update({'import_costs_confirmed':1,'import_eur':row['import_eur'],'import_cop':row['import_cop'],'cost_import':doc.name,'cost_updated_at':frappe.utils.now()})
    if row.get('write_item_costs'):
        item.update({'custom_import_costs_confirmed':1,'custom_import_eur':row['import_eur'],'custom_import_cop':row['import_cop'],'custom_import_costs_batch':doc.name})

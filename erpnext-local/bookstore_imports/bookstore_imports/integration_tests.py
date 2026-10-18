"""Run only on a local test site; roll back all catalog changes."""
import json
import frappe
from .parser import HEADERS,parse
from .api import analyze,apply_import,apply_rows,authorize,analyze_costs,apply_import_costs

def run():
    frappe.set_user('Administrator')
    raw=(';'.join(HEADERS)+';\n'+'9788433980830;LAS GRATITUDES;VIGAN;ANAGRAMA;13,39;19,13;;;;10-02-2021;;176;Bolsillo;\n').encode()
    try:
        doc=frappe.get_doc({'doctype':'Celesa Import','source_file':'/private/files/celesa-contract.csv'}).insert()
        from frappe.utils.file_manager import save_file
        file=save_file('celesa-contract.csv',raw,'Celesa Import',doc.name,is_private=1)
        doc.source_file=file.file_url;doc.save()
        result=analyze(doc.name)
        assert result=={'valid_rows':1,'error_rows':0}
        doc.reload();assert doc.status=='Revisado'
        counts=apply_rows(doc,parse(raw));assert counts['created_items']==1
        item=frappe.get_doc('Item','9788433980830');assert item.custom_commerce_enabled==0 and item.custom_daily_import_price==0
        item.custom_pvp_eur=99;item.custom_commerce_mode='hybrid';item.save()
        counts=apply_rows(doc,parse(raw));assert counts['created_items']==0
        item.reload();assert item.custom_pvp_eur==99 and item.custom_commerce_mode=='hybrid'
        assert len([r for r in item.supplier_items if r.supplier=='Celesa'])==1
        assert frappe.db.count('Item Price',{'item_code':item.name,'supplier':'Celesa'})==1
        offer=frappe.get_doc('Book Supplier Offer','CELESA-9788433980830')
        assert offer.net_price==13.39 and offer.retail_ex_vat==19.13 and offer.availability=='Desconocida'
        assert not frappe.db.exists('Bin',{'item_code':item.name})
        # Costs remain pending until explicitly confirmed, including zero.
        assert not offer.import_costs_confirmed
        doc.reload();doc.status='Importado';doc.apply_costs=1;doc.default_import_eur=2;doc.default_import_cop=3000;doc.save()
        analyze_costs(doc.name)
        counts=apply_import_costs(doc.name)
        assert counts['offer_costs_updated']==1 and counts['item_costs_updated']==0
        offer.reload();item.reload()
        assert offer.import_eur==2 and offer.import_cop==3000 and offer.import_costs_confirmed
        assert not item.custom_import_costs_confirmed  # hybrid book configuration preserved
        item.custom_commerce_mode='on_demand';item.custom_commerce_supplier='Celesa';item.save()
        doc.reload();doc.replace_costs=1;doc.append('cost_overrides',{'isbn':item.name,'import_eur':3,'import_cop':1000});doc.save()
        analyze_costs(doc.name)
        doc.reload();doc.default_import_cop=999;doc.save()
        try:apply_import_costs(doc.name);raise AssertionError('Unreviewed settings accepted')
        except frappe.ValidationError:pass
        analyze_costs(doc.name)
        counts=apply_import_costs(doc.name);assert counts['item_costs_updated']==1
        item.reload();offer.reload()
        assert item.custom_import_eur==3 and item.custom_import_cop==1000 and item.custom_import_costs_confirmed
        assert item.custom_daily_import_price==0 and item.custom_commerce_enabled==0
        assert item.custom_pvp_eur==99 and offer.net_price==13.39
        doc.reload();doc.replace_costs=0;doc.cost_overrides=[];doc.default_import_eur=0;doc.default_import_cop=0;doc.save()
        analyze_costs(doc.name)
        counts=apply_import_costs(doc.name);assert counts['offer_costs_updated']==0
        doc.reload();doc.replace_costs=1;doc.save();analyze_costs(doc.name);apply_import_costs(doc.name)
        item.reload();assert item.custom_import_eur==0 and item.custom_import_cop==0 and item.custom_import_costs_confirmed
        doc.reload();doc.default_import_eur=-1;doc.save()
        try:analyze_costs(doc.name);raise AssertionError('Negative costs accepted')
        except frappe.ValidationError:pass
        doc.default_import_eur=0;doc.append('cost_overrides',{'isbn':'9788433950819','import_eur':1,'import_cop':0});doc.save()
        try:analyze_costs(doc.name);raise AssertionError('Foreign ISBN accepted')
        except frappe.ValidationError:pass
        doc.cost_overrides=[];doc.status='Revisado';doc.save()
        doc.db_set('file_hash','tampered')
        try:apply_import(doc.name);raise AssertionError('Hash mismatch accepted')
        except frappe.ValidationError:pass
        frappe.set_user('Guest')
        try:authorize();raise AssertionError('Guest accepted')
        except frappe.PermissionError:pass
        print(json.dumps({'ok':True,'checks':['preview','create','repeat_without_duplicates','preserve_existing_commerce','no_stock','no_publication','supplier_prices','hash_guard','permissions','explicit_cost_confirmation','hybrid_preserved','per_isbn_override','review_hash','existing_costs_preserved','explicit_zero','negative_rejected','foreign_isbn_rejected']}))
    finally:
        frappe.db.rollback();frappe.set_user('Administrator')


def run_catalog():
    import sys
    sys.path.insert(0,'/opt/libreria')
    from commerce_bridge import supplier_available
    from . import catalog
    from .api import preview_rows, validate_catalog_review
    frappe.set_user('Administrator')
    def payload(isbns,publisher='ANAGRAMA'):
        return parse((';'.join(HEADERS)+';\n'+''.join(f'{isbn};LIBRO CONTRATO;AUTOR;{publisher};10,00;20,00;;;;10-02-2021;;176;Bolsillo;\n' for isbn in isbns)).encode())
    ids=['9788433980830','9788433950819','9788433949097']
    try:
        doc=frappe.get_doc({'doctype':'Celesa Import','source_file':'/private/files/contract.csv','complete_catalog':1,'catalog_publisher':' Anágrama ','apply_costs':1,'default_import_eur':2,'default_import_cop':3000,'activate_commerce':1,'use_catalog_pvp':1,'lead_days':15}).insert()
        result=apply_rows(doc,payload(ids));assert result['created_items']==3
        for isbn in ids:
            item=frappe.get_doc('Item',isbn)
            assert item.custom_pvp_eur==20 and item.custom_import_eur==2 and item.custom_import_cop==3000
            assert item.custom_daily_import_price and item.custom_commerce_enabled and supplier_available(item)
        # Unrelated publisher stays available through a complete ANAGRAMA replacement.
        other=frappe.get_doc({'doctype':'Celesa Import','source_file':'/private/files/other.csv','complete_catalog':1,'catalog_publisher':'OTRA'}).insert()
        apply_rows(other,payload(['9788433977366'],'OTRA'))
        reduced=payload(ids[1:]);plan=catalog.plan(doc,preview_rows(reduced))
        assert [x['isbn'] for x in plan['catalog']['missing']]==[ids[0]]
        result=apply_rows(doc,reduced);assert result['withdrawn_offers']==1
        item=frappe.get_doc('Item',ids[0])
        assert not supplier_available(item) and not item.disabled and item.custom_commerce_enabled
        assert frappe.db.get_value('Book Supplier Offer','CELESA-9788433977366','availability')=='Disponible'
        assert not frappe.db.exists('Bin',{'item_code':item.name})
        assert apply_rows(doc,reduced)['withdrawn_offers']==0
        apply_rows(doc,payload(ids));assert supplier_available(frappe.get_doc('Item',ids[0]))
        doc.complete_catalog=0;doc.activate_commerce=0
        apply_rows(doc,reduced);assert supplier_available(frappe.get_doc('Item',ids[0]))
        doc.complete_catalog=1
        for bad in [{**payload(ids),'rows':[]},payload(ids,'OTRA')]:
            try:apply_rows(doc,bad);raise AssertionError('Unsafe full catalogue accepted')
            except frappe.ValidationError:pass
        broken=payload(ids);broken['error_count']=1
        try:apply_rows(doc,broken);raise AssertionError('Invalid rows accepted')
        except frappe.ValidationError:pass
        reviewed=catalog.plan(doc,payload(ids));doc.catalog_review_hash=reviewed['catalog_review_hash']
        doc.catalog_publisher='OTRA'
        try:validate_catalog_review(doc,payload(ids));raise AssertionError('Changed scope accepted')
        except frappe.ValidationError:pass
        print(json.dumps({'ok':True,'checks':['complete_catalog','publisher_normalization','commercial_activation','reduced_withdrawal','other_publisher_preserved','metadata_and_item_preserved','no_stock_mutation','idempotence','reactivation','partial_preserves_absent','empty_rejected','mixed_publishers_rejected','error_rows_rejected','scope_change_rejected','bridge_availability']}))
    finally:
        frappe.db.rollback();frappe.set_user('Administrator')

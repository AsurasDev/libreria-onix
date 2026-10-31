"""Upload one authoritative publisher snapshot through native ERPNext APIs.

Credentials come from ERP_URL, ERP_API_KEY and ERP_API_SECRET. Does not create
stock movements. Commercial costs and lead time must be supplied explicitly.
"""
import argparse
import json
import os
from pathlib import Path
import sys
import time
import unicodedata
import requests
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bookstore_imports'))
from bookstore_imports.parser import parse


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file',type=Path);parser.add_argument('--apply',action='store_true')
    parser.add_argument('--activate',action='store_true');parser.add_argument('--import-eur',type=float)
    parser.add_argument('--import-cop',type=float);parser.add_argument('--lead-days',type=int)
    parser.add_argument('--audit',required=True,type=Path)
    args=parser.parse_args();data=args.file.read_bytes();parsed=parse(data)
    publishers={row['source']['EDITORIAL'] for row in parsed['rows']}
    if parsed['error_count'] or len(publishers)!=1:parser.error('Se requiere un archivo válido de una sola editorial')
    if args.activate and (args.import_eur is None or args.import_cop is None or not args.lead_days or args.lead_days<1):
        parser.error('La activación requiere costos y plazo explícitos')
    upload_data=data.decode('utf-8-sig' if parsed['encoding']=='utf-8' else 'cp1252').encode('utf-8')
    base=os.environ['ERP_URL'].rstrip('/');session=requests.Session()
    session.headers['Authorization']='token '+os.environ['ERP_API_KEY']+':'+os.environ['ERP_API_SECRET']
    def call(path,method='GET',body=None,**kwargs):
        r=session.request(method,base+path,json=body,timeout=(10,120),**kwargs)
        if not r.ok:raise RuntimeError(f'ERPNext {method} {path}: HTTP {r.status_code} '+str(r.json().get('exc_type','')))
        result=r.json();return result.get('data',result.get('message'))
    publisher_name=next(iter(publishers))
    publisher_id=' '.join(''.join(c for c in unicodedata.normalize('NFKD',publisher_name) if not unicodedata.combining(c)).upper().split())
    master=call('/api/resource/Celesa Publisher',params={'filters':json.dumps({'name':publisher_id})})
    if not master:call('/api/resource/Celesa Publisher','POST',{'publisher_name':publisher_name})
    # Frappe may normalize encoding/newlines on upload. Compare parsed source
    # rows instead of assuming its stored byte hash matches the original file.
    filters=json.dumps({'catalog_publisher':publisher_id})
    batches=call('/api/resource/Celesa Import',params={'filters':filters,'limit_page_length':0,'order_by':'creation desc'})
    existing=[]
    for batch in batches:
        candidate=call('/api/resource/Celesa Import/'+batch['name'])
        preview=json.loads(candidate.get('preview_json') or '{}')
        if [r['source'] for r in preview.get('rows',[])]==[r['source'] for r in parsed['rows']]:existing.append(candidate)
    existing.sort(key=lambda d:d['status']!='Importado')
    if existing:doc=existing[0]
    else:
        body={'source_file':'/private/files/pending.csv','complete_catalog':1,'catalog_publisher':publisher_id}
        if args.activate:body.update(activate_commerce=1,use_catalog_pvp=1,apply_costs=1,default_import_eur=args.import_eur,default_import_cop=args.import_cop,lead_days=args.lead_days)
        doc=call('/api/resource/Celesa Import','POST',body)
        uploaded=call('/api/method/upload_file','POST',files={'file':(args.file.name,upload_data,'text/csv; charset=utf-8')},data={'is_private':'1','doctype':'Celesa Import','docname':doc['name'],'fieldname':'source_file'})
        doc=call('/api/resource/Celesa Import/'+doc['name'],'PUT',{'source_file':uploaded['file_url']})
    name=doc['name']
    if not doc['complete_catalog']:raise ValueError('El lote existente no es un catálogo completo')
    if args.activate and any(doc.get(k)!=v for k,v in {'activate_commerce':1,'use_catalog_pvp':1,'apply_costs':1,'default_import_eur':args.import_eur,'default_import_cop':args.import_cop,'lead_days':args.lead_days}.items()):
        raise ValueError('Las condiciones del lote existente difieren de las solicitadas')
    if doc['status'] not in ('Importado','En cola','Importando'):
        call('/api/method/bookstore_imports.api.analyze','POST',{'name':name})
        doc=call('/api/resource/Celesa Import/'+name)
    preview=json.loads(doc.get('preview_json') or '{}')
    audit={'name':name,'url':base+'/desk/celesa-import/'+name,'sha256':parsed['sha256'],'publisher':next(iter(publishers)),'valid_rows':parsed['valid_count'],'error_rows':parsed['error_count'],'catalog':preview.get('catalog'),'status':doc['status']}
    def save():
        args.audit.parent.mkdir(parents=True,exist_ok=True);args.audit.write_text(json.dumps(audit,ensure_ascii=False,indent=2,default=str))
    save();print(json.dumps(audit,ensure_ascii=False),flush=True)
    if args.apply:
        call('/api/method/bookstore_imports.api.apply_import','POST',{'name':name})
        deadline=time.monotonic()+1900
        while time.monotonic()<deadline:
            doc=call('/api/resource/Celesa Import/'+name);audit['status']=doc['status'];save()
            if doc['status']=='Importado':
                audit['result']=json.loads(doc['result_json']);save();print(json.dumps(audit['result']),flush=True);return
            if doc['status']=='Error':raise RuntimeError('El lote falló y ERPNext revirtió sus cambios; consulta su registro')
            time.sleep(5)
        raise TimeoutError('La importación sigue en curso; conserva el lote y consulta su estado')
if __name__=='__main__':main()

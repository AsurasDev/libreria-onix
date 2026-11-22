"""Run against the existing local containers without exposing API credentials."""
import json,os,subprocess,sys
from pathlib import Path
root=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
erp=root/'apps/inventario'

def command(args,**kwargs): return subprocess.check_output(args,text=True,**kwargs)
def env_of(name):
    info=json.loads(command(['docker','inspect',name]))[0]
    if not info['State']['Running']: raise RuntimeError(name+' no está activo')
    return dict(v.split('=',1) for v in info['Config']['Env'] if '=' in v)

medusa=env_of('libreria-onix-e2e-medusa');directus=env_of('libreria-onix-e2e-directus')
script='''import os,json,frappe
os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
name='contract-tests@libreria.local'
if not frappe.db.exists('User',name):
 d=frappe.get_doc({'doctype':'User','email':name,'first_name':'Pruebas locales','enabled':1,'send_welcome_email':0,'roles':[{'role':r} for r in ['Stock Manager','Sales Manager','Purchase Manager','Accounts Manager']]});d.insert()
d=frappe.get_doc('User',name)
changed=False
for role in ['Sales Master Manager','Item Manager']:
 if role not in {row.role for row in d.roles}:d.append('roles',{'role':role});changed=True
if not d.api_key:d.api_key=frappe.generate_hash(length=15);changed=True
if not d.get_password('api_secret',raise_exception=False):d.api_secret=frappe.generate_hash(length=32);changed=True
if changed:d.save()
frappe.db.commit()
print(json.dumps({'key':d.api_key,'secret':d.get_password('api_secret')}));frappe.destroy()
'''
creds=json.loads(command(['docker','compose','exec','-T','backend','/home/frappe/frappe-bench/env/bin/python','-'],cwd=erp,input=script))
config={
 'TEST_TARGET':'local','DIRECTUS_URL':'http://directus:8055','DIRECTUS_EMAIL':directus['ADMIN_EMAIL'],'DIRECTUS_PASSWORD':directus['ADMIN_PASSWORD'],
 'MEDUSA_BASE_URL':'http://medusa:9000','MEDUSA_ADMIN_EMAIL':'admin@medusa.local','MEDUSA_ADMIN_PASSWORD':'Medusa-local-2026!',
 'ERPNEXT_URL':'http://erpnext:8080','ERPNEXT_API_KEY':creds['key'],'ERPNEXT_API_SECRET':creds['secret'],'ERPNEXT_TEST_ITEM_GROUP':'Libros Demo',
 **{key:medusa[key] for key in ['AKENEO_BASE_URL','AKENEO_CLIENT_ID','AKENEO_CLIENT_SECRET','AKENEO_USERNAME','AKENEO_PASSWORD']},
}
runtime=root/'.local-integration';runtime.mkdir(exist_ok=True)
file=runtime/'pool.env';file.touch(mode=0o600,exist_ok=True);file.chmod(0o600)
file.write_text(''.join(f'{key}={value}\n' for key,value in config.items()))
networks=json.loads(command(['docker','inspect','libreria-erpnext-frontend-1']))[0]['NetworkSettings']['Networks']
if 'libreria-onix-e2e-network' not in networks:
    subprocess.check_call(['docker','network','connect','--alias','erpnext','libreria-onix-e2e-network','libreria-erpnext-frontend-1'])
# The worker uses only local demo credentials, never production environment files.
bridge=erp/'.commerce.env';bridge.touch(mode=0o600,exist_ok=True);bridge.chmod(0o600)
bridge.write_text(''.join(f'{key}={config[key]}\n' for key in ['DIRECTUS_URL','DIRECTUS_EMAIL','DIRECTUS_PASSWORD','MEDUSA_BASE_URL','MEDUSA_ADMIN_EMAIL','MEDUSA_ADMIN_PASSWORD']))
subprocess.check_call(['docker','compose','-f','compose.yaml','-f','compose.commerce.yaml','up','-d','--no-deps','commerce-bridge'],cwd=erp)
suite=sys.argv[1] if len(sys.argv)>1 else 'all'
if suite == 'all':
    subprocess.check_call([sys.executable,'-m','unittest','discover','-s',str(erp/'scripts/tests/unit'),'-p','test_*py','-v'], env={**os.environ, 'PYTHONPATH': str(erp/'scripts') + os.pathsep + os.environ.get('PYTHONPATH', '')})
    for script_name in ['verify_fx_live.py','daily_fx.py','verify_daily_fx.py','verify_commerce_schema.py']:
        subprocess.check_call(['docker','compose','exec','-T','backend','/home/frappe/frappe-bench/env/bin/python','/opt/libreria/'+script_name],cwd=erp)
code=subprocess.call(['docker','run','--rm','--network','libreria-onix-e2e-network','--env-file',str(file),'-v',str(root)+':/workspace','-w','/workspace','node:22-alpine','node','test/integracion/pool/run.mjs',suite])
if code==0 and suite=='all':
    code=subprocess.call([sys.executable,str(root/'test/integracion/pool/run-browser.py')])
raise SystemExit(code)

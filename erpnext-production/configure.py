"""Provision the resolved production environment. Secrets never appear in output."""
import json,os,secrets,subprocess
from pathlib import Path
root=Path(__file__).resolve().parent.parent
repo=root
state=repo/'.production-integration/erpnext-secrets.json'
if state.exists():cfg=json.loads(state.read_text())
else:
 cfg={k:secrets.token_hex(24) for k in ['DB_ROOT_PASSWORD','REDIS_PASSWORD','ERP_ADMIN_PASSWORD','ERP_API_KEY','ERP_API_SECRET','DIRECTUS_BRIDGE_PASSWORD']}
 state.touch(mode=0o600);state.write_text(json.dumps(cfg));state.chmod(0o600)
prod=json.loads(subprocess.check_output(['node','--env-file=integration-tests/production/.env','-e','console.log(JSON.stringify(process.env))'],cwd=repo,text=True))
env={**os.environ,'RAILWAY_CALLER':'skill:use-railway@1.2.1','RAILWAY_AGENT_SESSION':'bookstore-prod-20261004'}
services={
'594ab842-ded2-4a3d-9a99-13a84a78af0a':{'source':{'image':'mariadb:10.6'},'deploy':{'startCommand':'docker-entrypoint.sh mariadbd --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci --skip-character-set-client-handshake','restartPolicyType':'ALWAYS'},'variables':{'MARIADB_ROOT_PASSWORD':{'value':cfg['DB_ROOT_PASSWORD']},'MARIADB_ROOT_HOST':{'value':'%'}}},
'cb51e286-6845-45a7-8164-f1ee2d991678':{'source':{'image':'redis:7.2-alpine'},'deploy':{'startCommand':'sh -c \'exec redis-server --bind "::" --requirepass "$REDIS_PASSWORD" --appendonly yes --dir /data\'','restartPolicyType':'ALWAYS'},'variables':{'REDIS_PASSWORD':{'value':cfg['REDIS_PASSWORD']}}},
'db2be324-a4d5-4255-8732-965316134b7d':{'deploy':{'healthcheckPath':'/api/method/ping','healthcheckTimeout':600,'sleepApplication':False},'variables':{k:{'value':v} for k,v in {
 **{k:v for k,v in cfg.items() if k!='DIRECTUS_BRIDGE_PASSWORD'},
 'DB_HOST':'erpnext-db.railway.internal','REDIS_HOST':'erpnext-redis.railway.internal','PORT':'8080',
 'ERP_COMPANY':'Pruebas Integracion Libreria','ERP_WAREHOUSE':'Pruebas Contrato - PIL',
 'DIRECTUS_URL':prod['DIRECTUS_URL'],'DIRECTUS_EMAIL':'erpnext-bridge@example.com','DIRECTUS_PASSWORD':cfg['DIRECTUS_BRIDGE_PASSWORD'],
 'MEDUSA_BASE_URL':prod['MEDUSA_BACKEND_URL'],'MEDUSA_ADMIN_EMAIL':prod['MEDUSA_ADMIN_EMAIL'],'MEDUSA_ADMIN_PASSWORD':prod['MEDUSA_ADMIN_PASSWORD']
}.items()}}
}
r=subprocess.run(['railway','environment','edit','--project','6b86d28f-e338-4b4a-bb62-ee8489f183a8','--environment','2ea58346-014a-41e8-8b27-ff24c0187f84','--json'],input=json.dumps({'services':services}),text=True,capture_output=True,env=env,cwd=repo)
if r.returncode:print('Configuration failed:',r.stderr[:250]);raise SystemExit(r.returncode)
print('Configured ERPNext, dedicated MariaDB and Redis; credentials saved privately.')

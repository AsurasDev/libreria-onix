"""Optional real services. No mocked Akeneo/ERPNext is counted as integration."""
import json, re

def prepare_catalog(compose, env, state):
    compose('--profile','catalog','build','akeneo')
    compose('--profile','catalog','up','-d','--wait','--wait-timeout','1500','akeneo')
    saved=state/'runtime.json'
    if not saved.exists():
        output=compose('exec','-T','akeneo','sh','-lc','su -s /bin/sh www-data -c "APP_ENV=prod php bin/console pim:oauth-server:create-client quality-tests --no-interaction --env=prod"',capture_output=True,text=True).stdout
        client=re.search(r'(?:client_id:\s*|public id[ :]+)([^,\s]+)',output)
        secret=re.search(r'secret:\s*([^\s]+)',output)
        if not client or not secret:raise RuntimeError('Akeneo no devolvió credenciales locales OAuth')
        local={'QA_AK_CLIENT_ID':client.group(1),'QA_AK_CLIENT_SECRET':secret.group(1)}
        saved.touch(mode=0o600);saved.write_text(json.dumps(local));env.update(local)
    compose('exec','-T','mysql','mysql','-uakeneo','-pakeneo','-Dakeneo','-e',"UPDATE pim_catalog_currency SET is_activated=1 WHERE code IN ('COP','EUR'); UPDATE pim_catalog_locale SET is_activated=1 WHERE code='es_ES';")
    compose('run','--rm','-T','--no-deps','tools','node','scripts/sync-akeneo-structure.mjs','--skip-options')
    compose('exec','-T','akeneo','sh','-lc','su -s /bin/sh www-data -c "APP_ENV=prod php bin/console onix:catalog:retire-attributes --no-interaction --env=prod"')
    compose('run','--rm','-T','--no-deps','tools','node','test/integracion/scripts/setup-akeneo.mjs')
    compose('--profile','catalog','up','-d','--wait','--wait-timeout','300','onix-sync')
    compose('run','--rm','-T','--no-deps','tools','node','-e',"fetch('http://onix-sync:3000/sync/products',{method:'POST',headers:{authorization:'Bearer quality-local-sync-secret','content-type':'application/json'},body:'{}'}).then(async r=>{const body=await r.json();if(r.status!==200||body.report?.products?.failed||body.report?.associations?.failed)throw Error('Catálogo de pruebas rechazado: '+JSON.stringify(body));console.log('Catálogo sincronizado')})")


def prepare_erp(compose,env,state):
    compose('--profile','erp','build','erpnext')
    compose('--profile','erp','up','-d','--wait','--wait-timeout','1500','erpnext')


def prepare_orchestration(compose):
    compose('stop','n8n')
    compose('--profile','orchestration','build','n8n')
    compose('run','--rm','-T','--no-deps','tools','node','test/integracion/scripts/prepare-n8n-workflow.mjs')
    compose('run','--rm','-T','--no-deps','n8n','import:workflow','--input=/runtime/workflow-01-e2e.json')
    compose('run','--rm','-T','--no-deps','n8n','publish:workflow','--id=LibreriaOnixE2E01')
    compose('run','--rm','-T','--no-deps','tools','node','/quality/prepare-segundazo-n8n.mjs')
    compose('run','--rm','-T','--no-deps','n8n','import:credentials','--input=/runtime/segundazo-credentials.json')
    compose('run','--rm','-T','--no-deps','n8n','import:workflow','--input=/runtime/workflow-03-quality.json')
    compose('run','--rm','-T','--no-deps','n8n','publish:workflow','--id=QualitySegundazo03')
    compose('--profile','orchestration','up','-d','--wait','--wait-timeout','300','n8n')
    compose('run','--rm','-T','--no-deps','tools','npm','run','provision:n8n-webhook')

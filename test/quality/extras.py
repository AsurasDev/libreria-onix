"""Optional real services. No mocked Akeneo/ERPNext is counted as integration."""
import json, re, subprocess

# Los JSON privados de /runtime (0600, dueño root del contenedor tools) no se
# abren desde n8n, que corre como node (UID 1000): en Linux daría EACCES y no se
# relajan sus permisos. tools (root) los lee y n8n los recibe por stdin.
PRIVATE_RUNTIME_READER="process.stdout.write(require('fs').readFileSync(process.argv[1]))"
# n8n abre --input por ruta; reabrir /dev/stdin (FD de root tras su-exec) da
# EACCES con el n8n real. Un node efímero como usuario node lee el FD 0 ya abierto
# (no reabre /dev/stdin), escribe el JSON en un directorio 0700 propio dentro de
# /home/node/.n8n (inicializado por la importación del workflow 01), archivo 0600
# con flag wx, ejecuta n8n con ese archivo, propaga su código y borra el directorio.
# El contenido nunca va en argv ni en logs; solo el subcomando (process.argv[1]).
N8N_NODE_OWNED_IMPORT=(
    "const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');"
    "if(process.getuid()===0)throw Error('Expected node user');"
    "const dir=fs.mkdtempSync('/home/node/.n8n/.quality-import-');fs.chmodSync(dir,0o700);"
    "try{const file=path.join(dir,'payload.json');"
    "fs.writeFileSync(file,fs.readFileSync(0),{mode:0o600,flag:'wx'});"
    "const r=cp.spawnSync('n8n',[process.argv[1],'--input='+file],{stdio:'inherit'});"
    "if(r.error)throw r.error;process.exitCode=r.status===null?1:r.status;}"
    "finally{fs.rmSync(dir,{recursive:true,force:true});}"
)
N8N_STDIN_IMPORT=('run','--rm','-T','--no-deps','--user=node','--entrypoint=node','n8n','-e',N8N_NODE_OWNED_IMPORT)


def read_private_runtime(compose,path):
    """Devuelve los bytes de un JSON privado de /runtime sin imprimirlos ni ponerlos en argv."""
    if not path.startswith('/runtime/') or '..' in path:raise ValueError('Ruta privada fuera de /runtime')
    # Solo se captura stdout (el contenido); stderr queda visible para diagnosticar.
    result=compose('run','--rm','-T','--no-deps','tools','node','-e',PRIVATE_RUNTIME_READER,path,stdout=subprocess.PIPE)
    payload=result.stdout
    try:
        json.loads(payload)
    except (TypeError,ValueError):
        raise RuntimeError(f'{path} no contiene JSON válido para n8n (contenido omitido)') from None
    return payload


def import_private_n8n(compose,command,path):
    if command not in ('import:credentials','import:workflow'):raise ValueError('Comando n8n de importación no permitido')
    payload=read_private_runtime(compose,path)
    compose(*N8N_STDIN_IMPORT,command,input=payload)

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


def prepare_orchestration(compose, include_used=True):
    compose('stop','n8n')
    compose('--profile','orchestration','build','n8n')
    compose('run','--rm','-T','--no-deps','tools','node','test/integracion/scripts/prepare-n8n-workflow.mjs')
    compose('run','--rm','-T','--no-deps','n8n','import:workflow','--input=/runtime/workflow-01-e2e.json')
    compose('run','--rm','-T','--no-deps','n8n','publish:workflow','--id=LibreriaOnixE2E01')
    if include_used:
        compose('run','--rm','-T','--no-deps','tools','node','/quality/prepare-segundazo-n8n.mjs')
        import_private_n8n(compose,'import:credentials','/runtime/segundazo-credentials.json')
        import_private_n8n(compose,'import:workflow','/runtime/workflow-03-quality.json')
        compose('run','--rm','-T','--no-deps','n8n','publish:workflow','--id=QualitySegundazo03')
    compose('--profile','orchestration','up','-d','--wait','--wait-timeout','300','n8n')
    compose('run','--rm','-T','--no-deps','tools','npm','run','provision:n8n-webhook')

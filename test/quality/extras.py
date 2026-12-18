"""Optional real services. No mocked Akeneo/ERPNext is counted as integration."""
import base64, json, re, subprocess, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, nullcontext
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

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
THEMA_RESTART_CASE = ('test/quality/tests/integration/test_orchestration.py::'
                      'test_directus_hook_reaches_n8n_and_akeneo_without_manual_destination_sync')
NATIVE_AKENEO_WEBHOOK_QA_SECRET = 'quality-native-akeneo-local-only'
AKENEO_MEDUSA_INGEST_QA_TOKEN = 'quality-akeneo-medusa-ingest-local-only'
AKENEO_MEDUSA_QA_WEBHOOK = 'http://n8n:5678/webhook/akeneo-medusa-events-v1'
AKENEO_MEDUSA_WORKFLOW_ID = 'LibreriaAkeneoMedusaEvents'
ERP_INVENTORY_QA_TOKEN = 'quality-erp-inventory-relay-local-only'
ERP_INVENTORY_QA_WEBHOOK = 'http://n8n:5678/webhook/erpnext-book-inventory-v1'
ERP_INVENTORY_WORKFLOW_ID = 'LibreriaErpInventory07'
# The execution stores references using flatted. Read only the two node outputs
# needed for correlation, omitting the stored webhook headers.
THEMA_ACCEPTED = """
const {DatabaseSync} = require('node:sqlite');
const db = new DatabaseSync('/home/node/.n8n/database.sqlite', {readOnly: true});
const rows = db.prepare(`SELECT d.data FROM execution_data d INNER JOIN execution_entity e ON e.id = d.executionId
  WHERE e.workflowId = 'LibreriaOnixE2E01' AND e.status = 'success' ORDER BY e.id DESC LIMIT 30`).all();
for (const row of rows) {
  const data = JSON.parse(row.data);
  const get = (entry) => typeof entry === 'string' ? data[Number(entry)] : entry;
  const runs = get(get(data[0].resultData).runData);
  const output = (node) => {
    const run = get(get(runs?.[node])?.[0]);
    const main = get(get(run?.data)?.main);
    return get(get(get(main?.[0])?.[0])?.json);
  };
  const event = get(output('Validar evento Directus')?.sourceEvent);
  const keys = get(event?.keys) ?? [];
  const result = output('Evaluar sincronización');
  if (get(event?.collection) === 'book_subjects' &&
      [get(event?.key), ...keys.map(get)].includes(process.argv[1]) &&
      result?.codigo === 202 && result.aceptado === true) {
    console.log('202');
    break;
  }
}
"""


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


def akeneo_qa_sql(compose, sql):
    return compose('exec', '-T', 'mysql', 'mysql', '-uakeneo', '-pakeneo', '-Dakeneo',
                   '--batch', '--skip-column-names', '-e', sql, capture_output=True, text=True).stdout.strip()


def wait_akeneo_webhook_idle(compose):
    deadline = time.monotonic() + 40
    while akeneo_qa_sql(compose, "SELECT COUNT(*) FROM messenger_messages WHERE queue_name = 'default'") != '0':
        if time.monotonic() >= deadline:
            raise RuntimeError('El consumidor de webhooks no drenó los eventos de preparación de Akeneo QA')
        time.sleep(.25)


@contextmanager
def native_akeneo_webhook(compose):
    """Use the installed CE connection and Messenger consumer in disposable QA."""
    connection = "FROM akeneo_connectivity_connection WHERE code = 'quality_medusa_webhook'"
    if akeneo_qa_sql(compose, 'SELECT COUNT(*) ' + connection) == '0':
        # The native CLI prints the generated credentials. No test uses them.
        compose('exec', '-T', '--user', 'www-data', 'akeneo', 'php', 'bin/console',
                'akeneo:connectivity-connection:create', 'quality_medusa_webhook',
                '--flow-type=data_destination', '--no-interaction', stdout=subprocess.DEVNULL)
    assert akeneo_qa_sql(compose, 'SELECT COUNT(*) ' + connection +
                        ' AND user_id <> (SELECT id FROM oro_user WHERE username = \'admin\')') == '1'

    compose('exec', '-T', 'medusa', 'npx', 'medusa', 'exec', './src/scripts/provision-akeneo-product-update-inbox.js')
    enable = (
        f"webhook_enabled = 1, webhook_is_using_uuid = 0, webhook_secret = '{NATIVE_AKENEO_WEBHOOK_QA_SECRET}', "
        f"webhook_url = '{AKENEO_MEDUSA_QA_WEBHOOK}'"
    )
    update = "UPDATE akeneo_connectivity_connection SET {} WHERE code = 'quality_medusa_webhook'"
    # The QA PHP-server image has no Supervisor. Start the same Symfony transport
    # used in production and drain events from setup before enabling the destination.
    akeneo_qa_sql(compose, update.format('webhook_enabled = 0'))
    worker = compose('exec', '-T', '--user', 'www-data', 'akeneo', 'sh', '-c',
                     "php bin/console messenger:consume webhook --env=prod --time-limit=600 --no-interaction "
                     "</dev/null >var/logs/quality-native-webhook.log 2>&1 & printf '%s\\n' \"$!\"",
                     capture_output=True, text=True).stdout.strip()
    if not worker.isdecimal() or int(worker) < 2:
        raise RuntimeError('No se pudo iniciar el consumidor de webhooks de Akeneo QA')
    try:
        wait_akeneo_webhook_idle(compose)
        compose('exec', '-T', '--user', 'www-data', 'akeneo', 'kill', '-0', worker)
        # The private Compose destination is fixture configuration. Use the real
        # runtime sender after this seed without changing Akeneo URL validation.
        akeneo_qa_sql(compose, update.format(enable))
        assert akeneo_qa_sql(compose, 'SELECT webhook_enabled ' + connection +
                            f" AND webhook_url = '{AKENEO_MEDUSA_QA_WEBHOOK}'") == '1'
        yield
    finally:
        try:
            akeneo_qa_sql(compose, update.format('webhook_enabled = 0'))
        finally:
            compose('exec', '-T', '--user', 'www-data', 'akeneo', 'kill', '-TERM', worker)


def wait_akeneo_webhook_ack(compose, event_id, isbn):
    """Require Akeneo's own HTTP 202 record for the first durable event."""
    index = 'akeneo_connectivity_connection_events_api_debug'
    query = json.dumps({
        'size': 12,
        '_source': [
            'level', 'message', 'context.status_code', 'context.event_subscription_url',
            'context.events.event_id', 'context.events.product_identifier',
        ],
        'query': {'bool': {'filter': [
            {'term': {'connection_code': 'quality_medusa_webhook'}},
            {'match_phrase': {'context_flattened': event_id}},
        ]}},
    })
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        result = compose('exec', '-T', 'akeneo', 'curl', '--fail', '--silent', '--show-error',
                         '--max-time', '5', '-X', 'GET', '-H', 'Content-Type: application/json',
                         '--data-binary', query, f'http://elasticsearch:9200/{index}/_search',
                         capture_output=True, text=True, timeout=8)
        hits = json.loads(result.stdout)['hits']['hits']
        delivered = False
        for hit in hits:
            entry = hit['_source']
            context = entry.get('context', {})
            if context.get('event_subscription_url') != AKENEO_MEDUSA_QA_WEBHOOK:
                continue
            if not any(event.get('event_id') == event_id and event.get('product_identifier') == isbn
                       for event in context.get('events', [])):
                continue
            if (
                entry.get('level') == 'info'
                and entry.get('message') == 'The API event request was sent.'
                and context.get('status_code') == 202
            ):
                delivered = True
            else:
                status = context.get('status_code')
                observed = f'HTTP {status}' if isinstance(status, int) else 'sin respuesta'
                raise RuntimeError(
                    f'Akeneo no confirmó HTTP 202 por n8n para {event_id}, ISBN {isbn} ({observed})'
                )
        if delivered:
            return
        time.sleep(.25)
    raise RuntimeError(f'Falta el registro de la confirmación HTTP 202 de Akeneo para {event_id}, ISBN {isbn}')


def wait_for_native_webhook_test_window():
    # The five-minute reconcile-pending-books job snapshots inventory before it
    # reconciles items. Let it do that before QA creates the ISBN, with at least
    # 185 s left before the next pass can pick up the new book.
    interval = 300
    earliest_start, latest_start = 5, 115
    phase = time.time() % interval
    if earliest_start <= phase <= latest_start:
        return

    print('Esperando una ventana entre ejecuciones del conciliador periódico de QA', flush=True)
    deadline = time.monotonic() + 200
    while not earliest_start <= phase <= latest_start:
        delay = (earliest_start - phase) % interval
        if time.monotonic() + delay > deadline:
            raise RuntimeError('No se pudo reservar una ventana para probar el webhook nativo de Akeneo')
        time.sleep(min(delay, 30))
        phase = time.time() % interval


def verify_thema_restart(compose, state, include_medusa, *, native_akeneo=False):
    # The host can restart one disposable service. The test container never gets
    # the Docker socket, and holds the PostgreSQL lock throughout that restart.
    if native_akeneo:
        wait_for_native_webhook_test_window()
    destination = native_akeneo_webhook(compose) if native_akeneo else nullcontext()
    with (
        destination,
        TemporaryDirectory(prefix='thema-restart-', dir=state) as directory,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        handoff = Path(directory)
        request = handoff/'subject'
        restarted = handoff/'restarted'
        medusa_request = handoff/'medusa-request'
        medusa_restarted = handoff/'medusa-restarted'
        followup = handoff/'native-followup'
        followup_ready = handoff/'native-followup-ready'
        native_args = ('-e', f'QUALITY_AKENEO_NATIVE_WEBHOOK_SECRET={NATIVE_AKENEO_WEBHOOK_QA_SECRET}') if native_akeneo else ()
        test = executor.submit(
            compose, 'run', '--rm', '-T', '--no-deps',
            '-e', f'QUALITY_THEMA_RESTART={handoff.name}',
            '-e', f'QUALITY_THEMA_RESTART_MEDUSA={int(include_medusa)}',
            *native_args, 'runner', THEMA_RESTART_CASE, '--integration-path', 'full', '-s',
            timeout=520 if native_akeneo else 400,
        )
        try:
            deadline = time.monotonic() + 200
            while not request.exists():
                if test.done():
                    test.result()
                    raise RuntimeError('La prueba terminó antes de solicitar el reinicio de onix-sync')
                if time.monotonic() >= deadline:
                    raise RuntimeError('Directus no encoló una materia de prueba a tiempo')
                time.sleep(.25)

            subject_id = str(UUID(request.read_text()))
            deadline = time.monotonic() + 25
            while time.monotonic() < deadline:
                evidence = compose('exec', '-T', 'n8n', 'node', '--no-warnings', '-e', THEMA_ACCEPTED,
                                   subject_id, capture_output=True, text=True, timeout=10)
                if evidence.stdout.strip() == '202':
                    break
                time.sleep(.5)
            else:
                raise RuntimeError(f'El flujo 01 no registró HTTP 202 para la materia {subject_id}')

            if native_akeneo:
                # The test still holds the Directus queue lock. At this point
                # Akeneo can drain setup events but cannot see the new materia.
                wait_akeneo_webhook_idle(compose)
            print(f'Flujo 01 confirmó HTTP 202 para {subject_id}; reiniciando onix-sync de QA', flush=True)
            compose('kill', '-s', 'SIGKILL', 'onix-sync', timeout=30)
            compose('--profile', 'catalog', 'up', '-d', '--wait', '--no-deps',
                    '--no-recreate', '--wait-timeout', '60', 'onix-sync', timeout=70)
            restarted.with_suffix('.new').write_text('ok')
            restarted.with_suffix('.new').rename(restarted)
            if native_akeneo:
                deadline = time.monotonic() + 120
                while not medusa_request.exists():
                    if test.done():
                        test.result()
                        raise RuntimeError('La prueba terminó antes de solicitar el reinicio de Medusa')
                    if time.monotonic() >= deadline:
                        raise RuntimeError('Akeneo no entregó su evento al buzón de Medusa QA a tiempo')
                    time.sleep(.25)
                event, isbn = medusa_request.read_text().split()
                native_event_id = str(UUID(event))
                if not re.fullmatch(r'97[89]\d{10}', isbn):
                    raise RuntimeError('El ISBN del primer evento nativo no es válido')
                wait_akeneo_webhook_ack(compose, native_event_id, isbn)
                print(f'Akeneo confirmó HTTP 202 por n8n para {native_event_id}, ISBN {isbn}, dentro de 500 ms',
                      flush=True)
                print(f'Medusa guardó el evento nativo {native_event_id}; reiniciando el backend de QA', flush=True)
                compose('kill', '-s', 'SIGKILL', 'medusa', timeout=30)
                compose('up', '-d', '--wait', '--no-deps', '--no-recreate', '--wait-timeout', '90', 'medusa', timeout=100)
                medusa_restarted.with_suffix('.new').write_text('ok')
                medusa_restarted.with_suffix('.new').rename(medusa_restarted)
                deadline = time.monotonic() + 170
                while not followup.exists():
                    if test.done():
                        test.result()
                        raise RuntimeError('La prueba terminó sin verificar la segunda materia de Akeneo')
                    if time.monotonic() >= deadline:
                        raise RuntimeError('La prueba no solicitó la segunda entrega de Akeneo a tiempo')
                    time.sleep(.25)
                # Exclude delayed native messages from the first source mutation.
                # The next mutation starts only after Akeneo's queue is empty.
                wait_akeneo_webhook_idle(compose)
                followup_ready.with_suffix('.new').write_text('ok')
                followup_ready.with_suffix('.new').rename(followup_ready)
            test.result()
        finally:
            if not restarted.exists():
                restarted.write_text('falló')
            if native_akeneo and not medusa_restarted.exists():
                medusa_restarted.write_text('falló')
            if native_akeneo and not followup_ready.exists():
                followup_ready.write_text('falló')


def prepare_erp_inventory_workflow(compose, root, state):
    """Provision native QA Medusa keys for the unmodified workflow and private import."""
    script = state/'erp-inventory-fixture.cjs'
    keys = state/'erp-inventory-keys.json'
    script.write_text("""
const fs = require('node:fs')
const { createRequire } = require('node:module')
const serverRequire = createRequire('/server/package.json')
const { ContainerRegistrationKeys, Modules } = serverRequire('@medusajs/framework/utils')
const { createApiKeysWorkflow, linkSalesChannelsToApiKeyWorkflow, linkSalesChannelsToStockLocationWorkflow } =
  serverRequire('@medusajs/medusa/core-flows')
exports.default = async ({ container }) => {
  const channelId = 'sc_quality_filosofica'
  if (process.env.QUALITY_TEST_ENV !== 'docker-local-only' ||
      new URL(process.env.DATABASE_URL).hostname !== 'medusa-db' ||
      process.env.FILOSOFICA_SALES_CHANNEL_ID !== channelId) throw Error('Medusa ERP inventory fixture requires local QA')
  const sales = container.resolve(Modules.SALES_CHANNEL)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [channel] = await sales.listSalesChannels({ id: channelId })
  if (!channel) await sales.createSalesChannels({ id: channelId, name: 'Filosofica QA ERP' })
  const { data: [location] } = await query.graph({
    entity: 'stock_location', fields: ['id', 'sales_channels.id'], filters: { name: 'warehouse-co' },
  })
  if (!location.sales_channels.some(channel => channel.id === channelId)) {
    await linkSalesChannelsToStockLocationWorkflow(container).run({ input: { id: location.id, add: [channelId] } })
  }
  const [admin] = await container.resolve(Modules.USER).listUsers({ email: 'admin@example.com' })
  const { result: [literaria, filosofica, publicKey] } = await createApiKeysWorkflow(container).run({ input: {
    api_keys: [
      { title: 'QA ERP Medusa Literaria', type: 'secret', created_by: admin.id },
      { title: 'QA ERP Medusa Filosofica', type: 'secret', created_by: admin.id },
      { title: 'QA ERP Store Filosofica', type: 'publishable', created_by: admin.id },
    ],
  } })
  await linkSalesChannelsToApiKeyWorkflow(container).run({ input: { id: publicKey.id, add: [channelId] } })
  fs.writeFileSync('/runtime/erp-inventory-keys.json', JSON.stringify({
    literaria: literaria.token, filosofica: filosofica.token,
  }), { mode: 0o600 })
  fs.writeFileSync('/runtime/erp-inventory-public-fixture.json', JSON.stringify({
    filosofica_publishable_key: publicKey.token, filosofica_sales_channel_id: channelId,
  }), { mode: 0o644 })
}
""")
    try:
        compose('exec', '-T', 'medusa', 'npx', 'medusa', 'exec', '/runtime/erp-inventory-fixture.cjs')
        native_keys = json.loads(read_private_runtime(compose, '/runtime/erp-inventory-keys.json'))
        if not all(native_keys.get(store, '').startswith('sk_') for store in ('literaria', 'filosofica')):
            raise RuntimeError('Faltan claves API nativas de Medusa QA')
        if native_keys['literaria'] == native_keys['filosofica']:
            raise RuntimeError('Cada tienda debe usar una clave API de Medusa QA distinta')
        credentials = [
            {'id': 'ErpInventoryIngress07', 'name': 'ERPNext · Inventario webhook', 'type': 'httpHeaderAuth',
             'data': {'name': 'Authorization', 'value': f'Bearer {ERP_INVENTORY_QA_TOKEN}'}},
        ]
        for store in ('Literaria', 'Filosofica'):
            value = base64.b64encode((native_keys[store.lower()] + ':').encode()).decode()
            credentials.append({
                'id': f'ErpInventory{store}07', 'name': f'ERPNext · Medusa {store}', 'type': 'httpHeaderAuth',
                'data': {'name': 'Authorization', 'value': f'Basic {value}'},
            })
        compose(*N8N_STDIN_IMPORT, 'import:credentials', input=json.dumps(credentials).encode())
    finally:
        keys.unlink(missing_ok=True)
        script.unlink(missing_ok=True)
    workflow = root/'apps/integraciones/n8n/workflows/07-erpnext-book-inventory.json'
    compose(*N8N_STDIN_IMPORT, 'import:workflow', input=workflow.read_bytes())
    compose('run', '--rm', '-T', '--no-deps', 'n8n', 'publish:workflow', '--id='+ERP_INVENTORY_WORKFLOW_ID)


def prepare_orchestration(compose, include_used=True, *, state=None, native_akeneo=False, erp_inventory=False):
    root = Path(__file__).resolve().parents[2]
    state = state or root/'.local-quality'
    overlay = state/'durable-thema-compose.json'
    environment = {
        'ONIX_DURABLE_THEMA': 'true',
        'EXECUTIONS_DATA_SAVE_ON_SUCCESS': 'all',
    }
    if native_akeneo:
        environment.update({
            'MEDUSA_BASE_URL': 'http://medusa:9000',
            'AKENEO_NATIVE_WEBHOOK_SECRET': NATIVE_AKENEO_WEBHOOK_QA_SECRET,
            'AKENEO_MEDUSA_INGEST_TOKEN': AKENEO_MEDUSA_INGEST_QA_TOKEN,
            'NODE_FUNCTION_ALLOW_BUILTIN': 'crypto',
        })
    overlay.write_text(json.dumps({'services': {'n8n': {'environment': environment}}}))
    compose('run','--rm','-T','--no-deps','tools','node','scripts/provision-thema-sync-queue.mjs')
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
    if native_akeneo:
        relay = root/'apps/integraciones/n8n/workflows/06-akeneo-medusa-events.json'
        compose(*N8N_STDIN_IMPORT, 'import:workflow', input=relay.read_bytes())
        compose('run','--rm','-T','--no-deps','n8n','publish:workflow','--id='+AKENEO_MEDUSA_WORKFLOW_ID)
    if erp_inventory:
        prepare_erp_inventory_workflow(compose, root, state)
    compose('-f',str(overlay),'--profile','orchestration','up','-d','--wait','--wait-timeout','300','n8n')
    compose('run','--rm','-T','--no-deps','tools','npm','run','provision:n8n-webhook')
    verify_thema_restart(compose, state, include_used, native_akeneo=native_akeneo)


def prepare_celesa_intake(compose, state):
    from datetime import datetime
    from zoneinfo import ZoneInfo
    root = Path(__file__).resolve().parents[2]
    # Seed the supplier master as QA administrator; the importer still runs as
    # the restricted purchasing account and never bypasses native permissions.
    supplier = {'doc': {'doctype':'Supplier','supplier_name':'Celesa','supplier_type':'Company',
                        'supplier_group':'All Supplier Groups','default_currency':'EUR','country':'Spain'}}
    exists = compose('exec','-T','--user','frappe','--workdir','/home/frappe/frappe-bench','erpnext',
                     'bench','--site','frontend','execute','frappe.client.get_count','--kwargs',
                     json.dumps({'doctype':'Supplier','filters':{'name':'Celesa'}}), capture_output=True, text=True)
    if exists.stdout.strip() in ('','0'):
        compose('exec','-T','--user','frappe','--workdir','/home/frappe/frappe-bench','erpnext',
                'bench','--site','frontend','execute','frappe.client.insert','--kwargs',json.dumps(supplier))
    elif exists.stdout.strip() != '1':
        raise RuntimeError('No se pudo confirmar el proveedor Celesa de QA')
    today = datetime.now(ZoneInfo('America/Bogota')).date().isoformat()
    fx_exists = compose('exec','-T','--user','frappe','--workdir','/home/frappe/frappe-bench','erpnext',
        'bench','--site','frontend','execute','frappe.client.get_count','--kwargs',
        json.dumps({'doctype':'Book Daily FX','filters':{'run_date':today}}),capture_output=True,text=True)
    if fx_exists.stdout.strip() in ('','0'):
        compose('exec','-T','--user','frappe','--workdir','/home/frappe/frappe-bench','erpnext',
            'bench','--site','frontend','execute','frappe.client.insert','--kwargs',json.dumps({'doc':{
                'doctype':'Book Daily FX','run_date':today,'trm':4000,'usd_per_eur':1.1,'eur_cop':4400,
                'valid_from':today,'valid_to':today,'ecb_date':today}}))
    elif fx_exists.stdout.strip() != '1':
        raise RuntimeError('No se pudo confirmar la tasa sintética de QA')
    # The standard ONIX bootstrap predates the publisher-enrichment collections.
    # Install their real source/outbox fields in disposable Directus, without
    # replacing its HTTP API or weakening Medusa's completed-enrichment rule.
    compose('run','--rm','-T','--no-deps','tools','node','--input-type=module','-e', """
import {clientFromEnvironment} from './src/directus-client.mjs';
const c=clientFromEnvironment();await c.login();
const fields=[['isbn13','string'],['publisher','string'],['supplier','string'],['erp_item_code','string'],['erp_import','string'],
 ['source_title','string'],['source_metadata','json'],['extraction_status','string'],['attempt_count','integer'],['run_id','uuid'],
 ['started_at','timestamp'],['heartbeat_at','timestamp'],['finished_at','timestamp'],['result_message','text'],
 ['source_url','text'],['book_id','uuid'],['extracted_data','json']].map(([field,type])=>({field,type,meta:{interface:type==='json'?'input-code':'input'},schema:{
 ...(field==='isbn13'?{is_unique:true,is_nullable:false}:{}),...(field==='extraction_status'?{default_value:'pending'}:{})}}));
const exists=(await c.request('/collections')).data.some(r=>r.collection==='pending_books');
if(!exists) await c.request('/collections',{method:'POST',body:{collection:'pending_books',schema:{name:'pending_books'},meta:{icon:'manage_search'},fields:[
 {field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid']}},...fields]}});
else {const current=(await c.request('/fields/pending_books')).data;for(const f of fields) if(!current.some(x=>x.field===f.field)) await c.request('/fields/pending_books',{method:'POST',body:f});}
console.log('Esquema nativo de pendientes editoriales listo en QA');
""")
    # Created privately by the Medusa container; the Linux host may have a
    # different UID. Reuse the container reader without relaxing file modes.
    fixture = json.loads(read_private_runtime(compose, '/runtime/fixture.json'))
    overlay = state/'celesa-store-compose.json'
    overlay.write_text(json.dumps({'services':{'onix-sync':{'environment':{
        'DIRECTUS_URL':'http://directus:8055','DIRECTUS_EMAIL':'admin@example.com','DIRECTUS_PASSWORD':'Quality-Directus-local-2026!',
        'CELESA_STORE_ENDPOINTS':json.dumps({
        'literaria':{'api_url':'http://medusa:9000','publishable_key':fixture['publishable_key'],
                     'public_url':'http://storefront:8000','page_template':'/co/producto/{handle}',
                     'region_id':fixture['region_id']}})}}}}))
    compose('-f',str(overlay),'up','-d','--wait','--force-recreate','onix-sync')
    workflow = json.loads((root/'apps/integraciones/n8n/workflows/05-celesa-intake.json').read_text())
    workflow.update(id='QualityCelesaIntake05', active=False)
    http = next(node for node in workflow['nodes'] if node['type'].endswith('.httpRequest'))
    http['parameters']['url'] = 'http://erpnext:8080/api/method/bookstore_imports.celesa_intake.process_receipt'
    http['parameters'].update(sendHeaders=True, headerParameters={'parameters':[{'name':'Host','value':'frontend'}]})
    for node in workflow['nodes']:
        if node['name']=='Guardar evidencia en ERP':
            node['parameters']['url']='http://erpnext:8080/api/method/bookstore_imports.celesa_intake.record_verification'
            node['parameters'].update(sendHeaders=True,headerParameters={'parameters':[{'name':'Host','value':'frontend'}]})
    path = state/'celesa-workflow.json'
    credentials = state/'celesa-credentials.json'
    path.write_text(json.dumps(workflow))
    credentials.touch(mode=0o600)
    credentials.write_text(json.dumps([
        {'id':'CelesaIntakeHeader','name':'Celesa intake webhook','type':'httpHeaderAuth','data':{'name':'Authorization','value':'Bearer quality-celesa-local-only'}},
        {'id':'CelesaErpHeader','name':'Celesa ERP service','type':'httpHeaderAuth','data':{'name':'Authorization','value':'token quality-erp-key:quality-erp-api-secret-local-only'}},
        {'id':'CelesaSyncHeader','name':'Celesa catalog status','type':'httpHeaderAuth','data':{'name':'Authorization','value':'Bearer quality-local-sync-secret'}},
    ]))
    try:
        compose('stop','n8n')
        import_private_n8n(compose,'import:credentials','/runtime/celesa-credentials.json')
        compose('run','--rm','-T','--no-deps','n8n','import:workflow','--input=/runtime/celesa-workflow.json')
        compose('run','--rm','-T','--no-deps','n8n','publish:workflow','--id=QualityCelesaIntake05')
        compose('--profile','orchestration','up','-d','--wait','n8n')
        for key, value in [('celesa_intake_webhook_url','http://n8n:5678/webhook/celesa-intake-v1'),
                           ('celesa_intake_webhook_token','quality-celesa-local-only')]:
            compose('exec','-T','--user','frappe','--workdir','/home/frappe/frappe-bench','erpnext',
                    'bench','--site','frontend','set-config',key,value)
    finally:
        credentials.unlink(missing_ok=True)
        path.unlink(missing_ok=True)

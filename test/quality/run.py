#!/usr/bin/env python3
"""One deterministic Docker entry point. Never reads production .env files."""
import argparse, hashlib, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
STATE=ROOT/'.local-quality'
PATHS=json.loads((ROOT/'test/quality/paths.json').read_text())
ENV={**os.environ,'COMPOSE_BAKE':'false','COMPOSE_PROJECT_NAME':'literaria-quality','DOCKER_BUILDKIT':'1'}
# Mount the common Git directory at its original absolute path so .git files
# in linked worktrees keep resolving inside the QA runner. Resolve it only when
# orchestrating Compose: the runner imports this module in its own unit tests,
# and the repository metadata is intentionally not required inside that image.
COMPOSE=['docker','compose','--project-name','literaria-quality','-f',str(ROOT/'test/quality/compose.yaml')]

def ensure_git_common_dir():
    if not ENV.get('QUALITY_GIT_COMMON_DIR'):
        ENV['QUALITY_GIT_COMMON_DIR']=subprocess.check_output(
            ['git','-C',str(ROOT),'rev-parse','--path-format=absolute','--git-common-dir'],
            text=True).strip()

def png_dimensions(path):
    header=path.read_bytes()[:24]
    if len(header)!=24 or header[:8]!=b'\x89PNG\r\n\x1a\n' or header[12:16]!=b'IHDR':
        raise RuntimeError(f'Captura PNG inválida: {path}')
    return int.from_bytes(header[16:20],'big'),int.from_bytes(header[20:24],'big')

def run(args, **kwargs):
    if args[0]=='docker' and 'build' in args:
        context=subprocess.check_output(['docker','context','show'],text=True).strip()
        ENV['DOCKER_CONTEXT']=context
        ENV.pop('BUILDX_BUILDER',None)
    return subprocess.run(args,cwd=ROOT,env=ENV,check=True,**kwargs)

def compose(*args, **kwargs):
    ensure_git_common_dir()
    return run(COMPOSE+list(args),**kwargs)

@contextmanager
def phase(name):
    start=time.monotonic()
    try:yield
    finally:print(f'Quality phase {name}: {time.monotonic()-start:.1f}s',flush=True)

def read_json(path):return json.loads(path.read_text()) if path.exists() else {}

def clear_runtime():
    for name in ('runtime.json','fixture.json','source.json','ready.json'):(STATE/name).unlink(missing_ok=True)

def build_images(path='core'):
    STATE.mkdir(exist_ok=True)
    (STATE/'reports').mkdir(exist_ok=True)
    run(['docker','info'],stdout=subprocess.DEVNULL)
    stop=[]
    if path not in ('catalog','directus-akeneo','full'):stop+=['onix-sync','akeneo','mysql','elasticsearch']
    if path not in ('erp-medusa','full'):stop+=['erpnext','erp-db','erp-redis']
    if path!='full':stop+=['n8n']
    if path in ('directus-medusa','directus-akeneo','erp-medusa'):stop+=['storefront-tls','storefront']
    if path=='directus-akeneo':stop+=['medusa','medusa-db','redis']
    if stop:compose('stop',*stop)
    extra=read_json(STATE/'runtime.json')
    ENV.update(extra)
    from pr_gate import fingerprint
    ENV['QUALITY_SOURCE_HASH']=fingerprint()
    # Build layers are reused. Only this test project's services and volumes are touched.
    if os.environ.get('QUALITY_PREBUILT')=='1':
        required_images=['tools','python'] if path=='directus-akeneo' else ['backend-base','backend','tools','python','storefront','backend-unit']
        for image in required_images:
            info=run(['docker','image','inspect',f'libreria-quality-{image}:local'],capture_output=True,text=True)
            actual=json.loads(info.stdout)[0]['Config'].get('Labels',{}).get('org.literaria.source-hash')
            if actual!=ENV['QUALITY_SOURCE_HASH']:raise RuntimeError(f'Imagen {image} de otras fuentes: reconstruir antes de validar')
    else:
        if path!='directus-akeneo':
            run(['docker','build','--platform','linux/amd64','--label','org.literaria.source-hash='+ENV['QUALITY_SOURCE_HASH'],'-t','libreria-quality-backend-base:local','apps/libreria/backend'])
        compose('build',*(['tools','runner'] if path=='directus-akeneo' else ['tools','medusa','runner']))

def configure_thema_qa():
    # Override only the disposable QA project. The model endpoint stays on its private network.
    overlay = STATE/'thema-compose.json'
    overlay.write_text(json.dumps({'services': {
        'directus': {'environment': {
            'N8N_THEMA_WEBHOOK_URL': 'http://n8n:5678/webhook/onix-thema-v1',
            'FLOWS_ENV_ALLOW_LIST': 'N8N_DIRECTUS_WEBHOOK_URL,DIRECTUS_WEBHOOK_SECRET,N8N_THEMA_WEBHOOK_URL',
        }},
        'onix-sync': {'environment': {
            'DIRECTUS_URL': 'http://directus:8055',
            'DIRECTUS_EMAIL': 'admin@example.com',
            'DIRECTUS_PASSWORD': 'Quality-Directus-local-2026!',
            'THEMA_PROVISION_ON_START': 'true',
        }},
        'anthropic-fixture': {
            'image': 'libreria-quality-tools:local',
            'entrypoint': ['node', '/fixture/fake-anthropic.mjs'],
            'volumes': [str(ROOT/'test/quality/scripts/fake-anthropic.mjs') + ':/fixture/fake-anthropic.mjs:ro'],
            'healthcheck': {
                'test': ['CMD', 'node', '-e', "fetch('http://localhost:4010/health').then(r=>process.exit(r.ok?0:1))"],
                'interval': '2s', 'timeout': '3s', 'retries': 20,
            },
        },
    }}))
    if str(overlay) not in COMPOSE:
        COMPOSE.extend(['-f', str(overlay)])


def configure_akeneo_native_qa():
    from extras import AKENEO_MEDUSA_INGEST_QA_TOKEN

    overlay = STATE/'akeneo-native-compose.json'
    overlay.write_text(json.dumps({'services': {'medusa': {'environment': {
        'AKENEO_MEDUSA_INGEST_TOKEN': AKENEO_MEDUSA_INGEST_QA_TOKEN,
    }}}}))
    if str(overlay) not in COMPOSE:
        COMPOSE.extend(['-f', str(overlay)])


def configure_erp_inventory_qa():
    from extras import ERP_INVENTORY_QA_TOKEN, ERP_INVENTORY_QA_WEBHOOK

    overlay = STATE/'erp-inventory-compose.json'
    overlay.write_text(json.dumps({'services': {
        'erpnext': {'environment': {
            'ERP_INVENTORY_RELAY_STORES': 'filosofica,literaria',
            'N8N_ERP_INVENTORY_WEBHOOK_URL': ERP_INVENTORY_QA_WEBHOOK,
            'N8N_ERP_INVENTORY_WEBHOOK_TOKEN': ERP_INVENTORY_QA_TOKEN,
        }},
        'medusa': {'environment': {'FILOSOFICA_SALES_CHANNEL_ID': 'sc_quality_filosofica'}},
        'n8n': {'environment': {
            'ERP_INVENTORY_MEDUSA_LITERARIA_URL': 'http://medusa:9000',
            'ERP_INVENTORY_MEDUSA_FILOSOFICA_URL': 'http://medusa:9000',
        }},
        'runner': {'volumes': ['erp-logs:/erp-logs:ro']},
    }}))
    if str(overlay) not in COMPOSE:
        COMPOSE.extend(['-f', str(overlay)])


def prepare_thema_qa():
    from extras import import_private_n8n

    workflow_id = 'QualityThema04'
    model_id = 'QualityAnthropic04'
    workflow_path = STATE/'thema-workflow.json'
    credential_path = STATE/'thema-provider.json'
    workflow = json.loads((ROOT/'apps/integraciones/n8n/workflows/04-thema-clasificacion.json').read_text())
    workflow.update(id=workflow_id, active=False)
    workflow.pop('versionId', None)
    model, = (node for node in workflow['nodes'] if node['type'].endswith('.lmChatAnthropic'))
    model['credentials'] = {'anthropicApi': {'id': model_id, 'name': 'Anthropic QA'}}
    workflow_path.write_text(json.dumps(workflow))
    credential_path.touch(mode=0o600)
    credential_path.write_text(json.dumps([{
        'id': model_id, 'name': 'Anthropic QA', 'type': 'anthropicApi',
        'data': {'apiKey': 'qa-synthetic-only', 'url': 'http://anthropic-fixture:4010'},
    }]))
    try:
        compose('up', '-d', '--wait', '--wait-timeout', '60', 'anthropic-fixture')
        compose('stop', 'n8n')
        compose('run', '--rm', '-T', '--no-deps', 'n8n', 'import:workflow', '--input=/runtime/thema-workflow.json')
        import_private_n8n(compose, 'import:credentials', '/runtime/thema-provider.json')
        compose('run', '--rm', '-T', '--no-deps', 'n8n', 'publish:workflow', '--id='+workflow_id)
        compose('--profile', 'orchestration', 'up', '-d', '--wait', '--wait-timeout', '300', 'n8n')
    finally:
        credential_path.unlink(missing_ok=True)
        workflow_path.unlink(missing_ok=True)


def start_services(path='core', services=None, thema=False, native_akeneo=False, erp_inventory=False):
    selected = set(PATHS[path]['services']) if services is None else set(services)
    thema = thema or path == 'full'
    native_akeneo = native_akeneo or path == 'full'
    erp_inventory = erp_inventory or path == 'full'
    (STATE/'tls').mkdir(exist_ok=True)
    if thema:
        configure_thema_qa()
    if native_akeneo:
        configure_akeneo_native_qa()
    if erp_inventory:
        configure_erp_inventory_qa()
    compose('run','--rm','-T','--no-deps','--entrypoint','openssl','runner','req','-x509','-newkey','rsa:2048','-nodes','-keyout','/workspace/.local-quality/tls/key.pem','-out','/workspace/.local-quality/tls/cert.pem','-days','14','-subj','/CN=storefront-tls','-addext','subjectAltName=DNS:storefront-tls,DNS:localhost',stderr=subprocess.DEVNULL)
    with phase('directus'):
        compose('up','-d','--wait','--wait-timeout','600','directus')
        compose('run','--rm','-T','--no-deps','tools','npm','run','bootstrap')
        compose('run','--rm','-T','--no-deps','tools','node','/quality/install-content-index.mjs')
        compose('run','--rm','-T','--no-deps','tools','node','/quality/seed-directus.mjs')
    if 'akeneo' in selected:
        from extras import prepare_catalog
        with phase('catalog'):prepare_catalog(compose,ENV,STATE)
        if 'medusa' not in selected and 'storefront' not in selected and 'erpnext' not in selected:
            if 'n8n' in selected:
                from extras import prepare_orchestration
                prepare_orchestration(compose, include_used=False)
                if thema:
                    prepare_thema_qa()
            (STATE/'ready.json').write_text(json.dumps({'path':path,'timestamp':time.time()}))
            return
    if 'erpnext' in selected:
        # From PR #50: only the independent stores start here. The worker still
        # starts after Medusa and Directus have their fixtures.
        compose('--profile','erp','up','-d','erp-db','erp-redis')
    medusa_start=time.monotonic()
    compose('up','-d','--wait','--wait-timeout','600','medusa')
    compose('exec','-T','medusa','npx','medusa','exec','/quality/bootstrap-medusa.cjs')
    # CLI user creation is one-time; authentication failure is never swallowed.
    probe=subprocess.run(COMPOSE+['exec','-T','medusa','node','-e',"fetch('http://localhost:9000/auth/user/emailpass',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@example.com',password:'Quality-Medusa-local-2026!'})}).then(r=>process.exit(r.ok?0:2))"],cwd=ROOT,env=ENV)
    if probe.returncode==2:compose('exec','-T','medusa','npx','medusa','user','-e','admin@example.com','-p','Quality-Medusa-local-2026!')
    elif probe.returncode:raise RuntimeError('No se pudo comprobar el usuario local de Medusa')
    compose('exec','-T','medusa','npx','medusa','exec','/quality/seed-medusa.cjs')
    print(f'Quality phase medusa: {time.monotonic()-medusa_start:.1f}s',flush=True)
    if 'erpnext' in selected:
        from extras import prepare_erp
        with phase('erp'):prepare_erp(compose,ENV,STATE)
    if 'storefront' in selected:
        with phase('storefront'):
            if os.environ.get('QUALITY_PREBUILT') != '1':
                build_args = ['--build-arg', 'STOREFRONT_CHECKS=literaria'] if path == 'impact' else []
                compose('build', *build_args, 'storefront')
            compose('up','-d','--wait','--force-recreate','--wait-timeout','600','storefront-tls')
    if 'n8n' in selected:
        from extras import prepare_orchestration
        with phase('orchestration'):
            options = {'erp_inventory': True} if erp_inventory else {}
            prepare_orchestration(compose, native_akeneo=native_akeneo, **options)
            if 'erpnext' in selected:
                from extras import prepare_celesa_intake
                prepare_celesa_intake(compose, STATE)
            if thema:
                prepare_thema_qa()
    (STATE/'ready.json').write_text(json.dumps({'path':path,'timestamp':time.time()}))

def prepare(path='core',parallel=None):
    """Builds images, then starts services; parallel() runs alongside the services."""
    with phase('build'):build_images(path)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending=pool.submit(parallel) if parallel else None
        start_services(path)
        if pending:pending.result()

def tests(suite,path,smoke=False,update=False):
    report_dir=Path(os.environ.get('QUALITY_REPORT_DIR','.local-quality/reports'))
    (ROOT/report_dir).mkdir(parents=True,exist_ok=True)
    if suite=='visual':
        # Invalidate first: even a failed baseline attempt cannot leave prior
        # approval evidence behind.
        (ROOT/report_dir/'visual-evidence.json').unlink(missing_ok=True)
        if update:
            (STATE/'reports/visual-evidence.json').unlink(missing_ok=True)
        visual_dir=ROOT/report_dir/'visual'
        if visual_dir.exists():
            for artifact in visual_dir.rglob('*.png'):artifact.unlink()
        # Search suggestions are visual fixture state, while their write path is
        # exercised by separate contract tests. Repeated visual runs must start
        # from the same empty local-only aggregate.
        compose('exec','-T','medusa-db','psql','-U','quality','-d','quality',
                '-v','ON_ERROR_STOP=1','-c','TRUNCATE TABLE search_vote')
    if path in ('erp-medusa','full') and suite in ('all','integration'):
        if path == 'full':
            # A standalone test invocation still needs the ERP worker log mounted.
            configure_erp_inventory_qa()
        compose('exec','-T','-u','frappe','-w','/home/frappe/frappe-bench','erpnext','bench','--site','frontend','execute','bookstore_imports.local_inventory_integration_tests.run')
        compose('exec','-T','medusa','npx','medusa','exec','/quality/test-local-stock-guard.cjs')
        compose('exec','-T','medusa','npx','medusa','exec','/quality/test-local-supply.cjs')
    marker=PATHS[path]['markers']
    if suite=='all':marker=f'({marker}) and not visual'
    if smoke:marker=f'({marker}) and smoke'
    args=['run','--rm','-T','--no-deps','-e','QUALITY_REPORT_DIR='+str(report_dir),'runner']
    args+=['test/quality/tests' if suite=='all' else f'test/quality/tests/{suite}','-m',marker,'--integration-path',path,'--junitxml',str(report_dir/f'{suite}.xml'),'--tracing','retain-on-failure','--screenshot','only-on-failure','--output',str(report_dir/f'{suite}-browser')]
    if update:args+=['--update-visuals']
    report=ROOT/report_dir/f'{suite}.xml'
    report.unlink(missing_ok=True)
    with phase(f'tests {suite}'):compose(*args)
    from results import require_executed
    require_executed(report)
    evidence_names=[]
    if suite in ('contracts','all'):evidence_names.append('contracts-evidence.json')
    if suite in ('integration','all'):evidence_names.append('integration-evidence.json')
    if suite in ('e2e','all'):evidence_names.append('e2e-evidence.json')
    if suite in ('performance','all'):evidence_names.append('performance-evidence.json')
    if suite=='visual' and not update:evidence_names.append('visual-evidence.json')
    if evidence_names:
        from pr_gate import fingerprint, git
        relative = report.relative_to(ROOT)
        evidence = {
            'version': 1,
            'source_hash': fingerprint(),
            'head': git(ROOT, 'rev-parse', 'HEAD'),
            'path': path,
            'artifact': relative.as_posix(),
            'artifact_sha256': hashlib.sha256(report.read_bytes()).hexdigest(),
        }
        for evidence_name in evidence_names:
            payload={**evidence}
            if evidence_name=='visual-evidence.json':
                payload['baseline_update']=False
                payload['visual_artifacts']=[]
                # Each store's captures mirror its reference folder (filosofica/...).
                visual_dir=ROOT/report_dir/'visual'
                for actual in sorted(visual_dir.rglob('*.png')):
                    if actual.name.endswith('.diff.png'):continue
                    name=actual.relative_to(visual_dir).as_posix()
                    baseline=ROOT/'test/quality/baselines'/name
                    width,height=png_dimensions(actual)
                    payload['visual_artifacts'].append({
                        'name':name,
                        'actual_sha256':hashlib.sha256(actual.read_bytes()).hexdigest(),
                        'baseline_sha256':hashlib.sha256(baseline.read_bytes()).hexdigest(),
                        'width':width,'height':height,
                    })
            (report.parent/evidence_name).write_text(json.dumps(payload,indent=2)+'\n')

def unit():
    with phase('unit'):unit_suites()

def unit_suites():
    if os.environ.get('QUALITY_PREBUILT')!='1':
        run(['docker','build','--platform','linux/amd64','--target','builder','-t','libreria-quality-backend-unit:local','apps/libreria/backend'])
    run(['docker','run','--rm','--network','none','libreria-quality-backend-unit:local','pnpm','run','test:unit'])
    compose('run','--rm','-T','--no-deps','tools','env','DIRECTUS_STORAGE_LOCATION=s3','sh','-c','npm test')
    compose('run','--rm','-T','--no-deps','tools','sh','-c','cd /app/integraciones/n8n && npm test')
    run(['docker','run','--rm','--network','none',
         '--mount',f'type=bind,src={ROOT / "apps/libreria/mercadopago"},target=/quality-plugin,readonly',
         '--mount',f'type=bind,src={ROOT / "test/quality/scripts/test-payment-plugin.sh"},target=/quality-plugin-tests.sh,readonly',
         'libreria-quality-backend-unit:local','sh','/quality-plugin-tests.sh'])
    compose('run','--rm','-T','--no-deps','--entrypoint','python','-e',
            'PYTHONPATH=/workspace/apps/inventario/bookstore_imports:/workspace/apps/inventario/scripts','runner',
            '-m','unittest','discover','-s','apps/inventario/scripts/tests/unit','-p','test_*py')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['up','down','test','ci','all','baseline','unit'])
    parser.add_argument('--path',choices=list(PATHS),default='core')
    parser.add_argument('--suite',choices=['all','contracts','integration','e2e','visual','performance'],default='all')
    args=parser.parse_args()
    start=time.monotonic()
    if args.command=='down':compose('--profile','tools','--profile','tests','--profile','catalog','--profile','erp','--profile','orchestration','down','--remove-orphans','-v');clear_runtime();return
    if args.command in ('ci','all'):
        compose('--profile','tools','--profile','tests','--profile','catalog','--profile','erp','--profile','orchestration','down','--remove-orphans','-v')
        clear_runtime()
    # Unit suites need only built images, so they run while services start.
    with_unit=args.command=='ci' or (args.command=='all' and args.path!='directus-akeneo')
    if args.command in ('up','ci','all'):prepare(args.path,parallel=unit if with_unit else None)
    if args.command in ('test','ci','all','baseline'):
        if not (STATE/('source.json' if args.path=='directus-akeneo' else 'fixture.json')).exists():raise RuntimeError('Primero ejecuta make qa-up')
        if args.command=='ci':
            tests('unit','core')
            for suite in ['contracts','integration','e2e','visual','performance']:
                tests(suite,args.path,smoke=suite not in ('contracts','integration','e2e','performance'))
        else:
            if with_unit:
                tests('unit','core')
            if args.suite=='all' and args.command!='baseline' and args.path not in ('directus-medusa','directus-akeneo','erp-medusa'):
                tests('visual',args.path)
            tests('visual' if args.command=='baseline' else args.suite,args.path,update=args.command=='baseline')
    if args.command=='unit':
        (STATE/'reports').mkdir(exist_ok=True,parents=True)
        compose('build','runner');compose('run','--rm','-T','--no-deps','runner','test/quality/tests/unit','--junitxml','.local-quality/reports/unit.xml')
    print(f'Quality {args.command}: {time.monotonic()-start:.1f}s')

if __name__=='__main__':
    try:main()
    except (subprocess.CalledProcessError,RuntimeError) as error:
        print(f'Quality falló: {error}',file=sys.stderr)
        if STATE.exists():
            try:
                with (STATE/'reports/docker.log').open('w') as output:compose('logs','--no-color','--tail','150',stdout=output,stderr=subprocess.STDOUT)
            except Exception:pass
        raise SystemExit(1)

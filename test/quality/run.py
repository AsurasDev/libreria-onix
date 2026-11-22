#!/usr/bin/env python3
"""One deterministic Docker entry point. Never reads production .env files."""
import argparse, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
STATE=ROOT/'.local-quality'
PATHS=json.loads((ROOT/'test/quality/paths.json').read_text())
ENV={**os.environ,'COMPOSE_BAKE':'false','COMPOSE_PROJECT_NAME':'literaria-quality','DOCKER_BUILDKIT':'1'}
COMPOSE=['docker','compose','--project-name','literaria-quality','-f',str(ROOT/'test/quality/compose.yaml')]

def run(args, **kwargs):
    if args[0]=='docker' and 'build' in args:
        context=subprocess.check_output(['docker','context','show'],text=True).strip()
        ENV['DOCKER_CONTEXT']=context
        ENV.pop('BUILDX_BUILDER',None)
    return subprocess.run(args,cwd=ROOT,env=ENV,check=True,**kwargs)

def compose(*args, **kwargs):return run(COMPOSE+list(args),**kwargs)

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

def start_services(path='core'):
    (STATE/'tls').mkdir(exist_ok=True)
    compose('run','--rm','-T','--no-deps','--entrypoint','openssl','runner','req','-x509','-newkey','rsa:2048','-nodes','-keyout','/workspace/.local-quality/tls/key.pem','-out','/workspace/.local-quality/tls/cert.pem','-days','14','-subj','/CN=storefront-tls','-addext','subjectAltName=DNS:storefront-tls,DNS:localhost',stderr=subprocess.DEVNULL)
    with phase('directus'):
        compose('up','-d','--wait','--wait-timeout','600','directus')
        compose('run','--rm','-T','--no-deps','tools','npm','run','bootstrap')
        compose('run','--rm','-T','--no-deps','tools','node','/quality/install-content-index.mjs')
        compose('run','--rm','-T','--no-deps','tools','node','/quality/seed-directus.mjs')
    if path in ('catalog','directus-akeneo','full'):
        from extras import prepare_catalog
        with phase('catalog'):prepare_catalog(compose,ENV,STATE)
        if path=='directus-akeneo':
            (STATE/'ready.json').write_text(json.dumps({'path':path,'timestamp':time.time()}))
            return
    if path in ('erp-medusa', 'full'):
        # Only the independent stores start here. The worker still starts after
        # Medusa and Directus have their fixtures and are ready to receive writes.
        compose('--profile', 'erp', 'up', '-d', 'erp-db', 'erp-redis')
    medusa_start=time.monotonic()
    compose('up','-d','--wait','--wait-timeout','600','medusa')
    compose('exec','-T','medusa','npx','medusa','exec','/quality/bootstrap-medusa.cjs')
    # CLI user creation is one-time; authentication failure is never swallowed.
    probe=subprocess.run(COMPOSE+['exec','-T','medusa','node','-e',"fetch('http://localhost:9000/auth/user/emailpass',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@example.com',password:'Quality-Medusa-local-2026!'})}).then(r=>process.exit(r.ok?0:2))"],cwd=ROOT,env=ENV)
    if probe.returncode==2:compose('exec','-T','medusa','npx','medusa','user','-e','admin@example.com','-p','Quality-Medusa-local-2026!')
    elif probe.returncode:raise RuntimeError('No se pudo comprobar el usuario local de Medusa')
    compose('exec','-T','medusa','npx','medusa','exec','/quality/seed-medusa.cjs')
    print(f'Quality phase medusa: {time.monotonic()-medusa_start:.1f}s',flush=True)
    if path in ('erp-medusa','full'):
        from extras import prepare_erp
        with phase('erp'):prepare_erp(compose,ENV,STATE)
    if path=='full':
        from extras import prepare_orchestration
        with phase('orchestration'):prepare_orchestration(compose)
    if path not in ('directus-medusa','directus-akeneo','erp-medusa'):
        with phase('storefront'):
            compose('up','-d','--wait','--force-recreate','--wait-timeout','600','storefront-tls')
    (STATE/'ready.json').write_text(json.dumps({'path':path,'timestamp':time.time()}))

def prepare(path='core',with_unit=False):
    """Check the harness first, then run application units alongside service startup."""
    with phase('build'):build_images(path)
    if with_unit:
        tests('unit','core')
    if path in ('core', 'medusa-storefront', 'catalog', 'full') and os.environ.get('QUALITY_PREBUILT') != '1':
        with phase('storefront build'):
            compose('build', 'storefront')
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending=pool.submit(unit) if with_unit else None
        start_services(path)
        if pending:pending.result()

def tests(suite,path,smoke=False,update=False,unit_already_run=False):
    if path in ('erp-medusa','full') and suite in ('all','integration'):
        compose('exec','-T','-u','frappe','-w','/home/frappe/frappe-bench','erpnext','bench','--site','frontend','execute','bookstore_imports.local_inventory_integration_tests.run')
        compose('exec','-T','medusa','npx','medusa','exec','/quality/test-local-stock-guard.cjs')
        compose('exec','-T','medusa','npx','medusa','exec','/quality/test-local-supply.cjs')
    report_dir=Path(os.environ.get('QUALITY_REPORT_DIR','.local-quality/reports'))
    (ROOT/report_dir).mkdir(parents=True,exist_ok=True)
    marker=PATHS[path]['markers']
    if suite=='all':marker=f'({marker}) and not visual'
    if smoke:marker=f'({marker}) and smoke'
    args=['run','--rm','-T','--no-deps','-e','QUALITY_REPORT_DIR='+str(report_dir),'runner']
    args+=['test/quality/tests' if suite=='all' else f'test/quality/tests/{suite}','--integration-path',path,'--junitxml',str(report_dir/f'{suite}.xml'),'--tracing','retain-on-failure','--screenshot','only-on-failure','--output',str(report_dir/f'{suite}-browser')]
    if suite != 'unit':
        args += ['-m', marker]
    if suite == 'all' and unit_already_run:
        args += ['--ignore=test/quality/tests/unit']
    if update:args+=['--update-visuals']
    report=ROOT/report_dir/f'{suite}.xml'
    report.unlink(missing_ok=True)
    with phase(f'tests {suite}'):compose(*args)
    from results import require_executed
    require_executed(report)

def unit():
    with phase('unit'):unit_suites()

def unit_suites():
    if os.environ.get('QUALITY_PREBUILT')!='1':
        run(['docker','build','--platform','linux/amd64','--target','builder','-t','libreria-quality-backend-unit:local','apps/libreria/backend'])
    run(['docker','run','--rm','--network','none','libreria-quality-backend-unit:local','pnpm','run','test:unit'])
    compose('run','--rm','-T','--no-deps','tools','env','DIRECTUS_STORAGE_LOCATION=s3','sh','-c','node --test test/*.test.mjs')
    compose('run','--rm','-T','--no-deps','tools','sh','-c','cd /app/integraciones/n8n && npm test')
    run(['docker','run','--rm','--network','none',
         '--mount',f'type=bind,src={ROOT / "apps/libreria/mercadopago"},target=/quality-plugin,readonly',
         '--mount',f'type=bind,src={ROOT / "test/quality/scripts/test-payment-plugin.sh"},target=/quality-plugin-tests.sh,readonly',
         'libreria-quality-backend-unit:local','sh','/quality-plugin-tests.sh'])
    compose('run','--rm','-T','--no-deps','--entrypoint','python','runner',
            '-m','unittest','discover','-s','apps/inventario/scripts','-p','test_*py')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['up','down','test','ci','all','baseline','unit'])
    parser.add_argument('--path',choices=list(PATHS),default='core')
    parser.add_argument('--suite',choices=['all','contracts','integration','e2e','visual','performance'],default='all')
    args=parser.parse_args()
    # Mount the common Git directory at its original absolute path so .git files
    # in linked worktrees keep resolving inside the QA runner.
    ENV['QUALITY_GIT_COMMON_DIR']=subprocess.check_output(
        ['git','-C',str(ROOT),'rev-parse','--path-format=absolute','--git-common-dir'],
        text=True).strip()
    start=time.monotonic()
    if args.command=='down':compose('--profile','tools','--profile','tests','--profile','catalog','--profile','erp','--profile','orchestration','down','--remove-orphans','-v');clear_runtime();return
    if args.command in ('ci','all'):
        compose('--profile','tools','--profile','tests','--profile','catalog','--profile','erp','--profile','orchestration','down','--remove-orphans','-v')
        clear_runtime()
    # Unit suites need only built images, so they run while services start.
    with_unit=args.command=='ci' or (args.command=='all' and args.path!='directus-akeneo')
    if args.command in ('up','ci','all'):prepare(args.path,with_unit=with_unit)
    if args.command in ('test','ci','all','baseline'):
        if not (STATE/('source.json' if args.path=='directus-akeneo' else 'fixture.json')).exists():raise RuntimeError('Primero ejecuta make qa-up')
        if args.command=='ci':
            for suite in ['contracts','integration','e2e','visual','performance']:tests(suite,args.path,smoke=True)
        else:
            if args.suite=='all' and args.command!='baseline' and args.path not in ('directus-medusa','directus-akeneo','erp-medusa'):
                tests('visual',args.path)
            tests('visual' if args.command=='baseline' else args.suite,args.path,update=args.command=='baseline',unit_already_run=with_unit)
    if args.command=='unit':
        compose('build', 'runner')
        tests('unit', 'core')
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

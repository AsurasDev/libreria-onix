#!/usr/bin/env python3
"""PR wrapper and pre-push policy. A receipt is valid only for these exact sources."""
import argparse, hashlib, json, os, subprocess, sys, time
from pathlib import Path
ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
STATE=ROOT/'.local-quality'
RECEIPT=STATE/'pr-receipt.json'
REQUIRED=['unit','contracts','integration','e2e','visual','performance','pact-consumer','pact-provider']


def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()


def fingerprint(root=ROOT):
    if not (root/'.git').exists():raise RuntimeError('Falta el checkout del monorepo')
    staged=subprocess.check_output(['git','-C',str(root),'ls-files','--stage','-z']).split(b'\0')
    if any(row.startswith(b'160000 ') for row in staged):
        raise RuntimeError('El monorepo no admite submódulos: falta importar su código')
    digest=hashlib.sha256(git(root,'rev-parse','HEAD').encode())
    files=subprocess.check_output(['git','-C',str(root),'ls-files','-z','--cached','--others','--exclude-standard']).split(b'\0')
    for value in sorted(set(files)):
        if not value:continue
        relative=os.fsdecode(value);path=root/relative
        digest.update((relative+'\0').encode())
        if path.is_symlink():digest.update(('link:'+os.readlink(path)).encode())
        elif path.is_file():
            digest.update(str(path.stat().st_mode & 0o777).encode())
            with path.open('rb') as source:
                for chunk in iter(lambda:source.read(1024*1024),b''):digest.update(chunk)
        elif path.is_dir():raise RuntimeError(f'Proyecto sin importar: {relative}')
        else:digest.update(b'<deleted>')
    return digest.hexdigest()



def impact_plan(base, head=None):
    command = [sys.executable, str(ROOT/'.agent-workflow/test_scope.py'),
               '--root', str(ROOT), '--base', base, '--trusted-base', '--plan']
    if head:
        command += ["--head", head]
    return json.loads(subprocess.check_output(command, cwd=ROOT, text=True))


def classify(paths):
    normalized=[str(p).replace('\\','/').removeprefix('./') for p in paths]
    full=(
        'apps/inventario/','apps/inventario/','apps/libreria/mercadopago/','projects.json','.gitmodules','test/quality/extras.py','test/quality/compose.yaml','test/quality/run.py',
        'test/quality/pr_gate.py','test/quality/paths.json','test/quality/tests/conftest.py',
        'test/quality/tests/integration/test_erp.py','test/quality/tests/integration/test_orchestration.py',
        'test/quality/docker/erpnext-entrypoint.sh','.github/workflows/quality.yml','apps/integraciones/n8n/',
        'apps/catalogo-libros/src/n8n-webhook-flow.mjs','apps/catalogo-libros/scripts/provision-n8n-webhook-flow.mjs',
        'apps/libreria/backend/src/api/admin/erpnext/',
        'apps/libreria/backend/src/workflows/inventory-book/reconcile-policy.ts',
        'apps/libreria/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
        'apps/libreria/backend/medusa-config.ts',
    )
    catalog=(
        'apps/pim/','apps/catalogo-libros/src/','apps/catalogo-libros/schema/',
        'apps/catalogo-libros/scripts/bootstrap-directus.mjs','apps/catalogo-libros/scripts/sync-akeneo',
        'apps/catalogo-libros/server.mjs','apps/catalogo-libros/package',
        'test/quality/tests/integration/test_catalog.py','test/quality/catalog.py',
        'apps/libreria/backend/src/workflows/inventory-book/',
        'apps/libreria/backend/src/subscribers/reconcile-inventory-book.ts',
    )
    if any(p.startswith(full) for p in normalized):return 'full'
    if any(p.startswith(catalog) for p in normalized):return 'catalog'
    return 'core'


def changed_paths(base='origin/main',repo=ROOT):
    # Unknown history is never interpreted as "nothing changed".
    try:
        ancestor=git(repo,'merge-base',base,'HEAD')
        return git(repo,'diff','--name-only',ancestor,'HEAD').splitlines()
    except subprocess.CalledProcessError:return ['test/quality/run.py']


def clean(repo):
    if git(repo,'status','--porcelain','--untracked-files=all'):
        raise RuntimeError(f'Antes de crear un PR o hacer push, guarda los cambios en commits: {repo.name}')


def valid_receipt(receipt,source_hash,required_path='core',now=None,plan=None):
    now=time.time() if now is None else now
    covers={'harness':{'harness'},'review-only':{'review-only'},'component':{'component'},'core':{'core'},'catalog':{'core','catalog'},'full':{'core','catalog','full'}}
    if required_path == 'review-only':
        evidence = receipt.get('review_required') is True and receipt.get('passed') == []
    elif required_path == 'harness':
        evidence = receipt.get('passed') == ['harness-unit']
    elif required_path == 'component':
        evidence = receipt.get('passed') == ['component-checks'] and bool(receipt.get('components'))
    else:
        evidence = set(REQUIRED)<=set(receipt.get('passed',[]))
        if plan is not None:
            evidence = evidence and receipt.get('pacts_verified') == pact_participants(plan, required_path)
    return (receipt.get('source_hash')==source_hash and evidence
            and (plan is None or receipt.get('plan')==plan)
            and required_path in covers.get(receipt.get('path'),set())
            and 0<=now-receipt.get('finished_at',0)<=24*3600)


def pact_participants(plan, path):
    everyone = ['literaria', 'filosofica', 'segundazo', 'n8n']
    if not plan or plan.get('mode') != 'integration' or path != plan.get('integration_path'):
        return everyone
    selected = plan.get('pacts')
    if not isinstance(selected, list) or not selected or any(p not in everyone for p in selected):
        return everyone
    return sorted(set(selected))


def verify_pacts(plan, path):
    participants = pact_participants(plan, path)
    subprocess.run(['npm', 'ci', '--prefix', 'test/pact'], cwd=ROOT, check=True)
    subprocess.run(['node', 'test/pact/run.mjs', 'all', *participants], cwd=ROOT, check=True,
                   env={**os.environ, 'QUALITY_TEST_ENV': 'docker-local-only'})
    return participants


def validate_or_run(path='core',force=False,base='origin/main',plan=None):
    start_hash=fingerprint()
    previous=json.loads(RECEIPT.read_text()) if RECEIPT.exists() else {}
    if not force and valid_receipt(previous,start_hash,path,plan=plan):
        print('PR gate: recibo vigente para estas fuentes exactas ('+path+').');return
    RECEIPT.unlink(missing_ok=True)
    # CI is the small, mandatory core suite. A changed integration boundary runs `all` on
    # its real path instead: it repeats the unit suites and selects every core smoke test.
    if path == 'review-only':
        STATE.mkdir(exist_ok=True)
        RECEIPT.write_text(json.dumps({'source_hash':start_hash,'path':path,'passed':[],
            'review_required':True,'plan':plan,'finished_at':time.time()},indent=2))
        print('PR gate: cambio documental; requiere revisión humana. Pruebas no aplicables.')
        return
    if path == 'harness':
        subprocess.run([sys.executable, str(ROOT/'test/quality/run.py'), 'unit'], cwd=ROOT, check=True)
        if fingerprint() != start_hash:
            raise RuntimeError('Sources changed during harness verification')
        STATE.mkdir(exist_ok=True)
        RECEIPT.write_text(json.dumps({'source_hash': start_hash, 'path': path,
            'passed': ['harness-unit'], 'plan': plan, 'finished_at': time.time()}, indent=2))
        return
    if path == 'component':
        plan = plan or impact_plan(base)
        if plan['mode'] != 'component':
            raise RuntimeError('Component plan changed; repeat validation')
        subprocess.run([sys.executable,str(ROOT/'.agent-workflow/selected_checks.py'),
                        '--base',base],cwd=ROOT,check=True)
        if fingerprint()!=start_hash:
            raise RuntimeError('Sources changed during component verification')
        STATE.mkdir(exist_ok=True)
        RECEIPT.write_text(json.dumps({'source_hash':start_hash,'path':path,
            'passed':['component-checks'],'components':plan['components'],'plan':plan,
            'finished_at':time.time()},indent=2))
        return
    command=['ci'] if path=='core' else ['all','--path',path]
    subprocess.run([sys.executable,str(ROOT/'test/quality/run.py'),*command],cwd=ROOT,check=True)
    participants = verify_pacts(plan, path)
    if fingerprint()!=start_hash:raise RuntimeError('Las fuentes cambiaron durante las pruebas. Repite la validación.')
    STATE.mkdir(exist_ok=True)
    RECEIPT.write_text(json.dumps({'source_hash':start_hash,'path':path,'passed':REQUIRED,'pacts_verified':participants,'plan':plan,'finished_at':time.time()},indent=2))


def install_hooks():
    repositories=[ROOT]
    expected='.githooks'
    previous_paths={str(Path(line.removeprefix('worktree '))/'.githooks')
                    for line in git(ROOT,'worktree','list','--porcelain').splitlines()
                    if line.startswith('worktree ')}
    for repo in repositories:
        current=subprocess.run(['git','-C',str(repo),'config','--get','core.hooksPath'],capture_output=True,text=True).stdout.strip()
        if not current:
            hooks=Path(git(repo,'rev-parse','--path-format=absolute','--git-path','hooks'))
            active=[p.name for p in hooks.glob('*') if p.is_file() and not p.name.endswith('.sample') and os.access(p,os.X_OK)]
            if active:raise RuntimeError(f'{repo.name} tiene hooks Git propios ({active}); integrar el gate sin desactivarlos.')
        if current and current!=expected and current not in previous_paths:raise RuntimeError(f'{repo.name} tiene hooks propios ({current}); integrar el gate sin sustituirlos.')
    for repo in repositories:
        subprocess.run(['git','-C',str(repo),'config','--local','core.hooksPath',expected],check=True)
    print('Hook pre-push instalado en la raíz del monorepo.')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['check','create-pr','pre-push','install','plan','source-hash','pacts'])
    parser.add_argument('--repo',type=Path,default=ROOT)
    parser.add_argument('--base',default='origin/main')
    parser.add_argument('--path',choices=['core','catalog','full'])
    parser.add_argument('--head')
    parser.add_argument('--force',action='store_true')
    args,forward=parser.parse_known_args()
    if args.command=='install':install_hooks();return
    if args.command=='source-hash':print(fingerprint());return
    repo=args.repo.resolve()
    if repo!=ROOT:raise RuntimeError('Crea el PR desde la raíz del monorepo')
    if args.command == 'pacts':
        plan = impact_plan(args.base, args.head)
        verify_pacts(plan, args.path or plan.get('integration_path'))
        return
    plan = impact_plan(args.base)
    selected = plan['mode'] if plan['mode'] in {'review-only','component','harness'} else plan['integration_path']
    path=args.path or selected
    if args.command=='plan':print(path);return
    if args.command in ('create-pr','pre-push'):clean(repo)
    validate_or_run(path,args.force,args.base,plan)
    if args.command=='create-pr':
        if forward and forward[0]=='--':forward=forward[1:]
        subprocess.run(['gh','pr','create',*forward],cwd=repo,check=True)

if __name__=='__main__':
    try:main()
    except (RuntimeError,subprocess.CalledProcessError,ValueError) as error:
        print(f'PR bloqueado: {error}',file=sys.stderr);raise SystemExit(1)

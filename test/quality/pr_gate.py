#!/usr/bin/env python3
"""PR wrapper and pre-push policy. A receipt is valid only for these exact sources,
or for later commits that change record documents and nothing else."""
import argparse, hashlib, json, os, subprocess, sys, time
from datetime import datetime
from pathlib import Path
ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
STATE=ROOT/'.local-quality'
RECEIPT=STATE/'pr-receipt.json'
COVERAGE_SUMMARY=STATE/'coverage/summary.json'
COVERAGE_MINIMUM=90
COVERAGE_APPS={
    'backend','literaria','filosofica','segundazo','catalogo','mercadopago',
    'n8n','monitoring','inventario','enriquecimiento','gate','pim',
}
REQUIRED=['unit','contracts','integration','e2e','visual','performance',
          'pact-consumer','pact-provider','contract-coverage',
          'integration-coverage','e2e-coverage','visual-coverage',
          'performance-coverage','coverage']


# These documents are outside the inputs to builds and tests. Editing only their
# contents can preserve a receipt for the same impact plan (see record_only_update).
RECORD_DOCUMENTS=frozenset({'AGENTS.md','PROGRESS.md','docs/plantillas/akeneo-railway-template/ESTADO.md'})
RECORD_FOLDERS=frozenset({'docs/validaciones'})


def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()


def record_document(path):
    folder,_,name=path.rpartition('/')
    return path in RECORD_DOCUMENTS or (folder in RECORD_FOLDERS and name.endswith('.md'))


def fingerprint(root=ROOT):
    """Exact sources: HEAD plus every tracked and untracked file."""
    if not (root/'.git').exists():raise RuntimeError('Falta el checkout del monorepo')
    return _digest(root,git(root,'rev-parse','HEAD'),skip=lambda relative:False)


def record_free_fingerprint(root=ROOT):
    """Every file except record documents, without HEAD."""
    return _digest(root,'record-free',skip=record_document)


def _digest(root,seed,skip):
    if not (root/'.git').exists():raise RuntimeError('Falta el checkout del monorepo')
    staged=subprocess.check_output(['git','-C',str(root),'ls-files','--stage','-z']).split(b'\0')
    if any(row.startswith(b'160000 ') for row in staged):
        raise RuntimeError('El monorepo no admite submódulos: falta importar su código')
    digest=hashlib.sha256(seed.encode())
    files=subprocess.check_output(['git','-C',str(root),'ls-files','-z','--cached','--others','--exclude-standard']).split(b'\0')
    for value in sorted(set(files)):
        if not value:continue
        relative=os.fsdecode(value);path=root/relative
        if skip(relative):continue
        digest.update((relative+'\0').encode())
        if path.is_symlink():digest.update(('link:'+os.readlink(path)).encode())
        elif path.is_file():
            digest.update(str(path.stat().st_mode & 0o777).encode())
            with path.open('rb') as source:
                for chunk in iter(lambda:source.read(1024*1024),b''):digest.update(chunk)
        elif path.is_dir():raise RuntimeError(f'Proyecto sin importar: {relative}')
        else:digest.update(b'<deleted>')
    return digest.hexdigest()



def impact_plan(base):
    command = [sys.executable, str(ROOT/'.agent-workflow/test_scope.py'),
               '--root', str(ROOT), '--base', base, '--trusted-base', '--plan']
    return json.loads(subprocess.check_output(command, cwd=ROOT, text=True))


def bootstrap_plan(plan):
    """A v1 base demanding full validation, accepted only while main lacks v2."""
    return 'version' not in plan and plan.get('mode') == 'full' and plan.get('base_policy') == 1


PUSH_BASES = ('origin/develop', 'origin/main')


def push_base(repo):
    """Base a push is validated against: `git config qa.base`, else the closest integration branch.

    A push does not say where its PR will go. The branch it was cut from is the one with the
    fewest commits ahead of it; on a tie develop wins. The plan still comes from that base's
    trusted policy, so choosing the base never lets the change classify itself.
    """
    configured = subprocess.run(['git', '-C', str(repo), 'config', '--get', 'qa.base'],
                                capture_output=True, text=True).stdout.strip()
    if configured:
        return configured
    ahead = {}
    for base in PUSH_BASES:
        counted = subprocess.run(['git', '-C', str(repo), 'rev-list', '--count', base + '..HEAD'],
                                 capture_output=True, text=True)
        if counted.returncode == 0:
            ahead[base] = int(counted.stdout)
    return min(ahead, key=ahead.get) if ahead else 'origin/main'


def clean(repo):
    if git(repo,'status','--porcelain','--untracked-files=all'):
        raise RuntimeError(f'Antes de crear un PR o hacer push, guarda los cambios en commits: {repo.name}')


def valid_coverage(summary,head,now=None,expected=None):
    now=time.time() if now is None else now
    try:
        measured=datetime.fromisoformat(summary['measured_at'].replace('Z','+00:00')).timestamp()
        rows=summary['results']
        names=[row['app'] for row in rows]
        raw_pass=all(
            row.get('status')=='passed'
            and row['lines']['total']>0
            and row['lines']['covered']*100>=COVERAGE_MINIMUM*row['lines']['total']
            and row['functions']['total']>0
            and row['functions']['covered']*100>=COVERAGE_MINIMUM*row['functions']['total']
            and row['branches']['total']>0
            and row.get('branch_observation')=={'status':'measured'}
            and row.get('branch_percent')==round(
                100*row['branches']['covered']/row['branches']['total'],2)
            and row['branches']['covered']*100
            >=COVERAGE_MINIMUM*row['branches']['total']
            for row in rows
        )
        return (summary.get('commit')==head
                and summary.get('worktree_dirty') is False
                and summary.get('minimum',0)>=COVERAGE_MINIMUM
                and summary.get('branch_minimum',0)>=COVERAGE_MINIMUM
                and summary.get('function_minimum',0)>=COVERAGE_MINIMUM
                and len(names)==len(set(names))
                and set(names)==(COVERAGE_APPS if expected is None else set(expected))
                and raw_pass
                and 0<=now-measured<=24*3600)
    except (KeyError,TypeError,ValueError,OverflowError):
        return False


def require_coverage(expected=None):
    clean(ROOT)
    try:summary=json.loads(COVERAGE_SUMMARY.read_text())
    except (OSError,json.JSONDecodeError) as error:
        raise RuntimeError('Falta cobertura vigente: ejecuta make coverage-app-deps, make coverage-deps y make coverage-unit') from error
    if not valid_coverage(summary,git(ROOT,'rev-parse','HEAD'),expected=expected):
        raise RuntimeError('La cobertura no acredita 90 % de líneas, ramas y funciones por app sobre este HEAD limpio; repite make coverage-unit')
    return hashlib.sha256(COVERAGE_SUMMARY.read_bytes()).hexdigest()


def valid_receipt(receipt,source_hash,required_path='core',now=None,plan=None):
    now=time.time() if now is None else now
    covers={'review-only':{'review-only'},'component':{'component'},'core':{'core'},'catalog':{'core','catalog'},'full':{'core','catalog','full'}}
    if required_path == 'review-only':
        evidence = receipt.get('review_required') is False and receipt.get('passed') == []
    elif required_path == 'impact':
        evidence = bool(plan and plan.get('version') == 2 and receipt.get('coverage_summary_sha256') and set(receipt.get('passed', [])) == {'impact','coverage'})
        covers['impact'] = {'impact'}
    elif required_path == 'component':
        evidence = set(receipt.get('passed',[])) == {'component-checks','coverage'} and bool(receipt.get('components'))
    else:
        evidence = set(REQUIRED)<=set(receipt.get('passed',[]))
    return (receipt.get('source_hash')==source_hash and evidence
            and (plan is None or without_records(receipt.get('plan'))==without_records(plan))
            and required_path in covers.get(receipt.get('path'),set())
            and 0<=now-receipt.get('finished_at',0)<=24*3600)


def without_records(plan):
    """The plan lists changed paths; record documents never change what it selects."""
    if not isinstance(plan,dict) or 'reasons' not in plan or plan.get('mode')=='blocked':return plan
    return {**plan,'reasons':[path for path in plan['reasons'] if not record_document(path)]}


def record_only_update(receipt,root=ROOT):
    """The validated commit is an ancestor of HEAD and only record documents differ since."""
    head,expected=receipt.get('head'),receipt.get('record_free_hash')
    if not head or not expected:return False
    ancestor=subprocess.run(['git','-C',str(root),'merge-base','--is-ancestor',head,'HEAD'],capture_output=True)
    return ancestor.returncode==0 and record_free_fingerprint(root)==expected


def identity(start_hash):
    return {'source_hash':start_hash,'head':git(ROOT,'rev-parse','HEAD'),
            'record_free_hash':record_free_fingerprint()}


def validate_or_run(path='core',force=False,base='origin/main',plan=None):
    start_hash=fingerprint()
    previous=json.loads(RECEIPT.read_text()) if RECEIPT.exists() else {}
    if not force and valid_receipt(previous,start_hash,path,plan=plan):
        print('PR gate: recibo vigente para estas fuentes exactas ('+path+').');return
    if (not force and previous.get('source_hash') and valid_receipt(previous,previous['source_hash'],path,plan=plan)
            and record_only_update(previous)):
        print('PR gate: recibo vigente; desde la validación solo cambiaron documentos de registro ('+path+').');return
    RECEIPT.unlink(missing_ok=True)
    if path == 'review-only':
        STATE.mkdir(exist_ok=True)
        RECEIPT.write_text(json.dumps({**identity(start_hash),'path':path,'passed':[],
            'review_required':False,'plan':plan,'finished_at':time.time()},indent=2))
        print('PR gate: cambio documental; pruebas de aplicación no aplicables. Checks automáticos vigentes.')
        return
    if path == 'impact':
        if not plan or not plan.get('coverage') or plan['mode'] not in {'component', 'integration'}:
            raise RuntimeError('Invalid impact plan')
        from impact_run import execute
        clean(ROOT)
        summary = json.loads(COVERAGE_SUMMARY.read_text()) if COVERAGE_SUMMARY.is_file() else {}
        if not valid_coverage(summary, git(ROOT,'rev-parse','HEAD'), expected=plan['coverage']):
            subprocess.run(['make', 'coverage-unit', 'COVERAGE_APPS='+' '.join(plan['coverage'])], cwd=ROOT, check=True)
        coverage_digest = require_coverage(plan['coverage'])
        subprocess.run([sys.executable, '.agent-workflow/selected_checks.py', '--base', base], cwd=ROOT, check=True)
        participants = plan['pacts']
        if participants:
            subprocess.run(['npm', 'ci', '--prefix', 'test/pact'], cwd=ROOT, check=True)
            subprocess.run(['node', 'test/pact/run.mjs', 'consumer', *participants], cwd=ROOT, check=True)
        def providers():
            subprocess.run(['node', 'test/pact/run.mjs', 'provider', *participants], cwd=ROOT,
                           env={**os.environ,'QUALITY_TEST_ENV':'docker-local-only'}, check=True)
        execute(plan, providers if participants else None)
        if fingerprint() != start_hash:
            raise RuntimeError('Las fuentes cambiaron durante la validación')
        RECEIPT.parent.mkdir(exist_ok=True)
        RECEIPT.write_text(json.dumps({**identity(start_hash),
            'finished_at':time.time(), 'path':path, 'plan':plan, 'passed':['impact','coverage'],
            'coverage_summary_sha256':coverage_digest}, indent=2))
        return
    if path not in {'core','catalog','full'}:
        raise RuntimeError('Invalid manual path: '+path)
    coverage_digest=require_coverage()
    if plan is not None and bootstrap_plan(plan):
        if path != 'full':
            raise RuntimeError('Invalid bootstrap plan')
        # make verify-full runs the adapters first; the bootstrap PR gate must too.
        subprocess.run([sys.executable,'.agent-workflow/selected_checks.py','--base',base],cwd=ROOT,check=True)
    command=['ci'] if path=='core' else ['all','--path',path]
    subprocess.run([sys.executable,str(ROOT/'test/quality/run.py'),*command],cwd=ROOT,check=True)
    subprocess.run(['npm','ci','--prefix','test/pact'],cwd=ROOT,check=True)
    subprocess.run(['node','test/pact/run.mjs','all'],cwd=ROOT,check=True,
                   env={**os.environ,'QUALITY_TEST_ENV':'docker-local-only'})
    subprocess.run([sys.executable,str(ROOT/'test/quality/contract_coverage.py'),
                    '--source-hash',start_hash],cwd=ROOT,check=True)
    subprocess.run([sys.executable,str(ROOT/'test/quality/integration_coverage.py'),
                    '--path',path,'--source-hash',start_hash],cwd=ROOT,check=True)
    subprocess.run([sys.executable,str(ROOT/'test/quality/e2e_coverage.py'),
                    '--source-hash',start_hash,'--base',base],cwd=ROOT,check=True)
    subprocess.run([sys.executable,str(ROOT/'test/quality/visual_coverage.py'),
                    '--source-hash',start_hash,'--base',base],cwd=ROOT,check=True)
    subprocess.run([sys.executable,str(ROOT/'test/quality/performance_coverage.py'),
                    '--path',path,'--source-hash',start_hash,'--base',base],cwd=ROOT,check=True)
    if fingerprint()!=start_hash:raise RuntimeError('Las fuentes cambiaron durante las pruebas. Repite la validación.')
    STATE.mkdir(exist_ok=True)
    RECEIPT.write_text(json.dumps({**identity(start_hash),'path':path,'passed':REQUIRED,
        'coverage_summary_sha256':coverage_digest,'plan':plan,'finished_at':time.time()},indent=2))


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


def joint_plan(assembly, root, transferred=()):
    """Recompute the diff on the assembled tree using only its base policy."""
    import check_projects
    import multirepo
    check_projects.check(root)
    # The build contexts embed copies of the same agent. Different revisions
    # must not silently change the metrics emitted by one storefront.
    for path in json.loads((root/'projects.json').read_text())['required_build_inputs']:
        if '/telemetry/' in path and (root/path).read_bytes() != (root/'apps/monitoring/agent'/Path(path).name).read_bytes():
            raise RuntimeError('Copia de telemetría incompatible: ' + path)
    paths, relocated = set(), set()
    sources = assembly['sources']
    split = all(store in sources for store in multirepo.STORES)
    migrating = split and all(sources[store]['base'] is None for store in multirepo.STORES)
    for role, source in sources.items():
        for name in source['changes']:
            if role == 'central' and name in transferred:
                # Only the trusted central base can attest a complete relocation.
                # The assembly must actually contain each exportable replacement.
                if multirepo.exportable(name) and not (root/name).is_file():
                    raise RuntimeError('Falta archivo trasladado: ' + name)
                continue
            if role in multirepo.STORE_REPOSITORIES and name in multirepo.STORE_REPO_FILES:
                # These files configure the standalone repo. Its npm versions are
                # verified against the integration workspace at assembly time.
                continue
            if migrating and role == 'frontends' and multirepo.store_path(name):
                relocated.add(multirepo.PREFIX + name)
                continue
            target = multirepo.mapped_path(role, name, split=split)
            if not target or not multirepo.exportable(name):
                raise RuntimeError(f'Cambio sin representar en el ensamblaje de {role}: {name}')
            if migrating and role in multirepo.STORE_REPOSITORIES:
                relocated.add(target)
            else:
                paths.add(target)
    base = assembly['base']
    policy = subprocess.check_output(['git','show',base+':.agent-workflow/test_scope.py'], cwd=root)
    command = [sys.executable,'-','--root',str(root),'--base',base,'--head',assembly['head'],'--plan']
    plan = json.loads(subprocess.check_output(command, input=policy, cwd=root))
    if plan.get('version') != 2 or plan.get('mode') not in {'review-only','component','integration'}:
        raise RuntimeError('Impacto conjunto bloqueado: ' + ', '.join(plan.get('reasons', [])))
    reasons = set(plan.get('reasons', []))
    if not reasons or paths | (relocated & reasons) != reasons:
        raise RuntimeError('El plan no cubre los cambios de los orígenes')
    return {**plan,'policy_revision':base}


def joint_evidence(assembly, root, plan):
    """Bind the regular gate's evidence to the exact revisions and retained artifacts."""
    folder = root/'.local-quality'
    receipt = json.loads((folder/'pr-receipt.json').read_text())
    kind = 'review-only' if plan['mode']=='review-only' else 'impact'
    if (receipt.get('head') != assembly['head'] or receipt.get('plan') != plan
            or not valid_receipt(receipt, fingerprint(root), kind, plan=plan)):
        raise RuntimeError('El recibo del ensamblaje no está vigente para estas fuentes')
    evidence = {'assembly':assembly, 'receipt':receipt}
    if kind=='impact':
        coverage = (folder/'coverage/summary.json').read_bytes()
        if (hashlib.sha256(coverage).hexdigest()!=receipt['coverage_summary_sha256']
                or not valid_coverage(json.loads(coverage), assembly['head'], expected=plan['coverage'])):
            raise RuntimeError('Cobertura del ensamblaje ausente, alterada o caducada')
        if plan['scenarios']:
            from impact_run import verify_cases
            report = folder/'reports/impact.xml'
            verify_cases(report, plan['scenarios'])
            evidence['junit_sha256'] = hashlib.sha256(report.read_bytes()).hexdigest()
    return evidence


def joint_gate(command, manifest_path, destination):
    """Never replace the monorepo receipt with evidence from a synthetic commit."""
    # A parent adapter or Git hook can point Make/Git at a different checkout.
    inherited = {'MAKEFLAGS','MFLAGS','MAKEOVERRIDES','MAKEFILES','GNUMAKEFLAGS','MAKELEVEL',
                 'REPO_ROOT','BASE','RISK','DIFF_GUARD','SMOKE','COVERAGE_APPS'}
    saved = {k:v for k,v in os.environ.items() if k in inherited or k.startswith('GIT_')}
    try:
        for key in saved:
            del os.environ[key]
        return _joint_gate(command, manifest_path, destination)
    finally:
        os.environ.update(saved)


def _joint_gate(command, manifest_path, destination):
    import multirepo
    manifest = json.loads(manifest_path.read_text())
    root = multirepo.destination_path(destination)
    folder = root/'.local-quality'
    origin = folder/'assembly.json'
    seal = folder/'joint-receipt.json'
    if command=='joint-prepare':
        assembly = multirepo.materialize(manifest, root)
        folder.mkdir(exist_ok=True)
        origin.write_text(json.dumps(assembly, indent=2))
        return joint_plan(assembly, root)
    assembly = json.loads(origin.read_text())
    multirepo.verify(manifest, root, assembly)
    plan = joint_plan(assembly, root)
    if command=='joint-check':
        seal.unlink(missing_ok=True)
        subprocess.run(['make','qa-pr-check','BASE='+assembly['base']], cwd=root, check=True)
        multirepo.verify(manifest, root, assembly)
        if json.loads(manifest_path.read_text()) != manifest or json.loads(origin.read_text()) != assembly:
            raise RuntimeError('El manifiesto cambió durante las verificaciones')
    evidence = joint_evidence(assembly, root, plan)
    if command=='joint-check':
        seal.write_text(json.dumps(evidence, indent=2))
    elif json.loads(seal.read_text()) != evidence:
        raise RuntimeError('El recibo conjunto no corresponde al ensamblaje')
    return plan



def pinned_command(base, target, plan=None, force=False):
    """Run the original adapters on a reproducible checkout, retaining the central identity."""
    import multirepo
    from contextlib import contextmanager

    @contextmanager
    def isolated():
        inherited = {k: v for k, v in os.environ.items()
                     if k.startswith('GIT_') or k in {'MAKEFLAGS', 'MAKEOVERRIDES', 'MFLAGS', 'MAKELEVEL',
                     'MAKEFILES', 'GNUMAKEFLAGS', 'REPO_ROOT', 'BASE', 'RISK', 'DIFF_GUARD', 'SMOKE', 'COVERAGE_APPS'}}
        try:
            for key in inherited:
                del os.environ[key]
            yield
        finally:
            os.environ.update(inherited)

    with isolated():
        clean(ROOT)
        start = fingerprint()
        STATE.mkdir(exist_ok=True)
        manifest, dest, assembly = multirepo.pinned_assembly(ROOT, base)
        if target != 'qa-pr-check':
            subprocess.run(['make',target,'BASE='+assembly['base']],cwd=dest,check=True)
            multirepo.verify(manifest,dest,assembly)
            return
        expected = joint_plan(assembly,dest,plan.get('transfer',()))
        for key in ('components','routes','scenarios','coverage','pacts','services'):
            if not set(plan[key]) <= set(expected[key]):
                raise RuntimeError('El ensamblaje no cubre el impacto central: ' + key)
        RECEIPT.unlink(missing_ok=True)
        if force:
            (dest/'.local-quality/pr-receipt.json').unlink(missing_ok=True)
        subprocess.run(['make',target,'BASE='+assembly['base']],cwd=dest,check=True)
        multirepo.verify(manifest,dest,assembly)
        evidence = joint_evidence(assembly,dest,expected)
        if start != fingerprint() or plan != impact_plan(base):
            raise RuntimeError('Las fuentes centrales cambiaron durante el ensayo')
        (dest/'.local-quality/joint-receipt.json').write_text(json.dumps(evidence,indent=2))
        proof = evidence['receipt']
        RECEIPT.write_text(json.dumps({**identity(start),'path':'impact','passed':['impact','coverage'],
            'finished_at':proof['finished_at'],'coverage_summary_sha256':proof['coverage_summary_sha256'],
            'plan':plan,'joint':evidence},indent=2))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['assembled','check','create-pr','pre-push','install','plan','source-hash',
                                           'joint-prepare','joint-check','joint-verify'])
    parser.add_argument('--manifest',type=Path)
    parser.add_argument('--assembly',type=Path)
    parser.add_argument('--repo',type=Path,default=ROOT)
    parser.add_argument('--base')
    parser.add_argument('--path',choices=['core','catalog','full'])
    parser.add_argument('--force',action='store_true')
    args,forward=parser.parse_known_args()
    if args.command.startswith('joint-'):
        if (not args.manifest or not args.assembly or forward or args.force or args.base
                or args.path or args.repo!=ROOT):
            parser.error('El control conjunto requiere solo --manifest y --assembly')
        print(json.dumps(joint_gate(args.command,args.manifest,args.assembly),ensure_ascii=False))
        return
    if args.manifest or args.assembly:
        parser.error('Las opciones de ensamblaje solo se admiten en los controles conjuntos')
    if args.command=='install':install_hooks();return
    if args.command=='source-hash':print(fingerprint());return
    repo=args.repo.resolve()
    if repo!=ROOT:raise RuntimeError('Crea el PR desde la raíz del monorepo')
    if args.base is None:
        args.base = push_base(repo) if args.command == 'pre-push' else 'origin/main'
        if args.command == 'pre-push':print(f'Base del gate: {args.base} (fija otra con git config qa.base <rama>)',file=sys.stderr)
    pinned = (ROOT/'test/quality/multirepo.json').is_file() and not git(ROOT,'ls-files','--','apps/libreria/backend/package.json')
    if args.command=='assembled':
        targets = {'verify-quick','verify-normal','verify-full','clone','deps','coverage-app-deps',
                   'coverage-unit','coverage-deps','pact-deps'}
        if not pinned or len(forward)!=1 or forward[0] not in targets or args.path or args.force:
            parser.error('Destino de ensamblaje no permitido')
        pinned_command(args.base,forward[0])
        return
    if args.path:
        if args.command != 'check':
            raise RuntimeError('Un recorrido explícito solo se admite en una ejecución manual')
        validate_or_run(args.path, True, args.base)
        return
    plan = impact_plan(args.base)
    if bootstrap_plan(plan):
        path = 'full'
    elif plan.get('mode') not in {'component', 'integration', 'review-only'} or plan.get('version') != 2:
        raise RuntimeError('Clasificación requerida: ' + '; '.join(plan.get('reasons', [])))
    else:
        path = 'review-only' if plan['mode'] == 'review-only' else 'impact'
    if args.command=='plan':print(json.dumps(plan));return
    if args.command in ('create-pr','pre-push'):clean(repo)
    if path == 'review-only':
        subprocess.run(['make','verify-low','BASE='+args.base],cwd=ROOT,check=True)
    if plan.get('transfer') and not pinned:
        raise RuntimeError('El traslado exige fuentes comerciales fijadas')
    if pinned and path=='impact':
        pinned_command(args.base,'qa-pr-check',plan,args.force)
    else:
        validate_or_run(path,args.force,args.base,plan)
    if args.command=='create-pr':
        if forward and forward[0]=='--':forward=forward[1:]
        subprocess.run(['gh','pr','create',*forward],cwd=repo,check=True)

if __name__=='__main__':
    try:main()
    except (RuntimeError,subprocess.CalledProcessError,ValueError,OSError,KeyError,TypeError) as error:
        print(f'PR bloqueado: {error}',file=sys.stderr);raise SystemExit(1)

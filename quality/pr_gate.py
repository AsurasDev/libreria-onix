#!/usr/bin/env python3
"""PR wrapper and pre-push policy. A receipt is valid only for these exact sources."""
import argparse, hashlib, json, os, subprocess, sys, time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
STATE=ROOT/'.local-quality'
RECEIPT=STATE/'pr-receipt.json'
SUBREPOS=['onix-directus','onix-n8n','akeneo-pim','libreria-medusa']
REQUIRED=['unit','contracts','integration','e2e','visual','performance']


def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()


def fingerprint(root=ROOT):
    digest=hashlib.sha256()
    for name in ['.',*SUBREPOS]:
        repo=root/name
        if not (repo/'.git').exists():raise RuntimeError(f'Submódulo ausente: {name}')
        digest.update((name+'\0'+git(repo,'rev-parse','HEAD')).encode())
        files=subprocess.check_output(['git','-C',str(repo),'ls-files','-z','--cached','--others','--exclude-standard']).split(b'\0')
        for value in sorted(set(files)):
            if not value:continue
            relative=os.fsdecode(value);path=repo/relative
            # gitlinks are hashed through their actual repositories below.
            if path.is_dir():continue
            digest.update((name+'/'+relative+'\0').encode())
            if path.is_symlink():digest.update(('link:'+os.readlink(path)).encode())
            elif path.is_file():
                digest.update(str(path.stat().st_mode & 0o777).encode())
                with path.open('rb') as source:
                    for chunk in iter(lambda:source.read(1024*1024),b''):digest.update(chunk)
            else:digest.update(b'<deleted>')
    return digest.hexdigest()


def classify(paths):
    normalized=[str(p).replace('\\','/').removeprefix('./') for p in paths]
    full=(
        'quality/services/erpnext/','quality/extras.py','quality/compose.yaml','quality/run.py',
        'quality/pr_gate.py','quality/paths.json','quality/tests/conftest.py',
        'quality/tests/integration/test_erp.py','quality/tests/integration/test_orchestration.py',
        'quality/docker/erpnext-entrypoint.sh','.github/workflows/quality.yml','onix-n8n/',
        'onix-directus/src/n8n-webhook-flow.mjs','onix-directus/scripts/provision-n8n-webhook-flow.mjs',
        'libreria-medusa/apps/backend/src/api/admin/erpnext/',
        'libreria-medusa/apps/backend/src/workflows/inventory-book/reconcile-policy.ts',
        'libreria-medusa/apps/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
        'libreria-medusa/apps/backend/medusa-config.ts',
    )
    catalog=(
        'akeneo-pim/','onix-directus/src/','onix-directus/schema/',
        'onix-directus/scripts/bootstrap-directus.mjs','onix-directus/scripts/sync-akeneo',
        'onix-directus/server.mjs','onix-directus/package',
        'quality/tests/integration/test_catalog.py','quality/catalog.py',
        'libreria-medusa/apps/backend/src/workflows/inventory-book/',
        'libreria-medusa/apps/backend/src/subscribers/reconcile-inventory-book.ts',
    )
    if any(p.startswith(full) for p in normalized):return 'full'
    if any(p.startswith(catalog) for p in normalized):return 'catalog'
    return 'core'


def changed_paths(base='origin/main',repo=ROOT):
    # Unknown history is never interpreted as "nothing changed".
    try:
        ancestor=git(repo,'merge-base',base,'HEAD')
        changed=git(repo,'diff','--name-only',ancestor,'HEAD').splitlines()
        if repo==ROOT:
            expanded=[]
            for path in changed:
                if path in SUBREPOS:
                    before=git(repo,'rev-parse',f'{ancestor}:{path}')
                    after=git(repo/path,'rev-parse','HEAD')
                    try:expanded.extend(path+'/'+p for p in git(repo/path,'diff','--name-only',before,after).splitlines())
                    except subprocess.CalledProcessError:return ['quality/run.py']
                else:expanded.append(path)
            return expanded
        prefix=str(repo.relative_to(ROOT))
        return [prefix+'/'+p for p in changed]
    except subprocess.CalledProcessError:return ['quality/run.py']


def clean(repo):
    if git(repo,'status','--porcelain','--untracked-files=all'):
        raise RuntimeError(f'Antes de crear un PR o hacer push, guarda los cambios en commits: {repo.name}')


def valid_receipt(receipt,source_hash,required_path='core',now=None):
    now=time.time() if now is None else now
    covers={'core':{'core'},'catalog':{'core','catalog'},'full':{'core','catalog','full'}}
    return (receipt.get('source_hash')==source_hash and set(REQUIRED)<=set(receipt.get('passed',[]))
            and required_path in covers.get(receipt.get('path'),set())
            and 0<=now-receipt.get('finished_at',0)<=24*3600)


def validate_or_run(path='core',force=False):
    start_hash=fingerprint()
    previous=json.loads(RECEIPT.read_text()) if RECEIPT.exists() else {}
    if not force and valid_receipt(previous,start_hash,path):
        print('PR gate: pruebas vigentes para estas fuentes exactas.');return
    RECEIPT.unlink(missing_ok=True)
    # CI is the small, mandatory core suite; changed integration boundaries add a real path.
    subprocess.run([sys.executable,str(ROOT/'quality/run.py'),'ci'],cwd=ROOT,check=True)
    if path!='core':subprocess.run([sys.executable,str(ROOT/'quality/run.py'),'all','--path',path],cwd=ROOT,check=True)
    if fingerprint()!=start_hash:raise RuntimeError('Las fuentes cambiaron durante las pruebas. Repite la validación.')
    STATE.mkdir(exist_ok=True)
    RECEIPT.write_text(json.dumps({'source_hash':start_hash,'path':path,'passed':REQUIRED,'finished_at':time.time()},indent=2))


def install_hooks():
    repositories=[ROOT,*(ROOT/name for name in SUBREPOS)]
    expected=str(ROOT/'.githooks')
    for repo in repositories:
        current=subprocess.run(['git','-C',str(repo),'config','--get','core.hooksPath'],capture_output=True,text=True).stdout.strip()
        if not current:
            hooks=Path(git(repo,'rev-parse','--path-format=absolute','--git-path','hooks'))
            active=[p.name for p in hooks.glob('*') if p.is_file() and not p.name.endswith('.sample') and os.access(p,os.X_OK)]
            if active:raise RuntimeError(f'{repo.name} tiene hooks Git propios ({active}); integrar el gate sin desactivarlos.')
        if current and current!=expected:raise RuntimeError(f'{repo.name} tiene hooks propios ({current}); integrar el gate sin sustituirlos.')
    for repo in repositories:
        subprocess.run(['git','-C',str(repo),'config','--local','core.hooksPath',expected],check=True)
    print('Hook pre-push instalado en el repositorio y sus submódulos.')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['check','create-pr','pre-push','install','plan','source-hash'])
    parser.add_argument('--repo',type=Path,default=ROOT)
    parser.add_argument('--base',default='origin/main')
    parser.add_argument('--path',choices=['core','catalog','full'])
    parser.add_argument('--force',action='store_true')
    args,forward=parser.parse_known_args()
    if args.command=='install':install_hooks();return
    if args.command=='source-hash':print(fingerprint());return
    repo=args.repo.resolve()
    if repo not in [ROOT,*(ROOT/name for name in SUBREPOS)]:raise RuntimeError('El repositorio no pertenece a esta librería')
    path=args.path or classify(changed_paths(args.base,repo))
    if args.command=='plan':print(path);return
    if args.command in ('create-pr','pre-push'):clean(repo)
    validate_or_run(path,args.force)
    if args.command=='create-pr':
        if forward and forward[0]=='--':forward=forward[1:]
        subprocess.run(['gh','pr','create',*forward],cwd=repo,check=True)

if __name__=='__main__':
    try:main()
    except (RuntimeError,subprocess.CalledProcessError,ValueError) as error:
        print(f'PR bloqueado: {error}',file=sys.stderr);raise SystemExit(1)

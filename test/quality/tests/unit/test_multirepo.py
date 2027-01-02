import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[4]
MODULE = ROOT/'test/quality/multirepo.py'
spec = importlib.util.spec_from_file_location('multirepo', MODULE)
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)


def commit(root):
    qa._git(root, 'add', '-A')
    qa._git(root, '-c', 'user.name=Fixture', '-c', 'user.email=qa@localhost', 'commit', '-qm', 'Fixture')
    return qa._git(root, 'rev-parse', 'HEAD').decode().strip()


def write(root, name, body='{}'):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body)
    return path


class Assembly(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = ROOT / '.local-quality'
        folder.mkdir(exist_ok=True)
        scratch = tempfile.TemporaryDirectory(dir=folder)
        cls.addClassCleanup(scratch.cleanup)
        cls.root = Path(scratch.name)
        cls.manifest = {}
        for role, repo in qa.REPOSITORIES.items():
            source = cls.root / role
            qa._git(cls.root, 'init', '--template=', str(source))
            qa._git(source, 'remote', 'add', 'origin', 'https://github.com/' + repo + '.git')
            for name in qa.REQUIRED[role]:
                write(source, name)
            if role == 'central':
                write(source, qa.PREFIX+'backend/old.ts')
                write(source, qa.PREFIX+'test/e2e/old.ts')
                write(source, qa.PREFIX+'other.txt', 'central')
                write(source, 'apps/monitoring/valídame.py', 'texto').chmod(0o755)
                write(source, '.gitignore', '.local-quality/\n')
            if role == 'frontends':
                write(source, 'frontends/segundazo/prev.ts', 'previous')
                write(source, 'test/e2e/deleted.ts')
                write(source, 'README.md', 'Not a build input')
            if role == 'backend':
                write(source, 'backend/file.bin', 'a\0b\n')
            base = commit(source)
            if role == 'frontends':
                (source/'test/e2e/deleted.ts').unlink()
                (source/'frontends/segundazo/prev.ts').rename(source/'frontends/segundazo/new.ts')
                write(source, 'README.md', 'Still inventoried')
            cls.manifest[role] = dict(path=str(source), repository=repo, base=base,
                                      sha=commit(source) if role=='frontends' else base)

    def test_deterministic_checkout_and_change_detection(self):
        a, b = self.root/'a', self.root/'b'
        receipt = qa.materialize(self.manifest, a)
        self.assertEqual(qa.materialize(self.manifest, b), receipt)
        self.assertEqual(qa.inspect_sources(self.manifest), receipt['sources'])
        self.assertEqual(receipt['sources']['frontends']['changes'],
                         ['README.md','frontends/segundazo/new.ts','frontends/segundazo/prev.ts','test/e2e/deleted.ts'])
        self.assertNotIn(str(self.root), json.dumps(receipt))
        self.assertEqual(qa._git(a, 'status', '--porcelain'), b'')
        self.assertEqual(qa._git(a, 'remote'), b'')
        self.assertEqual(qa._git(a, 'show', receipt['base']+':apps/libreria/test/e2e/deleted.ts'), b'{}')
        self.assertFalse((a/'README.md').exists())
        self.assertFalse((a/qa.PREFIX/'test/e2e').exists())
        self.assertFalse((a/qa.PREFIX/'backend/old.ts').exists())
        self.assertEqual((a/qa.PREFIX/'other.txt').read_text(), 'central')
        self.assertTrue((a/'apps/monitoring/valídame.py').stat().st_mode & 0o111)
        self.assertEqual((a/qa.PREFIX/'backend/file.bin').read_bytes(), b'a\0b\n')
        with self.assertRaisesRegex(RuntimeError, 'recibo'):
            qa.verify(self.manifest, a, {**receipt, 'base': receipt['head']})
        with self.assertRaisesRegex(RuntimeError, 'existe'):
            qa.materialize(self.manifest, a)
        write(a, 'unexpected.file')
        with self.assertRaisesRegex(RuntimeError, 'sin versionar'):
            qa.verify(self.manifest, a, receipt)
        (b/qa.PREFIX/'other.txt').chmod(0o755)
        with self.assertRaisesRegex(RuntimeError, 'modo'):
            qa.verify(self.manifest, b, receipt)

    def test_bad_manifest(self):
        for key, value in [('path', '.'), ('sha', 'HEAD'), ('base', 'a'*40), ('repository', 'AsurasDev/other'),
                           ('unknown', 'other'), ('path', self.manifest['backend']['path'])]:
            wrong = copy.deepcopy(self.manifest)
            wrong['central'][key] = value
            with self.subTest(key=key), self.assertRaises(RuntimeError):
                qa.inspect_sources(wrong)
        with self.assertRaises(RuntimeError):
            qa.inspect_sources({})
        wrong = copy.deepcopy(self.manifest)
        wrong['frontends']['sha'] = wrong['frontends']['base']
        with self.assertRaisesRegex(RuntimeError, 'HEAD'):
            qa.inspect_sources(wrong)
        wrong['frontends']['base'], wrong['frontends']['sha'] = (
            self.manifest['frontends']['sha'], self.manifest['frontends']['base'])
        with self.assertRaisesRegex(RuntimeError, 'merge-base'):
            qa.inspect_sources(wrong)

    def test_origin_and_missing_required_file(self):
        other = self.root/'other'
        qa._git(self.root, 'init', '--template=', str(other))
        qa._git(other, 'remote', 'add', 'origin', 'https://github.com/AsurasDev/other.git')
        write(other, 'unrelated.txt')
        rev = commit(other)
        wrong = copy.deepcopy(self.manifest)
        wrong['central'].update(path=str(other), base=rev, sha=rev)
        with self.assertRaisesRegex(RuntimeError, 'config'):
            qa.inspect_sources(wrong)
        qa._git(other, 'remote', 'set-url', 'origin', 'git@github.com:AsurasDev/libreria-onix.git')
        with self.assertRaisesRegex(RuntimeError, 'obligatorias'):
            qa.inspect_sources(wrong)
        qa._git(other, 'remote', 'set-url', '--add', 'origin', 'ssh://git@github.com/AsurasDev/libreria-onix')
        with self.assertRaisesRegex(RuntimeError, 'ambiguo'):
            qa.inspect_sources(wrong)

    def test_dirty_and_unsafe(self):
        root = self.root/'backend'
        path = root/'backend/file.bin'
        original = path.read_bytes()
        try:
            path.write_text('changed')
            with self.assertRaisesRegex(RuntimeError, 'Contenido'):
                qa.inspect_sources(self.manifest)
            qa._git(root, 'add', 'backend/file.bin')
            with self.assertRaisesRegex(RuntimeError, 'diff-index'):
                qa.inspect_sources(self.manifest)
            qa._git(root, 'restore', '--staged', 'backend/file.bin')
            path.unlink()
            path.symlink_to('package.json')
            with self.assertRaisesRegex(RuntimeError, 'enlace'):
                qa.inspect_sources(self.manifest)
        finally:
            path.unlink(missing_ok=True)
            path.write_bytes(original)
        alias = self.root/'alias'
        alias.symlink_to(root, target_is_directory=True)
        with self.assertRaisesRegex(RuntimeError, 'destino'):
            qa.materialize(self.manifest, alias/'untrusted')
        with self.assertRaisesRegex(RuntimeError, 'destino'):
            qa.materialize(self.manifest, self.root/'..'/'untrusted')
        with self.assertRaisesRegex(RuntimeError, 'Falta'):
            qa.verify(self.manifest, self.root/'none', {})

    def test_omitted_files_and_rejected_entries(self):
        for name in ('secrets/a', 'backend/.env', '.env.example', '.env.local', '.local-quality/run',
                     'id_ed25519', '.npmrc', 'node_modules/ignored', 'file.pem', 'Key.P12', '.ssh/identity',
                     '.envrc', 'credentials.json', 'SECRET.json', 'id_ecdsa', 'secret.key'):
            self.assertFalse(qa.exportable(name))
        for name, mode in [('.gitmodules','100644'), ('link','120000'), ('gitlink','160000')]:
            source = self.root / ('invalid-' + mode)
            qa._git(self.root, 'init', '--template=', str(source))
            oid = 'a'*40 if mode == '160000' else qa._git(source,'hash-object','-w','--stdin', data=b'x').decode().strip()
            qa._git(source,'update-index','--add','--cacheinfo',mode,oid,name)
            tree = qa._git(source,'write-tree').decode().strip()
            with self.assertRaises(RuntimeError):
                qa._tree(source, tree)
        for names in [('A', 'a'), ('apps', 'apps/backend/x')]:
            with self.assertRaisesRegex(RuntimeError, 'Colisión'):
                qa._stream({}, {'base':dict.fromkeys(names)})


def build_case(parent, changes):
    """Small, local Git repos. Use the real base policy, guard and documentation gate."""
    result = {}
    for role, repo in qa.REPOSITORIES.items():
        path = parent/role
        qa._git(parent, 'init', '--template=', str(path))
        qa._git(path, 'remote', 'add', 'origin', 'https://github.com/' + repo + '.git')
        for name in qa.REQUIRED[role]:
            write(path, name)
        if role == 'central':
            write(path,'projects.json',json.dumps({
                'projects':[{'path':'apps/libreria'}],
                'required_build_inputs':['apps/libreria/backend/telemetry/preload.cjs']}))
            write(path,'apps/monitoring/agent/preload.cjs','// baseline')
            for name in ('Makefile', '.gitignore', '.agent-workflow/test_scope.py',
                         '.agent-workflow/diff_guard.py', '.agent-workflow/risk.py',
                         'test/quality/pr_gate.py'):
                write(path, name, (ROOT/name).read_text())
        if role == 'backend':
            write(path,'backend/telemetry/preload.cjs','// baseline')
        base = commit(path)
        for name in changes.get(role, []):
            write(path, name, 'A change to exercise the joint plan.\n')
        head = commit(path) if changes.get(role) else base
        result[role] = dict(path=str(path),repository=repo,base=base,sha=head)
    manifest = write(parent, 'sources.json', json.dumps(result))
    return manifest, parent/'checkout'


def test_joint_documentary_receipt_and_invalidation(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest, dest = build_case(work, {'central':['PROGRESS.md'],
        'frontends':['frontends/literaria/README.md'], 'backend':['backend/README.md']})
    plan = gate.joint_gate('joint-prepare',manifest,dest)
    assert plan['mode']=='review-only'
    assert plan['reasons']==['PROGRESS.md',qa.PREFIX+'backend/README.md',
                             qa.PREFIX+'frontends/literaria/README.md']
    with monkeypatch.context() as inherited:
        inherited.setenv('MAKEFLAGS','REPO_ROOT='+str(work))
        inherited.setenv('GIT_DIR',str(ROOT/'.git'))
        assert gate.joint_gate('joint-check',manifest,dest)==plan
    assert gate.joint_gate('joint-verify',manifest,dest)==plan
    folder = dest/'.local-quality'
    seal = folder/'joint-receipt.json'
    receipt = json.loads(seal.read_text())
    assert set(receipt['assembly']['sources'])==set(qa.REPOSITORIES)
    assert receipt['receipt']['passed']==[]
    assert str(work) not in seal.read_text()
    seal.write_text('{}')
    with pytest.raises(RuntimeError, match='recibo conjunto'):
        gate.joint_gate('joint-verify',manifest,dest)
    seal.write_text(json.dumps(receipt))
    sources = json.loads(manifest.read_text())
    for role in sources:
        path = Path(sources[role]['path'])/sorted(qa.REQUIRED[role])[0]
        old = path.read_bytes()
        path.write_text('drift')
        with pytest.raises(RuntimeError, match='Contenido'):
            gate.joint_gate('joint-verify',manifest,dest)
        path.write_bytes(old)
    second = copy.deepcopy(sources)
    second['frontends']['base']=second['frontends']['sha']
    manifest.write_text(json.dumps(second))
    with pytest.raises(RuntimeError, match='Identidad'):
        gate.joint_gate('joint-verify',manifest,dest)
    manifest.write_text(json.dumps(sources))
    expired = {**receipt['receipt'],'finished_at':0}
    (folder/'pr-receipt.json').write_text(json.dumps(expired))
    with pytest.raises(RuntimeError, match='vigente'):
        gate.joint_gate('joint-verify',manifest,dest)


def test_joint_plan_combines_all_changes_and_rejects_shadowed_sources(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest, dest = build_case(work, {'central':['test/quality/tests/unit/test_example.py'],
        'frontends':['frontends/filosofica/src/lib/catalog.ts'],
        'backend':['backend/src/admin/widget.ts']})
    plan = gate.joint_gate('joint-prepare',manifest,dest)
    assert plan['mode']=='integration'
    assert plan['pacts']==['filosofica'] and plan['routes']==['store-api']
    assert set(plan['coverage'])=={'gate','backend','filosofica'}
    assembly = json.loads((dest/'.local-quality/assembly.json').read_text())
    assembly['sources']['central']['changes']=[]
    with pytest.raises(RuntimeError,match='no cubre'):
        gate.joint_plan(assembly,dest)
    for role,name in [('central','apps/libreria/backend/README.md'), ('frontends','unexpected.js'),
                      ('backend','backend/.env.local')]:
        bad = copy.deepcopy(assembly)
        bad['sources'][role]['changes'].append(name)
        with pytest.raises(RuntimeError, match='sin representar'):
            gate.joint_plan(bad,dest)


def test_joint_plan_rejects_unknown_even_when_another_component_is_known(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest, dest = build_case(work, {'central':['docs/review.md'],
        'frontends':['frontends/literaria/src/lib/catalog.ts'],
        'backend':['backend/unknown/runtime.bin']})
    with pytest.raises(RuntimeError,match='Falta clasificar'):
        gate.joint_gate('joint-prepare',manifest,dest)
    assert not (dest/'.local-quality/joint-receipt.json').exists()


def test_joint_plan_rejects_incompatible_telemetry(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest, dest = build_case(work, {'backend':['backend/telemetry/preload.cjs']})
    with pytest.raises(RuntimeError,match='telemetría incompatible'):
        gate.joint_gate('joint-prepare',manifest,dest)


def test_joint_receipt_rechecks_exact_coverage_and_skipped_nodes(tmp_path, monkeypatch):
    import hashlib
    import time
    import pytest
    from datetime import datetime, timezone
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    # Unit fixtures, never a gate receipt for the current checkout.
    root = tmp_path/'unit-receipt'
    qa._git(tmp_path,'init','--template=',str(root))
    write(root,'.gitignore','.local-quality/\n')
    head = commit(root)
    folder = root/'.local-quality'
    metrics = {'total':10,'covered':9}
    summary = dict(commit=head,worktree_dirty=False,measured_at=datetime.now(timezone.utc).isoformat(),
                   minimum=90,branch_minimum=90,function_minimum=90,results=[
        dict(app='gate',status='passed',lines=metrics,functions=metrics,branches=metrics,
             branch_percent=90.0,branch_observation={'status':'measured'})])
    coverage = write(folder, 'coverage/summary.json', json.dumps(summary))
    nodes = ['test/quality/tests/contracts/test_store.py::test_book']
    plan = dict(version=2,mode='integration',coverage=['gate'],scenarios=nodes)
    receipt = dict(head=head,path='impact',plan=plan,source_hash=gate.fingerprint(root),finished_at=time.time(),
                   passed=['coverage','impact'],coverage_summary_sha256=hashlib.sha256(coverage.read_bytes()).hexdigest())
    write(folder,'pr-receipt.json',json.dumps(receipt))
    body = ('<testsuite tests="1" skipped="0"><testcase classname="tests.contracts.test_store" '
            'name="test_book">{}</testcase></testsuite>')
    report = write(folder,'reports/impact.xml',body.format(''))
    assembly = {'head':head}
    assert gate.joint_evidence(assembly,root,plan)['junit_sha256']==hashlib.sha256(report.read_bytes()).hexdigest()
    for invalid in ['skipped','error','failure']:
        report.write_text(body.format('<'+invalid+'/>'))
        with pytest.raises(RuntimeError,match='incompletos'):
            gate.joint_evidence(assembly,root,plan)
    report.write_text(body.format('').replace('test_book','test_wrong'))
    with pytest.raises(RuntimeError,match='distintos'):
        gate.joint_evidence(assembly,root,plan)
    coverage.write_text('{}')
    with pytest.raises(RuntimeError,match='Cobertura'):
        gate.joint_evidence(assembly,root,plan)


def test_joint_release_keeps_distinct_readmes_and_plugin_verifier(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest, dest = build_case(work, {
        'central':['apps/libreria/README.md'],
        'frontends':['README.md', 'package-lock.json'],
        'backend':['README.md', 'comprobar-plugin.py', 'backend/src/scripts/prepare-bookstore.ts'],
    })
    plan = gate.joint_gate('joint-prepare', manifest, dest)
    assert plan['mode'] == 'integration'
    assert set(plan['coverage']) == {'gate', 'literaria', 'filosofica', 'segundazo', 'backend', 'mercadopago',
                                     'catalogo', 'inventario', 'n8n', 'monitoring', 'enriquecimiento', 'pim'}
    assert set(plan['pacts']) == {*qa.STORES, 'n8n'}
    assert len(plan['scenarios']) == 60
    assert plan['reasons'] == sorted([
        'apps/libreria/README.md', 'apps/libreria/package-lock.json',
        'docs/repositorios/libreria-frontends/README.md',
        'docs/repositorios/libreria-backend/README.md',
        'apps/libreria/comprobar-plugin.py', 'apps/libreria/backend/src/scripts/prepare-bookstore.ts',
    ])
    for name in plan['reasons']:
        assert (dest/name).read_text() == 'A change to exercise the joint plan.\n'
    assert qa.mapped_path('frontends','comprobar-plugin.py') is None
    assert qa.mapped_path('backend','comprobar-plugin.py.bak') is None


def test_joint_release_rejects_shadowed_verifier(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest, dest = build_case(work, {
        'central':['apps/libreria/comprobar-plugin.py'],
        'backend':['comprobar-plugin.py'],
    })
    with pytest.raises(RuntimeError, match='Colisión entre repositorios'):
        gate.joint_gate('joint-prepare', manifest, dest)


def test_edge_release_tracks_the_domain_service_and_its_adapter(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    edge = ['edge/Dockerfile', 'edge/routes.mjs', 'edge/routes.test.mjs', 'edge/server.mjs']
    manifest, dest = build_case(work, {'frontends': ['Makefile', *edge]})
    plan = gate.joint_gate('joint-prepare', manifest, dest)
    assert plan['mode'] == 'integration'
    assert plan['reasons'] == sorted(qa.PREFIX + n for n in ['frontends.mk', *edge])
    assert set(plan['pacts']) == {*qa.STORES, 'n8n'}
    assert len(plan['scenarios']) == 60
    assert qa.mapped_path('central', qa.PREFIX+'edge/server.mjs') is None
    assert qa.mapped_path('backend', 'edge/server.mjs') is None
    assert qa.mapped_path('frontends', 'Makefile.bak') is None
    for path in plan['reasons']:
        assert (dest/path).read_text() == 'A change to exercise the joint plan.\n'


class PinnedSources(unittest.TestCase):
    def test_require_exact_roles_commits_and_trees(self):
        pins = {k: {'sha': 'a'*40, 'tree': 'b'*40} for k in ('frontends', 'backend')}
        self.assertEqual(qa.validate_pins(pins), pins)
        for invalid in (None, [], {}, {'backend': pins['backend']}, {**pins, 'central': {}},
                        {**pins, 'backend': {'sha': 'develop', 'tree': 'a'*40}},
                        {**pins, 'backend': {'sha': 'a'*40, 'tree': 'b'*39}},
                        {**pins, 'frontends': {**pins['frontends'], 'path': '/external'}}):
            with self.assertRaises(RuntimeError):
                qa.validate_pins(invalid)

    def test_pins_bind_cached_checkout_and_detect_later_changes(self):
        state = ROOT/'.local-quality'
        state.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=state) as tmp:
            root = Path(tmp)
            qa._git(root,'init','--template=',str(root))
            qa._git(root,'remote','add','origin','https://github.com/'+qa.REPOSITORIES['central'])
            write(root,'.gitignore','.local-quality/\n')
            write(root,'projects.json')
            base = commit(root)
            parent = root/'.local-quality/revisiones'
            parent.mkdir(parents=True)
            pins = {}
            for role in ('backend','frontends'):
                folder = parent/role
                qa._git(parent,'init','--template=',str(folder))
                qa._git(folder,'remote','add','origin','https://github.com/'+qa.REPOSITORIES[role])
                for name in qa.REQUIRED[role]:
                    write(folder,name)
                sha = commit(folder)
                tree = qa._git(folder,'rev-parse','HEAD^{tree}').decode().strip()
                pins[role] = {'sha':sha,'tree':tree}
                folder.rename(parent/(role+'-'+sha))
                with self.assertRaises(RuntimeError):
                    qa.pinned_checkout(parent,role,dict(sha=sha,tree='0'*40),pins[role])
            write(root,qa.PIN_FILE,json.dumps(pins))
            commit(root)
            before = qa.pinned_assembly(root,base)
            self.assertEqual(qa.pinned_assembly(root,base),before)
            write(before[1],qa.PREFIX+'backend/package.json','changed')
            with self.assertRaises(RuntimeError):
                qa.pinned_assembly(root,base)


def test_pinned_adapter_validates_real_checkout_and_central_impact(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    manifest, _ = build_case(tmp_path, {})
    info = json.loads(manifest.read_text())
    root = tmp_path/'central'
    state = root/'.local-quality'
    parent = state/'revisiones'
    parent.mkdir(parents=True)
    path = 'test/quality/check_projects.py'
    write(root,path,(ROOT/path).read_text())
    write(root,qa.PREFIX+'backend/package.json')
    base = commit(root)
    pins = {}
    for role in ('backend','frontends'):
        sha = info[role]['sha']
        folder = tmp_path/role
        tree = qa._git(folder,'rev-parse','HEAD^{tree}').decode().strip()
        pins[role] = dict(sha=sha,tree=tree)
        folder.rename(parent/(role+'-'+sha))
    write(root,qa.PIN_FILE,json.dumps(pins))
    moved = qa.PREFIX+'backend/package.json'
    (root/moved).unlink()
    commit(root)
    monkeypatch.setattr(gate, 'ROOT', root)
    monkeypatch.setattr(gate, 'STATE', state)
    monkeypatch.setattr(gate, 'RECEIPT', state/'pr-receipt.json')
    monkeypatch.setenv('MAKEFLAGS','--no-print-directory')
    monkeypatch.setenv('BASE','not-the-trusted-base')
    gate.pinned_command(base,'clone')
    import os
    assert os.environ['BASE']=='not-the-trusted-base'
    assert os.environ['MAKEFLAGS']=='--no-print-directory'
    with pytest.raises(RuntimeError,match='sin representar'):
        gate.pinned_command(base,'qa-pr-check',{})
    plan = dict(transfer=[moved],components=['uncovered'])
    with pytest.raises(RuntimeError,match='impacto central'):
        gate.pinned_command(base,'qa-pr-check',plan)
    assert not gate.RECEIPT.exists()
    _, dest, assembly = qa.pinned_assembly(root,base)
    (dest/moved).unlink()
    with pytest.raises(RuntimeError,match='Falta archivo trasladado'):
        gate.joint_plan(assembly,dest,[moved])
    with pytest.raises(RuntimeError):
        gate.pinned_command(base,'clone')


def test_pinned_store_relocation_preserves_both_trees(tmp_path, monkeypatch):
    import pytest
    monkeypatch.syspath_prepend(str(ROOT/'test/quality'))
    import pr_gate as gate
    work = tmp_path/'.local-quality'
    work.mkdir()
    manifest_file, dest = build_case(work, {'central': ['test/quality/multirepo.py']})
    manifest = json.loads(manifest_file.read_text())
    shared = Path(manifest['frontends']['path'])
    source = 'src/modules/common/components/card.ts'
    npm = {'packageManager': 'npm@11', 'engines': {}, 'overrides': {}}
    entries = {}
    for store in qa.STORES:
        directory = f'frontends/{store}'
        entries[directory] = {'name': store}
        entries['node_modules/' + store] = {'resolved': directory, 'link': True}
        write(shared, directory + '/' + source, 'export const origin = "shared";')
    write(shared, 'edge/Dockerfile', 'FROM scratch\n')
    write(shared, 'test/e2e/package.json')
    write(shared, 'package.json', json.dumps(dict(npm, workspaces=list(entries)[::2])))
    write(shared, 'package-lock.json', json.dumps({'packages': entries}))
    shared_base = commit(shared)
    for store, repo in qa.STORE_REPOSITORIES.items():
        directory = f'frontends/{store}'
        qa._git(shared, 'rm', '-r', '--', directory)
        path = work/store
        qa._git(work, 'init', '--template=', str(path))
        qa._git(path, 'remote', 'add', 'origin', 'https://github.com/' + repo + '.git')
        write(path, directory + '/package.json', json.dumps(entries[directory]))
        write(path, 'package.json', json.dumps(dict(npm, workspaces=[directory])))
        write(path, 'package-lock.json', json.dumps({'packages': {directory: entries[directory]}}))
        write(path, directory + '/' + source, f'export const origin = "{store}";')
        manifest[store] = dict(path=str(path), repository=repo, base=None, sha=commit(path))
    manifest['frontends'].update(base=shared_base, sha=commit(shared))
    assembly = qa.materialize(manifest, dest)
    plan = gate.joint_plan(assembly, dest)
    for store in qa.STORES:
        path = f'{qa.PREFIX}frontends/{store}/{source}'
        assert path in plan['reasons']
        assert qa._git(dest, 'show', assembly['base'] + ':' + path) == b'export const origin = "shared";'
        assert (dest/path).read_text() == f'export const origin = "{store}";'
    qa.verify(manifest, dest, assembly)

    bad = copy.deepcopy(manifest)
    path = Path(bad['literaria']['path'])
    write(path, 'package-lock.json', json.dumps({'packages': {'frontends/literaria': {'version': 'wrong'}}}))
    bad['literaria']['sha'] = commit(path)
    with pytest.raises(RuntimeError, match='Actualizar lockfile de QA'):
        qa.inspect_sources(bad)
    bad.pop('filosofica')
    with pytest.raises(RuntimeError, match='incompletos'):
        qa.inspect_sources(bad)

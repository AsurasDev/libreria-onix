import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
sys.path.insert(0, str(ROOT / '.agent-workflow'))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


risk = load('risk_extra', '.agent-workflow/risk.py')
project = load('project_extra', '.agent-workflow/project_status.py')
dora = load('dora_extra', '.agent-workflow/dora.py')


def config_text(paths='  critical: [".github/**"]\n  normal: ["src/**"]\n  low:\n    - "docs/**"'):
    return 'version: 1\ndefault: critical\npaths:\n' + paths + '\n'


def test_risk_parser_matching_git_and_codeowners_boundaries(tmp_path, monkeypatch):
    cfg = risk.parse_config(config_text())
    assert risk.classify_path('./docs/a.md', cfg)[0] == 'low'
    assert risk.classify_path('src/a.py', cfg)[0] == 'normal'
    assert risk.classify_path('AGENTS.md', cfg)[0] == 'critical'
    assert risk.classify_files([], cfg)['reason'].startswith('no changed')
    assert risk.glob_regex('a/**').match('a') and risk.glob_regex('a/**').match('a/b')
    assert risk.glob_regex('x/[!a]?.txt').match('x/b1.txt')
    assert risk.normalize('.\\docs\\a.md') == 'docs/a.md'
    assert risk._name_status('R100\0old\0new\0M\0same\0') == ['old', 'new', 'same']
    rules = risk.parse_codeowners('# c\n*.py @all\n/src/ @src # note')
    assert risk.owners_for('src/x.py', rules) == ['@src']
    assert risk.owners_for('other.py', rules) == ['@all']
    (tmp_path / 'agent-risk.yml').write_text(config_text())
    assert risk.load_config(str(tmp_path))['version'] == 1
    actual_git = risk.git
    monkeypatch.setattr(risk, 'git', lambda root, *args: config_text() if args[0] == 'show' else '')
    assert risk.load_config(str(tmp_path), config_ref='base')['paths']['low'] == ['docs/**']
    monkeypatch.setattr(risk.subprocess, 'run', lambda *a, **k: SimpleNamespace(returncode=1, stderr='bad', stdout=''))
    with pytest.raises(RuntimeError, match='bad'):
        actual_git('.', 'status')


@pytest.mark.parametrize('text, message', [
    ('version: 2\ndefault: critical\npaths: {}', 'version must'),
    ('version: x\ndefault: critical\npaths: {}', 'integer'),
    ('version: 1\ndefault: low\npaths: {}', 'default must'),
    ('version: 1\ndefault: critical\nunknown: x', 'unknown key'),
    ('version: 1\ndefault: critical\npaths:\n  bad: []', 'unknown level'),
    ('version: 1\ndefault: critical\npaths:\n  low: [a, ]', 'empty list'),
    ('version: 1\ndefault: critical\npaths:\n\tlow: []', 'tabs'),
    ('version: 1\ndefault: critical\npaths:\n  low: "unterminated', 'unterminated'),
])
def test_risk_parser_rejects_ambiguous_configuration(text, message):
    with pytest.raises(risk.ConfigError, match=message):
        risk.parse_config(text)


def test_risk_lint_validate_and_cli_outputs(tmp_path, monkeypatch, capsys):
    (tmp_path / 'agent-risk.yml').write_text(config_text('  critical: ["critical/**"]\n  normal: ["src/**"]\n  low: ["docs/**", "missing/**", "docs/**"]'))
    (tmp_path / 'docs').mkdir(); (tmp_path / 'src').mkdir(); (tmp_path / 'critical').mkdir()
    (tmp_path / 'docs/a.json').write_text('{bad')
    (tmp_path / 'docs/b.md').write_text('<<<<<<< conflict')
    (tmp_path / 'docs/c.txt').write_bytes(b'\xff')
    (tmp_path / 'src/x.py').write_text('x')
    (tmp_path / 'critical/x').write_text('x')
    (tmp_path / '.env').write_text('SECRET=x')
    assert 'invalid JSON' in risk.lint_file(str(tmp_path), 'docs/a.json')
    assert 'conflict' in risk.lint_file(str(tmp_path), 'docs/b.md')
    assert 'UTF-8' in risk.lint_file(str(tmp_path), 'docs/c.txt')
    assert 'secret' in risk.lint_file(str(tmp_path), '.env')
    assert risk.lint_file(str(tmp_path), 'gone.txt') is None
    monkeypatch.setattr(risk, 'tracked_files', lambda root: ['docs/a.json', 'src/x.py', 'critical/x'])
    errors, warnings = risk.validate(str(tmp_path))
    assert not errors and any('matches no tracked' in w for w in warnings) and any('CODEOWNERS' in w for w in warnings)
    args = SimpleNamespace(root=str(tmp_path), config=None, config_ref=None, paths=['docs/a.json'], base=None, head=None, output='json')
    assert risk.cmd_classify(args) == 0 and '"level": "low"' in capsys.readouterr().out
    args.output = 'text'; assert risk.cmd_classify(args) == 0 and 'risk: low' in capsys.readouterr().out
    lint_args = SimpleNamespace(root=str(tmp_path), paths=['docs/a.json'], base=None, head=None)
    assert risk.cmd_lint_files(lint_args) == 1 and 'VERIFY_FAIL' in capsys.readouterr().out
    validate_args = SimpleNamespace(root=str(tmp_path), config=None, codeowners=None, output='text', strict=True)
    assert risk.cmd_validate(validate_args) == 1 and 'VERIFY_FAIL' in capsys.readouterr().out
    assert risk.main([]) == 2


def test_project_api_helpers_and_main_branches(tmp_path, monkeypatch, capsys):
    class Response:
        def __enter__(self): return self
        def __exit__(self, *args): return None
        def read(self): return b'{"ok": true}'
    monkeypatch.setattr(project.urllib.request, 'urlopen', lambda req, timeout: Response())
    assert project._request('https://example.test', 'tok')['ok'] is True
    monkeypatch.setattr(project, '_request', lambda *a, **k: {'errors': [{'message': 'bad'}]})
    with pytest.raises(RuntimeError, match='bad'): project.graphql('t', 'q', {})
    statuses = [{'id': str(i), 'name': s} for i, s in enumerate(project.STATUSES)]
    monkeypatch.setattr(project, 'graphql', lambda *a, **k: {'user': {'projectV2': {'id': 'p', 'field': {'id': 'f', 'options': statuses}}}})
    assert project.project_field('t', 'o', 1)[0] == 'p'
    monkeypatch.setattr(project, 'graphql', lambda *a, **k: {'repository': {'issue': {'id': 'i'}}})
    assert project.content_node('t', 'o/r', 'issue', 1) == ('i', [])
    calls = []
    monkeypatch.setattr(project, 'graphql', lambda *a, **k: calls.append((a, k)) or ({'addProjectV2ItemById': {'item': {'id': 'item'}}} if 'addProject' in a[1] else {}))
    project.set_status('t', 'p', 'f', 'o', 'c'); assert len(calls) == 2
    monkeypatch.setattr(project, '_request', lambda url, token, *a, **k: {'jobs': [{'name': 'quality-gate', 'conclusion': 'failure'}]})
    assert project.quality_failed('o/r', 1, 't')
    payload = tmp_path / 'event.json'; payload.write_text(json.dumps({'action': 'opened', 'issue': {'number': 1}}))
    assert project.main(['--dry-run', '--event-name', 'issues', '--event-path', str(payload)]) == 0
    payload.write_text(json.dumps({'action': 'noop'})); assert project.main(['--event-name', 'unknown', '--event-path', str(payload)]) == 0
    assert 'No status change' in capsys.readouterr().out


def test_dora_fetch_project_and_main_paths(tmp_path, monkeypatch, capsys):
    pr = {'id': 'p1', 'number': 2, 'createdAt': '2026-01-01T00:00:00Z', 'mergedAt': '2026-01-02T00:00:00Z', 'commits': {'nodes': []}}
    monkeypatch.setattr(dora, 'graphql', lambda *a, **k: {'repository': {'pullRequest': pr}})
    cid, record = dora.fetch_one('t', 'o/r', 'pr', 2); assert cid == 'p1' and record['lead'] == 24.0
    pages = iter([
        {'repository': {'pullRequests': {'pageInfo': {'hasNextPage': False, 'endCursor': None}, 'nodes': [pr]}}},
        {'repository': {'issues': {'pageInfo': {'hasNextPage': False, 'endCursor': None}, 'nodes': [{'id':'i','number':3,'createdAt':'2026-01-01T00:00:00Z','closedAt':None,'state':'OPEN'}]}}},
    ])
    monkeypatch.setattr(dora, 'graphql', lambda *a, **k: next(pages))
    assert len(dora.fetch_all('t', 'o/r', 'main')) == 2
    payload = tmp_path / 'event.json'; payload.write_text(json.dumps({'repository': {'default_branch': 'main'}}))
    assert dora.main(['--dry-run', '--event-name', 'workflow_dispatch', '--event-path', str(payload)]) == 0
    monkeypatch.delenv('PROJECT_TOKEN', raising=False); assert dora.main(['--event-name', 'workflow_dispatch', '--event-path', str(payload)]) == 1
    assert 'PROJECT_TOKEN' in capsys.readouterr().out


def test_quality_runner_helpers_and_command_dispatch(tmp_path, monkeypatch, capsys):
    from quality import run as runner
    monkeypatch.setattr(runner, 'ENV', {})
    monkeypatch.setattr(runner.subprocess, 'check_output', lambda *a, **k: '/git/common\n')
    runner.ensure_git_common_dir()
    assert runner.ENV['QUALITY_GIT_COMMON_DIR'] == '/git/common'
    monkeypatch.setattr(runner, 'STATE', tmp_path / 'state')
    runner.STATE.mkdir();
    for name in ('runtime.json','fixture.json','source.json','ready.json'): (runner.STATE / name).write_text('{}')
    runner.clear_runtime(); assert not any(runner.STATE.iterdir())
    assert runner.read_json(tmp_path / 'missing') == {}
    commands = []
    monkeypatch.setattr(runner, 'run', lambda args, **kwargs: commands.append(args) or SimpleNamespace(returncode=0, stdout='[]'))
    monkeypatch.setattr(runner, 'compose', lambda *args, **kwargs: commands.append(list(args)) or SimpleNamespace(returncode=0))
    monkeypatch.setattr(runner, 'ROOT', tmp_path); monkeypatch.setattr(runner, 'PATHS', {'core': {**runner.PATHS['core'], 'markers': 'core'}})
    monkeypatch.setattr(runner, 'unit_suites', lambda: commands.append(['unit_suites']))
    runner.unit(); assert ['unit_suites'] in commands
    runner.STATE.mkdir(exist_ok=True); (runner.STATE / 'reports').mkdir()
    monkeypatch.setattr(sys, 'argv', ['run.py', 'unit'])
    runner.main(); assert any('runner' in c for c in commands)
    monkeypatch.setattr(sys, 'argv', ['run.py', 'down'])
    runner.main(); assert any('down' in c for c in commands)
    with runner.phase('x'): pass
    assert 'Quality phase x' in capsys.readouterr().out


def test_selected_checks_executes_component_integration_and_pact_plans(monkeypatch):
    selected = load('selected_extra', '.agent-workflow/selected_checks.py')
    calls = []
    monkeypatch.setattr(selected.subprocess, 'run', lambda args, **kwargs: calls.append(args) or SimpleNamespace())
    selected.run_components({'mode':'component','components':['apps/inventario','apps/libreria/backend'],'pacts':['literaria']}, install=True, target='verify-normal')
    assert any('apps/inventario/bookstore_imports' in c for c in calls)
    assert all('deps' in command for command in calls)
    calls.clear(); selected.run_components({'mode':'integration','components':['apps/catalogo-libros'],'pacts':[]})
    assert len(calls)==1 and 'apps/catalogo-libros' in calls[0]
    selected.run_components({'mode':'review-only','components':[]})
    with pytest.raises(RuntimeError, match='ruta'): selected.run_components({'mode':'blocked','reasons':['ruta']})
    with pytest.raises(RuntimeError, match='Unrecognized'): selected.run_components({'mode':'component','components':['evil'],'pacts':[]})
    monkeypatch.setattr(selected.subprocess, 'check_output', lambda *a, **k: json.dumps({'mode':'component','components':['apps/monitoring'],'pacts':[],'integration_path':'core'}))
    assert selected.read_plan('base','head')['components'] == ['apps/monitoring']


def test_extras_private_import_catalog_erp_and_orchestration(tmp_path, monkeypatch):
    from quality import extras
    calls=[]
    def compose(*args, **kwargs):
        calls.append((args,kwargs))
        if kwargs.get('stdout') is not None:return SimpleNamespace(stdout=b'{"secret":"x"}')
        if kwargs.get('capture_output'):return SimpleNamespace(stdout='client_id: cid, secret: sec')
        return SimpleNamespace()
    assert extras.read_private_runtime(compose,'/runtime/a.json') == b'{"secret":"x"}'
    with pytest.raises(ValueError):extras.read_private_runtime(compose,'/tmp/a')
    extras.import_private_n8n(compose,'import:workflow','/runtime/a.json')
    with pytest.raises(ValueError):extras.import_private_n8n(compose,'delete','/runtime/a.json')
    state=tmp_path;env={};extras.prepare_catalog(compose,env,state);assert env['QA_AK_CLIENT_ID']=='cid';assert (state/'runtime.json').exists()
    monkeypatch.setattr(extras,'verify_thema_restart',lambda compose,state,medusa,**kwargs:calls.append((('verify-thema',state,medusa),kwargs)))
    extras.prepare_catalog(compose,env,state);extras.prepare_erp(compose,env,state);extras.prepare_orchestration(compose,state=state)
    assert any('publish:workflow' in args for args,_ in calls)
    assert calls[-1][0] == ('verify-thema',state,True)


def test_celesa_preparation_seeds_only_missing_masters_and_keeps_credentials_private(tmp_path, capsys):
    from quality import extras
    # The private fixture need not be readable (or present) on the host. Only
    # tools may read it; the exported overlay contains public identifiers.
    fixture=json.dumps({'publishable_key':'pk_qa','region_id':'reg_qa',
                        'customer_token':'private-customer-qa-sentinel'}).encode()
    calls=[]
    counts=iter(['0',''])
    def compose(*args,**kwargs):
        calls.append(args)
        if kwargs.get('stdout') is not None:
            return SimpleNamespace(stdout=fixture if args[-1]=='/runtime/fixture.json' else b'[]')
        return SimpleNamespace(stdout=next(counts) if kwargs.get('capture_output') else '')
    extras.prepare_celesa_intake(compose,tmp_path)
    assert sum('frappe.client.insert' in a for a in calls)==2
    assert any('--id=QualityCelesaIntake05' in a for a in calls)
    assert any(a[-1]=='/runtime/fixture.json' and 'tools' in a for a in calls)
    assert not (tmp_path/'fixture.json').exists()
    assert not (tmp_path/'celesa-credentials.json').exists()
    config=json.loads((tmp_path/'celesa-store-compose.json').read_text())
    endpoints=json.loads(config['services']['onix-sync']['environment']['CELESA_STORE_ENDPOINTS'])
    assert endpoints['literaria']['region_id']=='reg_qa'
    assert config['services']['onix-sync']['environment']['DIRECTUS_URL']=='http://directus:8055'
    assert 'private-customer-qa-sentinel' not in (tmp_path/'celesa-store-compose.json').read_text()
    assert 'private-customer-qa-sentinel' not in capsys.readouterr().out
    calls.clear();counts=iter(['1','1'])
    extras.prepare_celesa_intake(compose,tmp_path)
    assert not any('frappe.client.insert' in a for a in calls)
    for responses in [['error'],['1','error']]:
        counts=iter(responses)
        with pytest.raises(RuntimeError):extras.prepare_celesa_intake(compose,tmp_path)


def test_catalog_clone_and_isbn_cover_relations():
    from quality import catalog
    calls=[]
    rows={
      'book_contributors':[{'id':'bc','book_id':'source','role':'A'}], 'book_organizations':[], 'book_values':[], 'book_subjects':[], 'text_contents':[], 'supporting_resources':[],
      'book_supplies':[{'id':'s1','book_id':'source','supplier':'x'}], 'prices':[{'id':'p1','book_supply_id':'s1','amount':1}], 'price_territories':[{'id':'t1','price_id':'p1','country':'ES'}],
    }
    class Directus:
      def json(self,path,method='GET',params=None,json=None):
        calls.append((path,method,params,json))
        if path.endswith('/source'):return {'data':{'subtitle':'s','product_form':'DG','publishing_status':'01','page_count':1}}
        if method=='PATCH':return {'data':json}
        if method=='POST':return {'data':{'id':'new-'+path.split('/')[-1],**json}}
        collection=path.split('/')[-1];return {'data':rows[collection]}
    catalog.clone_bibliography(Directus(),'source','target','9790000000001','Title')
    assert any(c[1]=='PATCH' and c[3]['isbn13']=='9790000000001' for c in calls)
    assert any(c[0].endswith('/price_territories') and c[1]=='POST' for c in calls)
    isbn=catalog.synthetic_isbn(42);assert len(isbn)==13 and isbn.startswith('979')


def test_diff_guard_parsing_findings_collection_and_outputs(monkeypatch,capsys):
    guard=load('guard_extra','.agent-workflow/diff_guard.py')
    rows=guard.parse_name_status('D\0tests/test_a.py\0R100\0tests/test_b.py\0src/b.py\0M\0pyproject.toml\0')
    added=guard.added_lines('+++ b/src/migration.sql\n+DROP TABLE users\n+++ b/src/a.ts\n+test.skip("x")')
    found=guard.findings(rows,added);assert {x['rule'] for x in found} >= {'deleted-test','check-config','destructive-ddl','skip-marker'}
    outputs=iter(['M\0src/a.ts\0','+++ b/src/a.ts\n+test.only("x")','M\0docs/a.md\0','+++ b/docs/a.md\n+ok'])
    monkeypatch.setattr(guard,'git',lambda *a:next(outputs));assert guard.collect('.', 'base')
    monkeypatch.setattr(guard,'collect',lambda *a:found);assert guard.main(['--base','x','--output','level'])==0;assert 'critical' in capsys.readouterr().out
    monkeypatch.setattr(guard,'collect',lambda *a:[]);assert guard.main(['--base','x','--output','json'])==0;assert '[]' in capsys.readouterr().out


def test_pr_gate_component_review_and_full_paths(tmp_path,monkeypatch):
    from quality import pr_gate as gate
    monkeypatch.setattr(gate,'STATE',tmp_path);monkeypatch.setattr(gate,'RECEIPT',tmp_path/'receipt.json');monkeypatch.setattr(gate,'fingerprint',lambda:'hash')
    monkeypatch.setattr(gate,'record_free_fingerprint',lambda:'record-free');monkeypatch.setattr(gate,'git',lambda *args:'head')
    gate.validate_or_run('review-only',plan={'mode':'review-only'});data=json.loads(gate.RECEIPT.read_text());assert data['review_required'] is False
    monkeypatch.setattr(gate,'require_coverage',lambda:'coverage-digest')
    calls=[];monkeypatch.setattr(gate.subprocess,'run',lambda args,**kwargs:calls.append(args) or SimpleNamespace())
    gate.RECEIPT.unlink();gate.validate_or_run('core',force=True,plan={'mode':'integration'});assert any('run.py' in ' '.join(c) for c in calls);assert any('visual_coverage.py' in ' '.join(c) for c in calls);assert any('performance_coverage.py' in ' '.join(c) for c in calls);assert gate.RECEIPT.exists()
    monkeypatch.setattr(gate,'fingerprint',iter(['a','b']).__next__)
    with pytest.raises(RuntimeError,match='cambiaron'):gate.validate_or_run('core',force=True)


def test_pr_gate_fingerprint_clean_and_git_fallbacks(tmp_path, monkeypatch):
    from quality import pr_gate as gate
    (tmp_path / '.git').mkdir()
    (tmp_path / 'file.txt').write_text('owned')
    (tmp_path / 'link.txt').symlink_to('file.txt')
    monkeypatch.setattr(gate, 'git', lambda repo, *args: 'head')

    def files(command, **kwargs):
        return b'' if '--stage' in command else b'file.txt\0link.txt\0missing.txt\0'
    monkeypatch.setattr(gate.subprocess, 'check_output', files)
    assert len(gate.fingerprint(tmp_path)) == 64
    monkeypatch.setattr(gate.subprocess, 'check_output', lambda command, **kwargs: b'160000 commit 0\tsubmodule\0' if '--stage' in command else b'')
    with pytest.raises(RuntimeError, match='submódulos'): gate.fingerprint(tmp_path)
    (tmp_path / 'directory').mkdir()
    monkeypatch.setattr(gate.subprocess, 'check_output', lambda command, **kwargs: b'' if '--stage' in command else b'directory\0')
    with pytest.raises(RuntimeError, match='sin importar'): gate.fingerprint(tmp_path)

    monkeypatch.setattr(gate, 'git', lambda repo, *args: '')
    gate.clean(tmp_path)
    monkeypatch.setattr(gate, 'git', lambda repo, *args: 'dirty')
    with pytest.raises(RuntimeError, match='guarda los cambios'): gate.clean(tmp_path)


def test_pr_gate_install_hooks_and_main_dispatch(tmp_path, monkeypatch, capsys):
    from quality import pr_gate as gate
    hooks = tmp_path / 'hooks'; hooks.mkdir()
    active = hooks / 'custom'; active.write_text('#!/bin/sh\n'); active.chmod(0o755)
    monkeypatch.setattr(gate, 'ROOT', tmp_path)
    monkeypatch.setattr(gate, 'git', lambda repo, *args: str(hooks) if args[0] == 'rev-parse' else 'worktree ' + str(tmp_path))
    monkeypatch.setattr(gate.subprocess, 'run', lambda *a, **k: SimpleNamespace(stdout='', returncode=0))
    with pytest.raises(RuntimeError, match='hooks Git propios'): gate.install_hooks()
    active.unlink()
    gate.install_hooks()
    assert 'Hook pre-push' in capsys.readouterr().out
    monkeypatch.setattr(gate.subprocess, 'run', lambda *a, **k: SimpleNamespace(stdout='other-hooks', returncode=0))
    with pytest.raises(RuntimeError, match='hooks propios'): gate.install_hooks()

    events = []
    monkeypatch.setattr(gate, 'install_hooks', lambda: events.append('install'))
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'install']); gate.main(); assert events == ['install']
    monkeypatch.setattr(gate, 'fingerprint', lambda: 'digest')
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'source-hash']); gate.main(); assert 'digest' in capsys.readouterr().out
    monkeypatch.setattr(gate, 'impact_plan', lambda base: {'version':2,'mode': 'component', 'components': ['gate']})
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'plan']); gate.main(); assert json.loads(capsys.readouterr().out)['mode'] == 'component'
    other = tmp_path / 'other'; other.mkdir()
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'check', '--repo', str(other)])
    with pytest.raises(RuntimeError, match='raíz del monorepo'): gate.main()

    monkeypatch.setattr(gate, 'clean', lambda repo: events.append('clean'))
    monkeypatch.setattr(gate, 'validate_or_run', lambda *args: events.append(('validate', args[0])))
    calls = []
    monkeypatch.setattr(gate.subprocess, 'run', lambda args, **kwargs: calls.append(args) or SimpleNamespace(returncode=0))
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'create-pr', '--', '--draft'])
    gate.main()
    assert events[-2:] == ['clean', ('validate', 'impact')]
    assert calls[-1][-1] == '--draft'


def test_pr_gate_cached_component_and_regular_check_outcomes(tmp_path, monkeypatch, capsys):
    from quality import pr_gate as gate
    missing = tmp_path / 'missing'
    with pytest.raises(RuntimeError, match='checkout'): gate.fingerprint(missing)
    receipt = tmp_path / 'receipt.json'; receipt.write_text('{}')
    monkeypatch.setattr(gate, 'STATE', tmp_path); monkeypatch.setattr(gate, 'RECEIPT', receipt)
    monkeypatch.setattr(gate, 'fingerprint', lambda: 'same')
    monkeypatch.setattr(gate, 'valid_receipt', lambda *a, **k: True)
    gate.validate_or_run('core')
    assert 'recibo vigente' in capsys.readouterr().out

    monkeypatch.setattr(gate, 'valid_receipt', lambda *a, **k: False)
    monkeypatch.setattr(gate, 'require_coverage', lambda: 'coverage')
    with pytest.raises(RuntimeError, match='Invalid impact plan'):
        gate.validate_or_run('impact', force=True, plan={'mode': 'integration'})

    monkeypatch.setattr(gate, 'ROOT', tmp_path)
    monkeypatch.setattr(gate, 'impact_plan', lambda base: {'version':2,'mode': 'component', 'components': ['gate']})
    monkeypatch.setattr(gate, 'validate_or_run', lambda *a, **k: None)
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'check'])
    gate.main()


def test_unit_coverage_measure_all_tool_paths(tmp_path,monkeypatch):
    coverage=load('coverage_extra','test/unit-coverage/run.py');monkeypatch.setattr(coverage,'ROOT',tmp_path)
    app=tmp_path/'app';(app/'tests/unit').mkdir(parents=True);(app/'tests/unit/a.test.mjs').write_text('')
    coverage.APPS={'node':('app','c8',['src/**/*.js']),'py':('app','python',['pkg']),'php':('app','php',['src'])}
    def execute(command,cwd,env,log):
        out=tmp_path/'reports'/('node' if 'c8' in command[0] else 'py');out.mkdir(parents=True,exist_ok=True)
        if 'c8' in command[0]:(out/'coverage-summary.json').write_text(json.dumps({'total':{'lines':{'total':10,'covered':9},'branches':{'total':2,'covered':1},'functions':{'total':4,'covered':3}}}))
        if 'json' in command:(out/'coverage.json').write_text(json.dumps({'totals':{'num_statements':10,'covered_lines':9,'num_branches':2,'covered_branches':1}}))
        if 'combine' in command:(out/'function-coverage.json').write_text(json.dumps({'total':5,'covered':4}))
        if command[:3] == ['docker', 'run', '--rm']:
            php = tmp_path/'reports'/'php'; php.mkdir(parents=True,exist_ok=True)
            if '/coverage-tools/php_coverage_summary.php' in command:
                (php/'php-coverage-summary.json').write_text(json.dumps({
                    'lines': {'total': 10, 'covered': 9},
                    'branches': {'total': 2, 'covered': 1},
                    'functions': {'total': 5, 'covered': 4},
                }))
    monkeypatch.setattr(coverage,'execute',execute)
    node=coverage.measure('node',tmp_path/'reports');assert node['line_percent']==90;assert node['branch_percent']==50;assert node['function_percent']==75
    py=coverage.measure('py',tmp_path/'reports');assert py['lines']['covered']==9;assert py['branch_percent']==50;assert py['function_percent']==80
    php=coverage.measure('php',tmp_path/'reports');assert php['line_percent']==90;assert php['branch_percent']==50;assert php['function_percent']==80


def test_unit_coverage_error_and_named_c8_outcomes(tmp_path, monkeypatch):
    coverage = load('coverage_branch_outcomes', 'test/unit-coverage/run.py')
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    with (tmp_path / 'log').open('w') as log, pytest.raises(RuntimeError, match='command exited 3'):
        monkeypatch.setattr(coverage.subprocess, 'run', lambda *a, **k: SimpleNamespace(returncode=3))
        coverage.execute(['false'], tmp_path, {}, log)
    for counts in ({'total': -1, 'covered': 0}, {'total': 1, 'covered': 2}):
        with pytest.raises(RuntimeError, match='invalid branch'):
            coverage.coverage_dimension(counts, 'branch')
    assert coverage.coverage_dimension({'total': 0, 'covered': 0}, 'branch', 'not measured')[2]['reason'] == 'not measured'
    coverage.validate_source_map_report('catalogo', {'dist/file.js': {}})
    with pytest.raises(RuntimeError, match='retained dist'):
        coverage.validate_source_map_report('mercadopago', {'dist/file.js': {}, 'total': {}})

    apps = {'mercadopago': ('mp', 'c8', ['src/**/*.ts']),
            'monitoring': ('monitor', 'c8', ['agent/**/*.cjs']),
            'missing': ('missing', 'c8', ['src/**/*.js'])}
    coverage.APPS = apps
    for name, pattern in [('mp', 'a.test.cjs'), ('monitor', 'a.test.cjs')]:
        (tmp_path / name / 'tests/unit').mkdir(parents=True)
        (tmp_path / name / 'tests/unit' / pattern).write_text('')
    (tmp_path / 'monitor/agent').mkdir()
    stale = tmp_path / 'reports/monitoring/function-calls-stale.json'
    stale.parent.mkdir(parents=True); stale.write_text('{}')

    def execute(command, cwd, env, log):
        if '--config' not in command:
            return
        name = 'mercadopago' if cwd.name == 'mp' else 'monitoring'
        directory = tmp_path / 'reports' / name
        directory.mkdir(parents=True, exist_ok=True)
        (directory / 'coverage-summary.json').write_text(json.dumps({'total': {
            'lines': {'total': 10, 'covered': 10}, 'branches': {'total': 4, 'covered': 4},
            'functions': {'total': 2, 'covered': 2}}}))
    monkeypatch.setattr(coverage, 'execute', execute)
    assert coverage.measure('mercadopago', tmp_path / 'reports')['branch_percent'] == 100
    assert coverage.measure('monitoring', tmp_path / 'reports')['function_percent'] == 100
    assert not stale.exists()
    with pytest.raises(RuntimeError, match='no unit test files'):
        coverage.measure('missing', tmp_path / 'reports')


def test_unit_coverage_main_validates_arguments_and_records_errors(tmp_path, monkeypatch):
    coverage = load('coverage_main_outcomes', 'test/unit-coverage/run.py')
    coverage.APPS = {'ok': ('.', 'python', ['owned']), 'bad': ('.', 'python', ['owned'])}
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(sys, 'argv', ['coverage', 'unknown', '--output', str(tmp_path / 'out')])
    with pytest.raises(SystemExit): coverage.main()
    monkeypatch.setattr(sys, 'argv', ['coverage', 'ok', '--minimum', '101', '--output', str(tmp_path / 'out')])
    with pytest.raises(SystemExit): coverage.main()
    monkeypatch.setattr(sys, 'argv', ['coverage', 'ok', '--branch-minimum', '101',
                                     '--output', str(tmp_path / 'out')])
    with pytest.raises(SystemExit): coverage.main()

    row = {'app': 'ok', 'lines': {'total': 10, 'covered': 9},
           'branches': {'total': 2, 'covered': 2}, 'functions': {'total': 10, 'covered': 9},
           'line_percent': 90, 'branch_percent': 100, 'function_percent': 90,
           'branch_observation': {'status': 'measured'}, 'function_observation': {'status': 'measured'}}
    monkeypatch.setattr(coverage, 'measure', lambda app, output: row.copy() if app == 'ok' else (_ for _ in ()).throw(RuntimeError('broken')))
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda command, **kwargs: '' if kwargs.get('text') and 'status' in command else 'head' if kwargs.get('text') else b'patch')
    summary = tmp_path / 'step-summary.md'; monkeypatch.setenv('GITHUB_STEP_SUMMARY', str(summary))
    monkeypatch.setattr(sys, 'argv', ['coverage', 'ok', 'bad', '--output', str(tmp_path / 'out')])
    assert coverage.main() == 1
    assert 'broken' in (tmp_path / 'out/summary.json').read_text()
    assert '| ok | 90%' in summary.read_text()
    monkeypatch.setattr(sys, 'argv', ['coverage', 'ok', '--output', str(tmp_path / 'out')])
    assert coverage.main() == 0


def test_quality_runner_build_start_and_test_paths(tmp_path,monkeypatch):
    from quality import run as runner
    from PIL import Image
    png=tmp_path/'capture.png';Image.new('RGB',(19,23),'white').save(png)
    assert runner.png_dimensions(png)==(19,23)
    png.write_text('bad')
    with pytest.raises(RuntimeError,match='PNG inválida'):runner.png_dimensions(png)
    calls=[];state=tmp_path/'.local-quality';monkeypatch.setattr(runner,'ROOT',tmp_path);monkeypatch.setattr(runner,'STATE',state);monkeypatch.setattr(runner,'PATHS',{'core':{**runner.PATHS['core'],'markers':'core'},'directus-akeneo':{**runner.PATHS['directus-akeneo'],'markers':'catalog'}})
    monkeypatch.setattr(runner,'run',lambda args,**kwargs:calls.append(('run',args,kwargs)) or SimpleNamespace(returncode=0,stdout='[]'))
    def fake_compose(*args,**kwargs):
        calls.append(('compose',args,kwargs))
        if 'test/quality/tests/visual' in args:
            actual=tmp_path/'reports/visual/example.png'
            baseline=tmp_path/'test/quality/baselines/example.png'
            actual.parent.mkdir(parents=True,exist_ok=True);baseline.parent.mkdir(parents=True,exist_ok=True)
            Image.new('RGB',(19,23),'white').save(actual);Image.new('RGB',(19,23),'white').save(baseline)
        return SimpleNamespace(returncode=0,stdout='client_id: id, secret: sec')
    monkeypatch.setattr(runner,'compose',fake_compose)
    import quality.pr_gate as gate;monkeypatch.setattr(gate,'fingerprint',lambda:'hash');monkeypatch.setattr(gate,'git',lambda *args:'head');monkeypatch.setitem(sys.modules,'pr_gate',gate)
    runner.build_images('directus-akeneo');assert any('build' in c[1] for c in calls)
    import quality.extras as extras;monkeypatch.setattr(extras,'prepare_catalog',lambda compose,env,state:calls.append(('catalog',(),{})));monkeypatch.setitem(sys.modules,'extras',extras)
    runner.start_services('directus-akeneo');assert (state/'ready.json').exists()
    import quality.results as results;monkeypatch.setattr(results,'require_executed',lambda report:report.write_text('<x/>') or {'tests':1});monkeypatch.setitem(sys.modules,'results',results)
    report=tmp_path/'reports/all.xml';report.parent.mkdir(parents=True);report.write_text('<x/>');monkeypatch.setenv('QUALITY_REPORT_DIR','reports')
    runner.tests('all','core',smoke=True,update=True);assert any('--update-visuals' in c[1] for c in calls if c[0]=='compose')
    for name in ('contracts-evidence.json','integration-evidence.json','e2e-evidence.json','performance-evidence.json'):
        evidence=json.loads((report.parent/name).read_text())
        assert evidence['path']=='core' and evidence['source_hash']=='hash'
    runner.tests('visual','core')
    assert any('TRUNCATE TABLE search_vote' in c[1] for c in calls if c[0]=='compose')
    visual_evidence=json.loads((report.parent/'visual-evidence.json').read_text())
    assert visual_evidence['baseline_update'] is False
    assert visual_evidence['visual_artifacts'][0]['width']==19
    runner.tests('visual','core',update=True)
    assert not (report.parent/'visual-evidence.json').exists()


def test_project_decisions_fields_and_main_mutations(tmp_path, monkeypatch, capsys):
    issue = {'issue': {'number': 7, 'labels': [{'name': 'needs-design'}]}}
    assert project.decide('issues', dict(issue, action='labeled', label={'name': 'needs-design'})).status == 'Design'
    assert project.decide('issues', dict(issue, action='labeled', label={'name': 'agent-ready'})).status == 'Ready'
    assert project.decide('issues', dict(issue, action='labeled', label={'name': 'blocked'})).check_blocked
    assert project.decide('issues', dict(issue, action='unlabeled', label={'name': 'agent-ready'})).status == 'Design'
    pr = {'number': 8, 'draft': False, 'merged': True}
    assert project.decide('pull_request', {'action': 'opened', 'pull_request': pr}).status == 'Final Verification'
    assert project.decide('pull_request', {'action': 'synchronize', 'pull_request': pr}).status == 'Final Verification'
    assert project.decide('pull_request', {'action': 'opened', 'pull_request': {**pr, 'draft': True}}).status == 'In Progress'
    assert project.decide('pull_request', {'action': 'labeled', 'label': {'name': 'blocked'}, 'pull_request': pr}).check_blocked
    assert project.decide('pull_request', {'action': 'closed', 'pull_request': pr}).status == 'In Production'
    run = {'workflow_run': {'conclusion': 'failure', 'pull_requests': [{'number': 8}]}}
    assert project.decide('workflow_run', run).needs_quality_check
    assert project.decide('workflow_dispatch', {'inputs': {'number': '7'}}).error
    assert project.decide('workflow_dispatch', {'inputs': {'number': '8', 'kind': 'pr', 'smoke_passed': 'true', 'observed': 'TRUE'}}).linked
    assert project.has_blocked_reason([{'body': ' Blocked: waiting'}])

    monkeypatch.setattr(project, 'graphql', lambda *a, **k: {'user': {'projectV2': None}})
    with pytest.raises(RuntimeError, match='not found'):
        project.project_field('t', 'o', 1)
    statuses = [{'id': str(i), 'name': s} for i, s in enumerate(project.STATUSES[:-1])]
    monkeypatch.setattr(project, 'graphql', lambda *a, **k: {'user': {'projectV2': {'id': 'p', 'field': {'id': 'f', 'options': statuses}}}})
    with pytest.raises(RuntimeError, match='missing options'):
        project.project_field('t', 'o', 1)
    monkeypatch.setattr(project, 'graphql', lambda *a, **k: {'repository': {'pullRequest': {'id': 'pr', 'closingIssuesReferences': {'nodes': [{'id': 'i', 'number': 7}]}}}})
    assert project.content_node('t', 'o/r', 'pr', 8) == ('pr', ['i'])

    event = tmp_path / 'event.json'
    event.write_text(json.dumps({'inputs': {'number': '7'}}))
    assert project.main(['--event-name', 'workflow_dispatch', '--event-path', str(event)]) == 1
    event.write_text(json.dumps({'action': 'labeled', 'label': {'name': 'blocked'}, 'issue': {'number': 7}}))
    monkeypatch.setenv('GITHUB_REPOSITORY', 'o/r')
    monkeypatch.setattr(project, '_request', lambda *a, **k: [{'body': 'Blocked: dependency'}])
    assert project.main(['--event-name', 'issues', '--event-path', str(event)]) == 0
    monkeypatch.setattr(project, '_request', lambda *a, **k: [])
    assert project.main(['--event-name', 'issues', '--event-path', str(event)]) == 1

    event.write_text(json.dumps({'action': 'opened', 'issue': {'number': 7}}))
    for key in ('PROJECT_TOKEN', 'PROJECT_OWNER', 'PROJECT_NUMBER'):
        monkeypatch.delenv(key, raising=False)
    assert project.main(['--event-name', 'issues', '--event-path', str(event)]) == 1
    monkeypatch.setenv('PROJECT_TOKEN', 't'); monkeypatch.setenv('PROJECT_OWNER', 'o'); monkeypatch.setenv('PROJECT_NUMBER', '1')
    monkeypatch.setattr(project, 'project_field', lambda *a: ('p', 'f', {'Backlog': 'opt'}))
    monkeypatch.setattr(project, 'content_node', lambda *a: ('content', []))
    changed = []
    monkeypatch.setattr(project, 'set_status', lambda *a: changed.append(a))
    assert project.main(['--event-name', 'issues', '--event-path', str(event)]) == 0
    assert changed[0][-1] == 'content' and 'Status -> Backlog' in capsys.readouterr().out


def test_dora_project_creation_options_records_and_main(tmp_path, monkeypatch, capsys):
    field_names = (dora.DORA_FIELD, dora.WEEK_FIELD, dora.LEAD_FIELD, dora.RECOVERY_FIELD)
    load_count = {'value': 0}
    calls = []

    def api(token, query, variables):
        calls.append((query, variables))
        if 'query($owner' in query:
            load_count['value'] += 1
            nodes = [] if load_count['value'] == 1 else [
                {'id': 'f-' + name, 'name': name, 'dataType': 'NUMBER', 'options': []}
                for name in field_names
            ]
            if nodes:
                nodes[0]['options'] = [{'id': 'deploy', 'name': dora.DEPLOY, 'color': 'GRAY', 'description': ''}, {'id': 'incident', 'name': dora.INCIDENT, 'color': 'GRAY', 'description': ''}]
                nodes[1]['options'] = [{'id': 'old', 'name': '2025-W01', 'color': 'GRAY', 'description': None}]
            return {'user': {'projectV2': {'id': 'project', 'fields': {'nodes': nodes}}}}
        if 'updateProjectV2Field' in query:
            return {'updateProjectV2Field': {'projectV2Field': {'options': [
                {'id': 'new-week', 'name': '2026-W01', 'color': 'BLUE', 'description': ''}
            ]}}}
        if 'addProjectV2ItemById' in query:
            return {'addProjectV2ItemById': {'item': {'id': 'item'}}}
        return {}

    monkeypatch.setattr(dora, 'graphql', api)
    metrics = dora.Project('t', 'o', 1)
    assert load_count['value'] == 2 and len([c for c in calls if 'createProjectV2Field' in c[0]]) == 4
    assert metrics.option_id(dora.DORA_FIELD, dora.DEPLOY) == 'deploy'
    assert metrics.option_id(dora.WEEK_FIELD, '2026-W01') == 'new-week'
    metrics.record('content', {'dora': dora.DEPLOY, 'week': '2026-W01', 'lead': 3.5})
    metrics.record('incident-content', {'dora': dora.INCIDENT, 'week': '2026-W01', 'recovery': None})
    assert any('clearProjectV2ItemFieldValue' in query for query, _ in calls)

    monkeypatch.setattr(dora, 'graphql', lambda *a, **k: {'user': {'projectV2': None}})
    with pytest.raises(RuntimeError, match='not found'):
        dora.Project('t', 'missing', 1)

    event = tmp_path / 'event.json'
    event.write_text(json.dumps({'repository': {'default_branch': 'main'}}))
    monkeypatch.setenv('PROJECT_TOKEN', 't'); monkeypatch.setenv('PROJECT_OWNER', 'o'); monkeypatch.setenv('PROJECT_NUMBER', '1'); monkeypatch.setenv('GITHUB_REPOSITORY', 'o/r')
    output = tmp_path / 'output'
    monkeypatch.setenv('GITHUB_OUTPUT', str(output))
    monkeypatch.setattr(dora, 'fetch_all', lambda *a: [('one', {
        'dora': dora.DEPLOY, 'kind': 'pr', 'number': 2, 'week': '2026-W01', 'month': '2026-01', 'lead': 4,
    })])
    recorded = []
    summaries = []
    class FakeProject:
        def __init__(self, *args): pass
        def record(self, *args): recorded.append(args)
        def record_summaries(self, rows): summaries.extend(rows)
    monkeypatch.setattr(dora, 'Project', FakeProject)
    assert dora.main(['--event-name', 'workflow_dispatch', '--event-path', str(event)]) == 0
    assert recorded and '1 items recorded' in capsys.readouterr().out
    assert output.read_text() == 'updated=true\n'
    assert dora.main(['--summaries', '--event-name', 'workflow_dispatch', '--event-path', str(event)]) == 0
    assert {row[1] for row in summaries} == {dora.WEEK_SUMMARY, dora.MONTH_SUMMARY}


def test_risk_cli_commands_changed_files_and_fallback_scan(tmp_path, monkeypatch, capsys):
    (tmp_path / 'agent-risk.yml').write_text(config_text())
    (tmp_path / 'docs').mkdir(); (tmp_path / 'docs/a.md').write_text('ok')
    (tmp_path / 'src').mkdir(); (tmp_path / 'src/a.py').write_text('ok')
    assert risk.main(['classify', '--root', str(tmp_path), '--output', 'level', 'docs/a.md']) == 0
    assert capsys.readouterr().out.strip() == 'low'
    monkeypatch.setattr(risk, 'validate', lambda *a: ([], []))
    assert risk.main(['validate', '--root', str(tmp_path), '--output', 'json']) == 0
    assert '"errors": []' in capsys.readouterr().out
    assert risk.main(['lint-files', '--root', str(tmp_path), 'docs/a.md']) == 0
    assert 'files checked' in capsys.readouterr().out
    args = SimpleNamespace(root=str(tmp_path), config=None, config_ref=None, paths=[], base=None, head=None, output='text')
    assert risk.cmd_classify(args) == 0 and 'indeterminate' in capsys.readouterr().out
    lint_args = SimpleNamespace(root=str(tmp_path), paths=[], base=None, head=None)
    assert risk.cmd_lint_files(lint_args) == 1 and 'VERIFY_ENV' in capsys.readouterr().out

    monkeypatch.setattr(risk, 'git', lambda root, *args: 'M\0docs/a.md\0R100\0old.py\0src/a.py\0')
    assert risk.changed_files(str(tmp_path), 'base', 'head') == ['docs/a.md', 'old.py', 'src/a.py']
    monkeypatch.setattr(risk, 'git', lambda *a, **k: (_ for _ in ()).throw(RuntimeError('no git')))
    (tmp_path / '.git').mkdir(); (tmp_path / '.git/ignored').write_text('x')
    walk = risk.os.walk

    def reverse_walk(root):
        for directory, subdirs, files in walk(root):
            subdirs.sort(reverse=True)
            yield directory, subdirs, sorted(files, reverse=True)

    monkeypatch.setattr(risk.os, 'walk', reverse_walk)
    assert risk.tracked_files(str(tmp_path)) == ['agent-risk.yml', 'docs/a.md', 'src/a.py']


@pytest.mark.parametrize('text, message', [
    ('version: &anchor\ndefault: critical\npaths: {}', 'unsupported'),
    ('version: 1\ndefault: critical\npaths: nope', 'mapping'),
    ('version: 1\ndefault: critical\npaths:\n  - stray', 'outside a level'),
    ('version: 1\ndefault: critical\npaths:\n  low:\n    -', 'empty list item'),
    ('version: 1\ndefault: critical\npaths:\n  low\n', 'expected'),
    ('version: 1\ndefault: critical\npaths:\n  low: []\n   normal: []', 'inconsistent'),
    ('version: 1\ndefault: critical\npaths:\n  low: []\n  low: []', 'duplicate level'),
    ('version: 1\ndefault: critical', 'missing paths'),
    (' version: 1\ndefault: critical\npaths: {}', 'unexpected indentation'),
    ('version 1\ndefault: critical\npaths: {}', "expected 'key"),
    ('version: 1\nversion: 1\ndefault: critical\npaths: {}', 'duplicate key'),
])
def test_risk_more_invalid_configurations(text, message):
    with pytest.raises(risk.ConfigError, match=message):
        risk.parse_config(text)


def test_risk_codeowners_validation_and_structured_lints(tmp_path, monkeypatch):
    (tmp_path / 'agent-risk.yml').write_text(config_text('  critical: ["src/**"]\n  normal: ["src/**"]\n  low: ["docs/**"]'))
    (tmp_path / 'src').mkdir(); (tmp_path / 'src/a.py').write_text('x')
    (tmp_path / 'docs').mkdir(); (tmp_path / 'docs/a.yml').write_text('bad: [')
    (tmp_path / 'docs/a.toml').write_text('bad =')
    (tmp_path / 'docs/large.txt').write_bytes(b'x' * (risk.MAX_LINT_SIZE + 1))
    owners = tmp_path / 'CODEOWNERS'; owners.write_text('/other/ @team')
    monkeypatch.setattr(risk, 'tracked_files', lambda root: ['src/a.py', 'docs/a.yml'])
    errors, warnings = risk.validate(str(tmp_path), codeowners_path=str(owners))
    assert not errors and any('highest level wins' in warning for warning in warnings)
    assert any('critical files have no owner' in warning for warning in warnings)
    assert 'invalid YAML' in risk.lint_file(str(tmp_path), 'docs/a.yml')
    class TomlError(Exception): pass
    monkeypatch.setitem(sys.modules, 'tomllib', SimpleNamespace(
        TOMLDecodeError=TomlError,
        loads=lambda text: (_ for _ in ()).throw(TomlError('bad toml')),
    ))
    assert 'invalid TOML' in risk.lint_file(str(tmp_path), 'docs/a.toml')
    assert 'larger than' in risk.lint_file(str(tmp_path), 'docs/large.txt')
    monkeypatch.setattr(risk, 'load_config', lambda *a: (_ for _ in ()).throw(risk.ConfigError('broken')))
    assert risk.validate(str(tmp_path)) == (['broken'], [])


def test_quality_runner_remaining_service_suite_and_main_paths(tmp_path, monkeypatch):
    from quality import run as runner
    calls = []
    state = tmp_path / '.local-quality'; state.mkdir(); (state / 'fixture.json').write_text('{}')
    monkeypatch.setattr(runner, 'ROOT', tmp_path); monkeypatch.setattr(runner, 'STATE', state)
    monkeypatch.setattr(runner, 'PATHS', {'core': {**runner.PATHS['core'], 'markers': 'core'}, 'full': {**runner.PATHS['full'], 'markers': 'full'}})
    monkeypatch.setattr(runner, 'ENV', {})

    def fake_run(args, **kwargs):
        calls.append(('run', args, kwargs))
        return SimpleNamespace(returncode=0, stdout=json.dumps([{'Config': {'Labels': {'org.literaria.source-hash': 'hash'}}}]))
    monkeypatch.setattr(runner, 'run', fake_run)
    monkeypatch.setattr(runner, 'compose', lambda *args, **kwargs: calls.append(('compose', args, kwargs)) or SimpleNamespace(returncode=0))
    import quality.pr_gate as gate
    monkeypatch.setattr(gate, 'fingerprint', lambda: 'hash')
    monkeypatch.setattr(gate, 'git', lambda *args: 'head')
    monkeypatch.setitem(sys.modules, 'pr_gate', gate)
    monkeypatch.setenv('QUALITY_PREBUILT', '1')
    runner.build_images('core')
    assert sum(1 for kind, args, _ in calls if kind == 'run' and args[:3] == ['docker', 'image', 'inspect']) == 6

    import quality.extras as extras
    monkeypatch.setattr(extras, 'prepare_catalog', lambda *a: calls.append(('catalog', (), {})))
    monkeypatch.setattr(extras, 'prepare_erp', lambda *a: calls.append(('erp', (), {})))
    monkeypatch.setattr(extras, 'prepare_orchestration', lambda *a, **kwargs: calls.append(('orchestration', (), kwargs)))
    monkeypatch.setattr(extras, 'prepare_celesa_intake', lambda *a: calls.append(('celesa-intake', (), {})))
    monkeypatch.setattr(runner, 'configure_thema_qa', lambda: calls.append(('thema-config', (), {})))
    monkeypatch.setattr(runner, 'configure_akeneo_native_qa', lambda: calls.append(('akeneo-native-config', (), {})))
    monkeypatch.setattr(runner, 'configure_erp_inventory_qa', lambda: calls.append(('erp-inventory-config', (), {})))
    monkeypatch.setattr(runner, 'prepare_thema_qa', lambda: calls.append(('thema', (), {})))
    monkeypatch.setitem(sys.modules, 'extras', extras)
    monkeypatch.setattr(runner.subprocess, 'run', lambda *a, **k: SimpleNamespace(returncode=2))
    runner.start_services('full')
    assert (state / 'ready.json').exists() and any(kind == 'erp' for kind, _, _ in calls)
    assert any(kind == 'orchestration' and kw == {'native_akeneo': True, 'erp_inventory': True} for kind, _, kw in calls)
    assert any(kind == 'celesa-intake' for kind, _, _ in calls)
    assert [kind for kind, *_ in calls].index('thema-config') < [kind for kind, *_ in calls].index('thema')
    order = [args for kind, args, _ in calls if kind == 'compose' and args[:1] in (('up',), ('--profile',))]
    assert [kind for kind, *_ in calls].index('erp-inventory-config') < [kind for kind, *_ in calls].index('erp')
    stores = order.index(('--profile', 'erp', 'up', '-d', 'erp-db', 'erp-redis'))
    assert stores < order.index(('up', '-d', '--wait', '--wait-timeout', '600', 'medusa'))
    assert [kind for kind, *_ in calls].index('erp') > next(
        i for i, (kind, args, _) in enumerate(calls) if kind == 'compose' and args[-1] == 'erp-redis')

    import quality.results as results
    monkeypatch.setattr(
        results, 'require_executed',
        lambda report: report.write_text('<x/>') or {'tests': 1})
    monkeypatch.setitem(sys.modules, 'results', results)
    runner.tests('integration', 'full')
    assert [kind for kind, *_ in calls].count('erp-inventory-config') == 2
    assert any('test-local-stock-guard.cjs' in ' '.join(args) for kind, args, _ in calls if kind == 'compose')
    runner.unit_suites()
    assert any('test-payment-plugin.sh' in ' '.join(args) for kind, args, _ in calls if kind == 'run')
    assert any(
        'PYTHONPATH=/workspace/apps/inventario/bookstore_imports:/workspace/apps/inventario/scripts' in args
        for kind, args, _ in calls if kind == 'compose'
    )

    events = []
    monkeypatch.setattr(runner, 'prepare', lambda path, parallel=None: events.append(('prepare', path, bool(parallel))))
    monkeypatch.setattr(runner, 'tests', lambda suite, path, **kwargs: events.append(('tests', suite, path, kwargs)))
    monkeypatch.setattr(runner, 'clear_runtime', lambda: events.append(('clear',)))
    monkeypatch.setattr(sys, 'argv', ['run.py', 'ci', '--path', 'core'])
    runner.main()
    assert ('prepare', 'core', True) in events and len([event for event in events if event[0] == 'tests']) == 6
    e2e_event=next(event for event in events if event[:2]==('tests','e2e'))
    visual_event=next(event for event in events if event[:2]==('tests','visual'))
    assert e2e_event[3]['smoke'] is False and visual_event[3]['smoke'] is True
    events.clear(); monkeypatch.setattr(sys, 'argv', ['run.py', 'baseline', '--path', 'core'])
    runner.main()
    assert events[-1][3]['update'] is True


def test_quality_runner_additional_branch_outcomes(tmp_path, monkeypatch):
    from quality import run as runner
    calls = []
    monkeypatch.setattr(runner.subprocess, 'check_output', lambda *a, **k: 'desktop\n')
    monkeypatch.setattr(runner.subprocess, 'run', lambda args, **kwargs: calls.append(('subprocess', args)) or SimpleNamespace(returncode=0))
    runner.run(['docker', 'build', '.'])
    runner.run(['python', '--version'])
    assert runner.ENV['DOCKER_CONTEXT'] == 'desktop'

    state = tmp_path / '.local-quality'; state.mkdir()
    monkeypatch.setattr(runner, 'ROOT', tmp_path); monkeypatch.setattr(runner, 'STATE', state)
    monkeypatch.setattr(runner, 'ENV', {})
    monkeypatch.setattr(runner, 'PATHS', {'core': {**runner.PATHS['core'], 'markers': 'core'},
                                         'directus-akeneo': {**runner.PATHS['directus-akeneo'], 'markers': 'catalog'}})
    import quality.pr_gate as gate
    monkeypatch.setattr(gate, 'fingerprint', lambda: 'hash')
    monkeypatch.setattr(gate, 'git', lambda *args: 'head')
    monkeypatch.setitem(sys.modules, 'pr_gate', gate)
    monkeypatch.delenv('QUALITY_PREBUILT', raising=False)
    monkeypatch.setattr(runner, 'run', lambda args, **kwargs: calls.append(('run', args)) or SimpleNamespace(returncode=0, stdout=''))
    monkeypatch.setattr(runner, 'compose', lambda *args, **kwargs: calls.append(('compose', args)) or SimpleNamespace(returncode=0))
    runner.build_images('core')
    assert any(kind == 'run' and args[:2] == ['docker', 'build'] for kind, args in calls)

    monkeypatch.setenv('QUALITY_PREBUILT', '1')
    monkeypatch.setattr(runner, 'run', lambda *a, **k: SimpleNamespace(stdout=json.dumps([{'Config': {'Labels': {'org.literaria.source-hash': 'other'}}}])))
    with pytest.raises(RuntimeError, match='otras fuentes'): runner.build_images('core')

    monkeypatch.delenv('QUALITY_PREBUILT', raising=False)
    monkeypatch.setattr(runner, 'run', lambda args, **kwargs: calls.append(('run', args)) or SimpleNamespace(returncode=0, stdout=''))
    monkeypatch.setattr(runner.subprocess, 'run', lambda *a, **k: SimpleNamespace(returncode=0))
    runner.start_services('core')
    assert (state / 'ready.json').exists()
    monkeypatch.setattr(runner.subprocess, 'run', lambda *a, **k: SimpleNamespace(returncode=1))
    with pytest.raises(RuntimeError, match='usuario local'): runner.start_services('core')

    runner.unit_suites()
    assert any(kind == 'run' and '--target' in args for kind, args in calls)

    events = []
    monkeypatch.setattr(runner, 'prepare', lambda path, parallel=None: events.append(('prepare', bool(parallel))))
    monkeypatch.setattr(runner, 'tests', lambda suite, path, **kwargs: events.append(('tests', suite, kwargs)))
    monkeypatch.setattr(runner, 'clear_runtime', lambda: None)
    (state / 'fixture.json').write_text('{}')
    monkeypatch.setattr(sys, 'argv', ['run.py', 'all', '--path', 'core'])
    runner.main()
    assert ('prepare', True) in events
    assert [event[1] for event in events if event[0] == 'tests'] == ['unit', 'visual', 'all']
    # Unit suites ride along with a full run only: never with a single suite, a bring-up
    # or the catalog path, which has its own runner.
    (state / 'source.json').write_text('{}')
    for argv, expected in [
        (['run.py', 'test', '--path', 'core'], [('tests', 'visual'), ('tests', 'all')]),
        (['run.py', 'up', '--path', 'core'], [('prepare', False)]),
        (['run.py', 'all', '--path', 'directus-akeneo'], [('prepare', False), ('tests', 'all')]),
    ]:
        events.clear()
        monkeypatch.setattr(sys, 'argv', argv)
        runner.main()
        assert [event[:2] for event in events] == expected, argv
    (state / 'fixture.json').unlink()
    monkeypatch.setattr(sys, 'argv', ['run.py', 'test', '--path', 'core'])
    with pytest.raises(RuntimeError, match='qa-up'): runner.main()

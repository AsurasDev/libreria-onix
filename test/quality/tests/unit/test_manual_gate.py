"""Focused gate execution must certify exactly the plan selected for this revision."""
import importlib
import json
from pathlib import Path
import sys

import pytest

ROOT = Path(__file__).resolve().parents[4]


@pytest.fixture
def impact(monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT / 'test/quality'))
    return importlib.import_module('impact_run')


@pytest.mark.parametrize('report_name,skipped,error', [
    ('test_selected', 0, None),
    ('test_extra', 0, 'Casos distintos'),
    ('test_selected', 1, 'incompletos'),
])
def test_docker_compares_the_actual_junit_nodes_and_always_cleans(
        impact, tmp_path, monkeypatch, report_name, skipped, error):
    events = []
    plan = {'services': ['medusa'], 'scenarios': ['test/quality/tests/integration/example.py::test_selected'], 'routes': []}
    reports = tmp_path / 'reports'
    reports.mkdir()
    def compose(*args):
        events.append(args)
        (reports/'impact.xml').write_text(
            f'<testsuite tests="1" skipped="{skipped}"><testcase classname="tests.integration.example" '
            f'name="{report_name}"/></testsuite>')
    monkeypatch.setattr(impact.qa, 'STATE', tmp_path)
    monkeypatch.setattr(impact.qa, 'compose', compose)
    monkeypatch.setattr(impact.qa, 'run', lambda cmd: events.append(cmd[-1]))
    monkeypatch.setattr(impact.qa, 'build_images', lambda path: events.append(path))
    monkeypatch.setattr(impact.qa, 'start_services', lambda name, services, **kwargs: events.append(services))
    if error:
        with pytest.raises(RuntimeError, match=error):
            impact.execute(plan, lambda: pytest.fail('Unexpected provider run'))
    else:
        impact.execute(plan, lambda: events.append('provider'))
        assert events[-2] == 'provider'
    assert events[0] == events[-1] == 'down'
    assert 'directus-medusa' in events and {'medusa'} in events


def test_no_services_requires_no_docker(impact, monkeypatch):
    monkeypatch.setattr(impact.qa, 'run', lambda *args: pytest.fail('unexpected Docker'))
    impact.execute({'services': [], 'scenarios': []})


@pytest.mark.parametrize('failure', [None, 'bench', 'test-local-stock-guard.cjs', 'test-local-supply.cjs',
                                     'test-inventory-source-recovery.cjs'])
def test_inventory_event_gate_prepares_native_guards_before_cases_and_cleans_on_failure(
        impact, tmp_path, monkeypatch, failure):
    events = []
    reports = tmp_path / 'reports'
    reports.mkdir()
    plan = {'services': ['erpnext', 'medusa'], 'routes': ['inventory-events'],
            'scenarios': ['test/quality/tests/integration/example.py::test_selected']}
    def compose(*args):
        events.append(args)
        if failure and (failure in args or '/quality/' + failure in args):
            raise RuntimeError('native prerequisite failed')
        if args[0] == 'run':
            (reports / 'impact.xml').write_text('<testsuite tests="1" skipped="0">'
                '<testcase classname="tests.integration.example" name="test_selected"/></testsuite>')
    monkeypatch.setattr(impact.qa, 'STATE', tmp_path)
    monkeypatch.setattr(impact.qa, 'compose', compose)
    monkeypatch.setattr(impact.qa, 'run', lambda cmd: events.append(cmd[-1]))
    monkeypatch.setattr(impact.qa, 'build_images', lambda path: None)
    monkeypatch.setattr(impact.qa, 'start_services', lambda *args, **kwargs: None)
    if failure:
        with pytest.raises(RuntimeError, match='native prerequisite failed'):
            impact.execute(plan)
        assert not any(isinstance(event, tuple) and event[0] == 'run' for event in events)
    else:
        impact.execute(plan)
        commands = [event for event in events if isinstance(event, tuple)]
        assert commands[0][-1] == 'bookstore_imports.local_inventory_integration_tests.run'
        assert commands[1][-1] == '/quality/test-local-stock-guard.cjs'
        assert commands[2][-1] == '/quality/test-local-supply.cjs'
        assert commands[3][-1] == '/quality/test-inventory-source-recovery.cjs'
        assert commands[4][0] == 'run'
    assert events[0] == events[-1] == 'down'


@pytest.mark.parametrize('participants,existing,mutated', [
    (['literaria'], False, False), ([], True, False), (['n8n'], True, True),
])
def test_scoped_receipt_requires_selected_checks_coverage_and_stable_sources(
        participants, existing, mutated, impact, tmp_path, monkeypatch):
    from quality import pr_gate as gate
    commands = []
    hashes = iter(['source', 'different' if mutated else 'source'])
    summary = tmp_path/'summary.json'
    if existing:
        summary.write_text('{}')
    receipt = tmp_path/'pr-receipt.json'
    plan = {'version': 2, 'mode': 'integration', 'coverage': ['literaria'], 'pacts': participants}
    monkeypatch.setattr(gate, 'COVERAGE_SUMMARY', summary)
    monkeypatch.setattr(gate, 'RECEIPT', receipt)
    monkeypatch.setattr(gate, 'fingerprint', lambda: next(hashes))
    monkeypatch.setattr(gate, 'record_free_fingerprint', lambda: 'record-free')
    monkeypatch.setattr(gate, 'git', lambda *args: 'head')
    monkeypatch.setattr(gate, 'clean', lambda root: None)
    monkeypatch.setattr(gate, 'valid_coverage', lambda *args, expected: existing and expected == ['literaria'])
    monkeypatch.setattr(gate, 'require_coverage', lambda expected: 'digest' if expected == plan['coverage'] else None)
    monkeypatch.setattr(gate.subprocess, 'run', lambda cmd, **kwargs: commands.append(cmd))
    monkeypatch.setattr(impact, 'execute', lambda current, verify: verify() if verify else None)
    if mutated:
        with pytest.raises(RuntimeError, match='cambiaron'):
            gate.validate_or_run('impact', plan=plan)
        assert not receipt.exists()
    else:
        gate.validate_or_run('impact', plan=plan)
        stored = json.loads(receipt.read_text())
        assert gate.valid_receipt(stored, 'source', 'impact', plan=plan)
        assert not gate.valid_receipt(stored, 'source', 'impact', plan={**plan, 'coverage': ['backend']})
    assert any('coverage-unit' in cmd for cmd in commands) != existing
    assert [cmd for cmd in commands if 'provider' in cmd] == (
        [['node', 'test/pact/run.mjs', 'provider', *participants]] if participants else [])
    assert any('.agent-workflow/selected_checks.py' in cmd for cmd in commands)


def test_selected_installer_prepares_only_the_gate_and_installs_backend_last(monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT/'.agent-workflow'))
    checks = importlib.import_module('selected_checks')
    commands = []
    monkeypatch.setattr(checks.subprocess, 'run', lambda cmd, **kwargs: commands.append(cmd))
    checks.run_components({'mode': 'component', 'components': [
        'apps/libreria/backend', 'test/quality', 'apps/pim', 'apps/inventario']}, install=True)
    assert commands[0][:4] == [sys.executable, '-m', 'pip', 'install']
    assert [cmd[2] for cmd in commands[1:]] == ['apps/inventario/bookstore_imports','apps/libreria/backend']
    for plan in ({'mode':'full'}, {'mode':'component','components':['unknown']}):
        with pytest.raises(RuntimeError, match='Unrecognized'):
            checks.run_components(plan)


def test_explicit_full_is_only_accepted_by_the_manual_check(monkeypatch):
    from quality import pr_gate
    called = []
    monkeypatch.setattr(pr_gate, 'validate_or_run', lambda *args: called.append(args))
    for operation in ('pre-push', 'create-pr', 'plan'):
        monkeypatch.setattr(sys, 'argv', ['pr_gate.py', operation, '--path', 'full'])
        with pytest.raises(RuntimeError, match='manual'):
            pr_gate.main()
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'check', '--path', 'full'])
    pr_gate.main()
    assert called == [('full', True, 'origin/main')]


def test_push_validates_against_the_branch_it_was_cut_from(monkeypatch):
    import subprocess, tempfile
    from quality import pr_gate
    monkeypatch.setenv('GIT_CONFIG_COUNT', '1')
    monkeypatch.setenv('GIT_CONFIG_KEY_0', 'safe.directory')
    monkeypatch.setenv('GIT_CONFIG_VALUE_0', '*')
    (ROOT / '.local-quality').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / '.local-quality') as folder:
        repo = Path(folder)
        git = lambda *args: subprocess.run(['git', '-C', str(repo), *args], check=True,
                                           capture_output=True, text=True).stdout.strip()
        git('init', '-q'); git('config', 'user.name', 'Gate'); git('config', 'user.email', 'gate@example.invalid')
        commit = lambda message: git('commit', '-q', '--allow-empty', '-m', message) or git('rev-parse', 'HEAD')
        main = commit('main')
        assert pr_gate.push_base(repo) == 'origin/main'  # no remote-tracking branches yet
        git('update-ref', 'refs/remotes/origin/main', main)
        assert pr_gate.push_base(repo) == 'origin/main'  # develop is missing
        develop = commit('develop')
        git('update-ref', 'refs/remotes/origin/develop', develop)
        commit('feature')
        assert pr_gate.push_base(repo) == 'origin/develop'
        git('checkout', '-q', '-b', 'release', main)
        git('update-ref', 'refs/remotes/origin/main', commit('main moved'))
        commit('hotfix')  # one commit ahead of main, two ahead of develop
        assert pr_gate.push_base(repo) == 'origin/main'
        git('config', 'qa.base', 'origin/develop')
        assert pr_gate.push_base(repo) == 'origin/develop'

    seen = []
    monkeypatch.setattr(pr_gate, 'push_base', lambda repo: 'origin/develop')
    monkeypatch.setattr(pr_gate, 'impact_plan', lambda base: seen.append(base) or {'version': 2, 'mode': 'blocked', 'reasons': ['x']})
    for argv, expected in [(['pre-push'], 'origin/develop'), (['check'], 'origin/main'),
                           (['pre-push', '--base', 'origin/main'], 'origin/main')]:
        monkeypatch.setattr(sys, 'argv', ['pr_gate.py', *argv])
        with pytest.raises(RuntimeError, match='Clasificación'):
            pr_gate.main()
        assert seen.pop() == expected


def test_missing_base_stops_certification_before_any_runner(monkeypatch):
    from quality import pr_gate
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'check'])
    monkeypatch.setattr(pr_gate, 'impact_plan', lambda base: {'version': 2, 'mode': 'blocked', 'reasons': ['base']})
    monkeypatch.setattr(pr_gate, 'validate_or_run', lambda *args: pytest.fail('unexpected certificate'))
    with pytest.raises(RuntimeError, match='base'):
        pr_gate.main()


def test_unknown_manual_paths_fail(tmp_path, monkeypatch):
    from quality import pr_gate
    monkeypatch.setattr(pr_gate, 'RECEIPT', tmp_path/'receipt.json')
    monkeypatch.setattr(pr_gate, 'fingerprint', lambda: 'source')
    with pytest.raises(RuntimeError, match='Invalid manual path'):
        pr_gate.validate_or_run('unknown', True)

def test_checkout_build_checks_literaria_and_full_keeps_all_three_adapters(impact, tmp_path, monkeypatch):
    from types import SimpleNamespace
    calls = []
    monkeypatch.setattr(impact.qa, 'STATE', tmp_path)
    monkeypatch.setattr(impact.qa, 'compose', lambda *args, **kwargs: calls.append(args))
    monkeypatch.setattr(impact.qa.subprocess, 'run', lambda *args, **kwargs: SimpleNamespace(returncode=0))
    monkeypatch.delenv('QUALITY_PREBUILT', raising=False)
    impact.qa.start_services('impact', {'medusa', 'storefront'})
    assert ('build', '--build-arg', 'STOREFRONT_CHECKS=literaria', 'storefront') in calls
    impact.qa.start_services('core')
    assert ('build', 'storefront') in calls
    dockerfile = (ROOT/'test/quality/docker/storefront.Dockerfile').read_text()
    assert 'ARG STOREFRONT_CHECKS=all' in dockerfile
    assert 'all) set -- literaria segundazo filosofica' in dockerfile

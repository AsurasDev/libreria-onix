"""A mutant counts as detected only when the app's own checks fail; the run never fakes a result."""
import importlib.util
import json
import os
import runpy
import subprocess
import sys

import pytest

from mutation_repo import ROOT, RULES_TS, repo  # noqa: F401 (fixture)
from mutation import runner


def test_app_selection_is_explicit_and_rejects_unknown_names():
    available = {'literaria': 'x', 'medusa': 'y', 'erp': 'z'}
    assert runner.resolve_apps([], available) == ['erp', 'literaria', 'medusa']
    assert runner.resolve_apps(['medusa,literaria', 'medusa'], available) == ['medusa', 'literaria']
    with pytest.raises(ValueError, match='App desconocida: pim'):
        runner.resolve_apps(['pim'], available)
    real = runner.components()
    assert 'pim' not in real and real['gate'] == 'test/quality'
    assert runner.adapter_directory('apps/inventario') == 'apps/inventario/bookstore_imports'
    assert runner.adapter_directory('apps/monitoring') == 'apps/monitoring'


def test_app_evaluation_counts_killed_survived_and_unverified(repo, tmp_path, capsys):
    catalog = tmp_path / 'catalog'
    catalog.mkdir()
    (catalog / 'demo.json').write_text(json.dumps([{'id': 'otro-valor', 'path': 'src/rules.ts',
                                                    'find': 'a === 1', 'replace': 'a === 2', 'why': 'Acepta 2.'}]))
    result = runner.evaluate_app(repo, 'demo', 'apps/demo', 10, '1', 30, tmp_path / 'logs', catalog=catalog)
    assert result['status'] == 'measured' and result['total'] == 8 and result['domain'] == 1
    statuses = {m['operator']: m['status'] for m in result['mutants'] if m['path'].endswith('.ts')}
    assert statuses.pop('estricta-igual') == 'killed' and statuses.pop('catalogo:otro-valor') == 'killed'
    assert set(statuses.values()) == {'survived'}
    assert result['killed'] == 2 and result['score'] == 25.0
    assert (repo / 'apps/demo/src/rules.ts').read_text() == RULES_TS
    assert 'SOBREVIVE' in capsys.readouterr().out

    only_catalog = runner.evaluate_app(repo, 'demo', 'apps/demo', 0, '1', 30, tmp_path / 'logs', catalog=catalog)
    assert only_catalog['total'] == 1 and only_catalog['score'] == 100.0
    (catalog / 'demo.json').write_text(json.dumps([{'id': 'x', 'path': 'src/rules.ts', 'find': 'nunca',
                                                    'replace': 'y', 'why': 'z'}]))
    stale = runner.evaluate_app(repo, 'demo', 'apps/demo', 2, '1', 30, tmp_path / 'logs', catalog=catalog)
    assert stale['status'] == 'env' and 'obsoleta' in stale['reason']
    (repo / 'apps/demo/Makefile').write_text('verify-quick:\n\t@exit 1\n')
    broken = runner.evaluate_app(repo, 'demo', 'apps/demo', 2, '1', 30, tmp_path / 'logs', catalog=tmp_path)
    assert broken['status'] == 'env' and 'sin mutar' in broken['reason']
    (repo / 'apps/demo/Makefile').write_text('verify-quick:\n\t@true\n')
    empty = runner.evaluate_app(repo, 'demo', 'apps/demo', 2, '1', 30, tmp_path / 'logs',
                                exclude=('apps/demo/',), catalog=tmp_path)
    assert empty['status'] == 'env' and 'No hay operadores' in empty['reason']


def test_summary_marks_apps_below_the_minimum_and_unverified_ones():
    survivor = {'status': 'survived', 'path': 'a.ts', 'line': 2, 'operator': 'catalogo:x', 'why': 'Rompe stock.',
                'original': ' x = true\n', 'mutated': ' x = false\n'}
    report = {'apps': {
        'good': {'status': 'measured', 'killed': 2, 'total': 2, 'score': 100.0, 'mutants': []},
        'weak': {'status': 'measured', 'killed': 1, 'total': 3, 'score': 33.3,
                 'mutants': [survivor, {**survivor, 'why': ''}, {**survivor, 'status': 'killed'}]},
        'env': {'status': 'env', 'reason': 'sin dependencias'},
    }}
    lines, failing, unverified = runner.summarize(report, 100)
    assert failing == ['weak'] and unverified == ['env']
    text = '\n'.join(lines)
    assert 'sobrevive a.ts:2 [catalogo:x] Rompe stock.' in text and '- x = true' in text and '+ x = false' in text
    assert 'env          no verificado: sin dependencias' in text
    assert runner.summarize(report, 30)[1] == []


def test_main_reports_every_outcome_and_always_removes_the_worktree(monkeypatch, tmp_path, capsys):
    events = []
    monkeypatch.setattr(runner, 'STATE', tmp_path / 'mutation')
    monkeypatch.setattr(runner, 'components', lambda: {'good': 'apps/good', 'weak': 'apps/weak'})
    monkeypatch.setattr(runner, 'git', lambda root, *args: ' M file\n' if args[0] == 'status' else 'abcdef123\n')
    monkeypatch.setattr(runner, 'create_worktree', lambda root, box: events.append('create'))
    monkeypatch.setattr(runner, 'remove_worktree', lambda root, box: events.append('remove'))
    monkeypatch.setattr(runner, 'link_dependencies', lambda root, box: ['apps/node_modules'])
    outcomes = {
        'good': {'status': 'measured', 'killed': 1, 'total': 1, 'score': 100.0, 'mutants': []},
        'weak': {'status': 'measured', 'killed': 0, 'total': 1, 'score': 0.0, 'mutants': []},
    }
    monkeypatch.setattr(runner, 'evaluate_app', lambda box, app, *args, **kwargs: outcomes[app])

    assert runner.main(['--apps', 'good']) == 0
    output = capsys.readouterr().out
    assert 'Aviso: se mutan los commits' in output and 'good         1/1 detectados (100.0 %)' in output
    report = json.loads((tmp_path / 'mutation/report.json').read_text())
    assert report['head'] == 'abcdef123' and report['linked_dependencies'] == ['apps/node_modules']
    assert runner.main(['--apps', 'good', 'weak']) == 1
    assert 'VERIFY_FAIL: harness-mutation: weak' in capsys.readouterr().out
    outcomes['weak'] = {'status': 'env', 'reason': 'sin checks'}
    assert runner.main([]) == 2
    assert 'VERIFY_ENV: harness-mutation: weak' in capsys.readouterr().out
    assert events == ['create', 'remove'] * 3

    def broken(*args, **kwargs):
        raise RuntimeError('fallo a mitad')
    monkeypatch.setattr(runner, 'evaluate_app', broken)
    with pytest.raises(RuntimeError):
        runner.main(['--apps', 'good'])
    assert events[-1] == 'remove'

    assert runner.main(['--list']) == 0
    assert 'weak         apps/weak' in capsys.readouterr().out
    with pytest.raises(ValueError, match='negativo'):
        runner.main(['--mutants', '-1'])


def test_entry_point_turns_errors_into_verify_env(monkeypatch, capsys):
    namespace = runpy.run_path(str(ROOT / '.agent-workflow/mutation/__main__.py'), run_name='entry')
    assert namespace['cli'](['--list']) == 0 and 'literaria' in capsys.readouterr().out
    assert namespace['cli'](['--apps', 'pim']) == 2
    assert 'VERIFY_ENV: harness-mutation: App desconocida: pim' in capsys.readouterr().err
    result = subprocess.run([sys.executable, str(ROOT / '.agent-workflow/mutation'), '--apps', 'pim'],
                            capture_output=True, text=True)
    assert result.returncode == 2 and 'App desconocida: pim' in result.stderr


def test_policy_already_classifies_the_package_and_make_wires_the_options():
    spec = importlib.util.spec_from_file_location('scope', ROOT / '.agent-workflow/test_scope.py')
    policy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(policy)
    files = ['.agent-workflow/mutation/runner.py', '.agent-workflow/mutation/catalog/erp.json',
             'test/quality/tests/unit/harness_mutation/test_runner.py']
    plan = policy.plan_paths(files)
    assert plan['mode'] == 'component' and plan['coverage'] == ['gate'] and not plan['routes']
    env = {k: v for k, v in os.environ.items() if k not in {'MAKEFLAGS', 'MAKELEVEL'}}
    commands = subprocess.run(['make', '-n', '-f', str(ROOT / 'Makefile'), 'harness-mutation',
                               'APPS=erp medusa', 'MUTANTS=2'],
                              cwd=ROOT, capture_output=True, text=True, check=True, env=env).stdout
    assert '.agent-workflow/mutation --apps erp medusa --mutants "2"' in commands
    assert '--min-score "100"' in commands

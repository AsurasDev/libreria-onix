"""Coverage evidence must fail closed on missing tools and boundary percentages."""
import importlib.util
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location('unit_coverage', ROOT / 'test/unit-coverage/run.py')
coverage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(coverage)


def prepare(monkeypatch, tmp_path):
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {'example': ('.', 'jest', ['src/**/*.js'])})
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda args, **kwargs:
                        b'patch' if '--binary' in args else '' if '--porcelain' in args else 'test-commit')
    monkeypatch.setattr(coverage.sys, 'argv', ['coverage', 'example', '--output', str(tmp_path / 'reports')])
    monkeypatch.delenv('GITHUB_STEP_SUMMARY', raising=False)
    return tmp_path / 'reports'


def test_failed_execution_cannot_reuse_an_old_successful_coverage_report(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    report = output / 'example/coverage-summary.json'
    report.parent.mkdir(parents=True)
    report.write_text(json.dumps({'total': {'lines': {'total': 1, 'covered': 1}, 'branches': {}}}))
    raw = output / 'example/raw/stale.json'
    raw.parent.mkdir()
    raw.write_text('{}')

    def unavailable(*args):
        raise RuntimeError('test runner unavailable')

    monkeypatch.setattr(coverage, 'execute', unavailable)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['status'] == 'error'
    assert 'line_percent' not in row
    assert 'function_percent' not in row
    assert not raw.exists()


def test_success_without_a_new_report_cannot_reuse_stale_function_counts(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    report = output / 'example/coverage-summary.json'
    report.parent.mkdir(parents=True)
    report.write_text(json.dumps({'total': {
        'lines': {'total': 10, 'covered': 10},
        'branches': {'total': 2, 'covered': 2},
        'functions': {'total': 7, 'covered': 7},
    }}))
    monkeypatch.setattr(coverage, 'execute', lambda *args: None)

    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['status'] == 'error'
    assert not report.exists()


def test_function_percentage_below_minimum_fails_even_when_lines_pass(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)

    def successful_execution(command, cwd, env, log):
        report = output / 'example/coverage-summary.json'
        report.write_text(json.dumps({'total': {
            'lines': {'total': 100, 'covered': 90},
            'branches': {'total': 10, 'covered': 9, 'pct': 90},
            'functions': {'total': 20, 'covered': 15, 'pct': 75},
        }}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['lines'] == {'total': 100, 'covered': 90}
    assert row['branches'] == {'total': 10, 'covered': 9}
    assert row['branch_percent'] == 90
    assert row['branch_observation'] == {'status': 'measured'}
    assert row['functions'] == {'total': 20, 'covered': 15}
    assert row['function_percent'] == 75
    assert row['function_observation'] == {'status': 'measured'}
    assert row['status'] == 'below-minimum'


def test_branch_percentage_below_minimum_fails_when_lines_and_functions_pass(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)

    def successful_execution(command, cwd, env, log):
        report = output / 'example/coverage-summary.json'
        report.write_text(json.dumps({'total': {
            'lines': {'total': 100, 'covered': 90},
            'branches': {'total': 20, 'covered': 17},
            'functions': {'total': 10, 'covered': 9},
        }}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['branch_percent'] == 85
    assert row['status'] == 'below-minimum'
    assert json.loads((output / 'summary.json').read_text())['branch_minimum'] == 90


def test_zero_branch_denominator_is_not_presented_as_one_hundred_percent(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)

    def successful_execution(command, cwd, env, log):
        report = output / 'example/coverage-summary.json'
        report.write_text(json.dumps({'total': {
            'lines': {'total': 10, 'covered': 10},
            'branches': {'total': 0, 'covered': 0, 'pct': 100},
            'functions': {'total': 0, 'covered': 0, 'pct': 100},
        }}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['branches'] == {'total': 0, 'covered': 0}
    assert row['branch_percent'] is None
    assert row['branch_observation']['status'] == 'unavailable'
    assert 'no denominator' in row['branch_observation']['reason']
    assert row['functions'] == {'total': 0, 'covered': 0}
    assert row['function_percent'] is None
    assert row['function_observation']['status'] == 'unavailable'
    markdown = (output / 'summary.md').read_text()
    assert '| example | 100.0% | N/D | N/D | below-minimum |' in markdown
    assert 'Branch coverage unavailable:' in markdown
    assert 'Function coverage unavailable:' in markdown


def test_php_zero_conditionals_reports_clover_branch_coverage_as_unavailable(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {'pim': ('.', 'php', ['src/Onix'])})
    monkeypatch.setattr(coverage.sys, 'argv', ['coverage', 'pim', '--output', str(output)])

    def successful_execution(command, cwd, env, log):
        report = output / 'pim/coverage.xml'
        report.write_text(
            '<coverage><project><metrics statements="13" coveredstatements="13" '
            'conditionals="0" coveredconditionals="0" methods="4" coveredmethods="3"/>'
            '</project></coverage>'
        )

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['lines'] == {'total': 13, 'covered': 13}
    assert row['branches'] == {'total': 0, 'covered': 0}
    assert row['branch_percent'] is None
    assert row['branch_observation']['status'] == 'unavailable'
    assert 'Clover/Xdebug reported conditionals=0' in row['branch_observation']['reason']
    assert row['functions'] == {'total': 4, 'covered': 3}
    assert row['function_percent'] == 75
    assert row['function_observation'] == {'status': 'measured'}


def test_pim_is_the_only_explicit_branch_denominator_exception(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {'pim': ('.', 'php', ['src/Onix'])})
    monkeypatch.setattr(coverage.sys, 'argv', ['coverage', 'pim', '--output', str(output)])

    def successful_execution(command, cwd, env, log):
        (output / 'pim/coverage.xml').write_text(
            '<coverage><project><metrics statements="10" coveredstatements="9" '
            'conditionals="0" coveredconditionals="0" methods="10" coveredmethods="9"/>'
            '</project></coverage>'
        )

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 0
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['status'] == 'passed'
    assert row['branches'] == {'total': 0, 'covered': 0}
    assert row['branch_percent'] is None
    assert row['branch_observation'] == {
        'status': 'unavailable', 'reason': coverage.PIM_BRANCH_REASON,
    }


def test_python_functions_use_profiled_callables_instead_of_reusing_lines(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {'python': ('.', 'python', ['pkg'])})
    monkeypatch.setattr(coverage.sys, 'argv', ['coverage', 'python', '--output', str(output)])

    def successful_execution(command, cwd, env, log):
        if 'json' in command:
            report = output / 'python/coverage.json'
            report.write_text(json.dumps({'totals': {
                'num_statements': 10, 'covered_lines': 9,
                'num_branches': 4, 'covered_branches': 3,
            }}))
        if 'combine' in command:
            report = output / 'python/function-coverage.json'
            report.write_text(json.dumps({'total': 6, 'covered': 4}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['line_percent'] == 90
    assert row['functions'] == {'total': 6, 'covered': 4}
    assert row['function_percent'] == 66.67
    assert row['function_observation'] == {'status': 'measured'}


def test_python_missing_function_artifact_fails_closed_and_removes_stale_report(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {'python': ('.', 'python', ['pkg'])})
    monkeypatch.setattr(coverage.sys, 'argv', ['coverage', 'python', '--output', str(output)])
    stale = output / 'python/function-coverage.json'
    stale.parent.mkdir(parents=True)
    stale.write_text(json.dumps({'total': 1, 'covered': 1}))

    def successful_execution_without_function_report(command, cwd, env, log):
        if 'json' in command:
            (output / 'python/coverage.json').write_text(json.dumps({'totals': {
                'num_statements': 10, 'covered_lines': 9,
                'num_branches': 4, 'covered_branches': 3,
            }}))

    monkeypatch.setattr(coverage, 'execute', successful_execution_without_function_report)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['status'] == 'error'
    assert not stale.exists()


def test_python_empty_function_denominator_is_reported_as_unavailable(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {'python': ('.', 'python', ['pkg'])})
    monkeypatch.setattr(coverage.sys, 'argv', ['coverage', 'python', '--output', str(output)])

    def successful_execution(command, cwd, env, log):
        if 'json' in command:
            (output / 'python/coverage.json').write_text(json.dumps({'totals': {
                'num_statements': 10, 'covered_lines': 9,
                'num_branches': 4, 'covered_branches': 3,
            }}))
        if 'combine' in command:
            (output / 'python/function-coverage.json').write_text(
                json.dumps({'total': 0, 'covered': 0}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['functions'] == {'total': 0, 'covered': 0}
    assert row['function_percent'] is None
    assert row['function_observation']['status'] == 'unavailable'
    assert 'no denominator' in row['function_observation']['reason']


def test_mercadopago_rejects_compiled_files_left_after_source_map_remapping():
    clean = {'total': {}, '/repo/src/provider.ts': {}}
    coverage.validate_source_map_report('mercadopago', clean)
    with pytest.raises(RuntimeError, match='retained dist'):
        coverage.validate_source_map_report('mercadopago', {
            **clean, '/repo/dist/provider.js': {},
        })
    # Other applications can legitimately own a directory named dist.
    coverage.validate_source_map_report('catalogo', {'total': {}, '/repo/dist/server.js': {}})


def test_storefront_measurement_checks_loader_branch_fidelity_before_c8(monkeypatch, tmp_path):
    output = prepare(monkeypatch, tmp_path)
    monkeypatch.setattr(coverage, 'APPS', {
        'literaria': ('apps/libreria/frontends/literaria', 'c8', ['src/**/*.{ts,tsx}']),
    })
    monkeypatch.setattr(coverage.sys, 'argv', [
        'coverage', 'literaria', '--output', str(output),
    ])
    monkeypatch.setattr(coverage.glob, 'glob', lambda pattern: [str(tmp_path / 'tests/unit/example.test.mjs')])
    commands = []

    def successful_execution(command, cwd, env, log):
        commands.append(command)
        if any('c8' in part for part in command):
            (output / 'literaria/coverage-summary.json').write_text(json.dumps({'total': {
                'lines': {'total': 10, 'covered': 10},
                'branches': {'total': 2, 'covered': 2},
                'functions': {'total': 1, 'covered': 1},
            }}))
            (output / 'literaria/coverage.json').write_text(json.dumps({'total': {}}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == 0
    assert commands[0] == [
        'node', str(tmp_path / 'test/unit-coverage/storefront_loader_guard.mjs'),
        str(tmp_path / 'apps/libreria/frontends/literaria/tests/support/load.mjs'),
        str(tmp_path / 'test/unit-coverage/fixtures/storefront-loader-branch.ts'),
    ]
    assert any('c8' in part for part in commands[1])
    assert '--test-concurrency=1' in commands[1]


@pytest.mark.parametrize('covered,total,expected', [(90, 100, 0), (18000, 20001, 1), (0, 0, 1)])
def test_threshold_uses_raw_counts_and_rejects_empty_denominators(monkeypatch, tmp_path, covered, total, expected):
    output = prepare(monkeypatch, tmp_path)

    def successful_execution(command, cwd, env, log):
        report = output / 'example/coverage-summary.json'
        report.write_text(json.dumps({'total': {
            'lines': {'total': total, 'covered': covered},
            'branches': {'total': 100, 'covered': 90},
            'functions': {'total': 100, 'covered': 90},
        }}))

    monkeypatch.setattr(coverage, 'execute', successful_execution)
    assert coverage.main() == expected
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    if total == 0:
        assert row['status'] == 'error'
    elif total == 20001:
        assert row['line_percent'] == 90.0
        assert row['status'] == 'below-minimum'


def coverage_summary(**changes):
    apps = sorted(__import__('quality.pr_gate', fromlist=['COVERAGE_APPS']).COVERAGE_APPS)
    summary = {
        'measured_at': datetime.fromtimestamp(100, timezone.utc).isoformat(),
        'commit': 'head',
        'worktree_dirty': False,
        'minimum': 90,
        'branch_minimum': 90,
        'function_minimum': 90,
        'results': [
            {'app': app, 'status': 'passed',
             'lines': {'covered': 90, 'total': 100},
             'branches': ({'covered': 0, 'total': 0} if app == 'pim'
                          else {'covered': 90, 'total': 100}),
             'branch_percent': None if app == 'pim' else 90,
             'branch_observation': (
                 {'status': 'unavailable', 'reason':
                  __import__('quality.pr_gate', fromlist=['PIM_BRANCH_REASON']).PIM_BRANCH_REASON}
                 if app == 'pim' else {'status': 'measured'}),
             'functions': {'covered': 90, 'total': 100}}
            for app in apps
        ],
    }
    summary.update(changes)
    return summary


def test_local_gate_accepts_only_fresh_complete_coverage_for_the_same_clean_head():
    from quality.pr_gate import valid_coverage
    summary = coverage_summary()
    assert valid_coverage(summary, 'head', now=101)
    assert not valid_coverage(summary, 'other', now=101)
    assert not valid_coverage({**summary, 'worktree_dirty': True}, 'head', now=101)
    assert not valid_coverage({**summary, 'minimum': 89}, 'head', now=101)
    assert not valid_coverage({**summary, 'branch_minimum': 89}, 'head', now=101)
    assert not valid_coverage({**summary, 'function_minimum': 89}, 'head', now=101)
    assert not valid_coverage({**summary, 'results': summary['results'][:-1]}, 'head', now=101)
    below = [*summary['results']]
    below[0] = {**below[0], 'lines': {'covered': 8999, 'total': 10000}}
    assert not valid_coverage({**summary, 'results': below}, 'head', now=101)
    below_functions = [*summary['results']]
    below_functions[0] = {**below_functions[0],
                          'functions': {'covered': 8999, 'total': 10000}}
    assert not valid_coverage({**summary, 'results': below_functions}, 'head', now=101)
    below_branches = [*summary['results']]
    below_branches[0] = {**below_branches[0],
                         'branches': {'covered': 8999, 'total': 10000}}
    assert not valid_coverage({**summary, 'results': below_branches}, 'head', now=101)
    unavailable = [*summary['results']]
    unavailable[0] = {**unavailable[0],
                      'branches': {'covered': 0, 'total': 0},
                      'branch_percent': None,
                      'branch_observation': {
                          'status': 'unavailable', 'reason': 'no denominator'}}
    assert not valid_coverage({**summary, 'results': unavailable}, 'head', now=101)
    pim = next(index for index, row in enumerate(summary['results']) if row['app'] == 'pim')
    forged_pim = [*summary['results']]
    forged_pim[pim] = {**forged_pim[pim], 'branch_percent': 100}
    assert not valid_coverage({**summary, 'results': forged_pim}, 'head', now=101)
    assert not valid_coverage(summary, 'head', now=100 + 86401)


def test_local_gate_hashes_the_validated_coverage_summary(monkeypatch, tmp_path):
    from quality import pr_gate
    summary = tmp_path / 'summary.json'
    summary.write_text('{"evidence":"exact"}')
    monkeypatch.setattr(pr_gate, 'COVERAGE_SUMMARY', summary)
    monkeypatch.setattr(pr_gate, 'clean', lambda root: None)
    monkeypatch.setattr(pr_gate, 'git', lambda *args: 'head')
    monkeypatch.setattr(pr_gate, 'valid_coverage', lambda data, head: data == {'evidence': 'exact'} and head == 'head')
    assert pr_gate.require_coverage() == hashlib.sha256(summary.read_bytes()).hexdigest()


def test_local_gate_rejects_missing_or_invalid_coverage_evidence(monkeypatch, tmp_path):
    from quality import pr_gate
    summary = tmp_path / 'summary.json'
    monkeypatch.setattr(pr_gate, 'COVERAGE_SUMMARY', summary)
    monkeypatch.setattr(pr_gate, 'clean', lambda root: None)
    with pytest.raises(RuntimeError, match='Falta cobertura vigente'):
        pr_gate.require_coverage()
    summary.write_text('{}')
    monkeypatch.setattr(pr_gate, 'git', lambda *args: 'head')
    with pytest.raises(RuntimeError, match='no acredita 90'):
        pr_gate.require_coverage()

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

    def unavailable(*args):
        raise RuntimeError('test runner unavailable')

    monkeypatch.setattr(coverage, 'execute', unavailable)
    assert coverage.main() == 1
    row = json.loads((output / 'summary.json').read_text())['results'][0]
    assert row['status'] == 'error'
    assert 'line_percent' not in row


@pytest.mark.parametrize('covered,total,expected', [(90, 100, 0), (18000, 20001, 1), (0, 0, 1)])
def test_threshold_uses_raw_counts_and_rejects_empty_denominators(monkeypatch, tmp_path, covered, total, expected):
    output = prepare(monkeypatch, tmp_path)

    def successful_execution(command, cwd, env, log):
        report = output / 'example/coverage-summary.json'
        report.write_text(json.dumps({'total': {'lines': {'total': total, 'covered': covered}, 'branches': {}}}))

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
        'results': [
            {'app': app, 'status': 'passed',
             'lines': {'covered': 90, 'total': 100}}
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
    assert not valid_coverage({**summary, 'results': summary['results'][:-1]}, 'head', now=101)
    below = [*summary['results']]
    below[0] = {**below[0], 'lines': {'covered': 8999, 'total': 10000}}
    assert not valid_coverage({**summary, 'results': below}, 'head', now=101)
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

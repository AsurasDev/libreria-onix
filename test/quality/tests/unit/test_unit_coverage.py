"""Coverage evidence must fail closed on missing tools and boundary percentages."""
import importlib.util
import json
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

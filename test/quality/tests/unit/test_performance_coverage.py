import hashlib
import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
SPEC = importlib.util.spec_from_file_location(
    'performance_coverage', ROOT / 'test/quality/performance_coverage.py')
coverage = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(coverage)


def requirement(identifier='one', surface='catalog', metric='payload',
                name='test_one', critical=False, budget_keys=None):
    return {
        'id': identifier, 'surface': surface, 'metric': metric, 'critical': critical,
        'nodeid': f'test/quality/tests/performance/test_flow.py::{name}',
        'budget_keys': budget_keys or ['limits.one'],
        'paths': ['core', 'catalog', 'full'],
    }


def requirements():
    return [
        requirement(),
        requirement('two', 'search', 'latency', 'test_two', True, ['limits.two']),
    ]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value))
    return path


def tree(tmp_path, monkeypatch, cases=None, selected='core'):
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.common, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'head\n')
    monkeypatch.setattr(coverage.common.subprocess, 'check_output', lambda *a, **k: 'head\n')
    monkeypatch.setattr(coverage, 'load_base_manifest', lambda base: None)
    manifest = write_json(tmp_path / 'manifest.json', {
        'version': 1, 'minimum': 90, 'requirements': requirements(),
    })
    budgets = write_json(tmp_path / 'budgets.json', {'limits': {'one': 1, 'two': 2}})
    if cases is None:
        cases = ''.join([
            '<testcase classname="tests.performance.test_flow" name="test_one"/>',
            '<testcase classname="tests.performance.test_flow" name="test_two"/>',
        ])
    junit = tmp_path / 'reports/performance.xml'
    junit.parent.mkdir(parents=True, exist_ok=True)
    junit.write_text(f'<testsuite>{cases}</testsuite>')
    evidence = write_json(tmp_path / 'reports/performance-evidence.json', {
        'version': 1, 'source_hash': 'source', 'head': 'head', 'path': selected,
        'artifact': 'reports/performance.xml',
        'artifact_sha256': hashlib.sha256(junit.read_bytes()).hexdigest(),
    })
    return manifest, budgets, evidence


def portable_nodeid(nodeid):
    return nodeid.replace('[chromium-', '[')


def test_versioned_manifest_matches_cases_and_every_numeric_budget():
    manifest = coverage.load_manifest(
        ROOT / 'test/quality/performance-requirements.json',
        ROOT / 'test/quality/budgets.json')
    assert manifest['minimum'] == 90
    assert len(manifest['requirements']) == 12
    assert len([row for row in manifest['requirements'] if row['critical']]) == 8
    assert len({row['nodeid'] for row in manifest['requirements']}) == 4
    collected = subprocess.run([
        sys.executable, '-m', 'pytest', '-c', 'test/quality/pytest.ini',
        'test/quality/tests/performance', '--collect-only', '-q',
        '--integration-path', 'core', '-m', 'performance',
    ], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    actual = {
        portable_nodeid(f'test/quality/{line}')
        for line in collected if line.startswith('tests/performance/')
    }
    declared = {portable_nodeid(row['nodeid']) for row in manifest['requirements']}
    assert declared == actual
    budgets = json.loads((ROOT / 'test/quality/budgets.json').read_text())
    assert {key for row in manifest['requirements'] for key in row['budget_keys']} == \
        coverage.numeric_budget_keys(budgets)


@pytest.mark.parametrize('mutate,message', [
    (lambda value: value.update(version=2), 'versión'),
    (lambda value: value.update(minimum=89), 'minimum'),
    (lambda value: value.update(minimum=90.0), 'minimum'),
    (lambda value: value.update(requirements=[]), 'declarar requisitos'),
    (lambda value: value['requirements'][0].update(extra=True), 'esquema inválido'),
    (lambda value: value['requirements'][0].update(id=''), 'identidad semántica'),
    (lambda value: value['requirements'][0].update(critical=None), 'critical'),
    (lambda value: value['requirements'][0].update(nodeid='tests/unit.py::test_x'), 'nodeid'),
    (lambda value: value['requirements'][0].update(budget_keys=[]), 'budget_keys'),
    (lambda value: value['requirements'][0].update(paths=['erp-medusa']), 'recorridos'),
    (lambda value: value['requirements'].append(dict(value['requirements'][0])), 'IDs.*duplicados'),
    (lambda value: value['requirements'].append({
        **value['requirements'][0], 'id': 'duplicate-cell'}), 'superficie/métrica.*duplicadas'),
])
def test_manifest_rejects_ambiguous_denominators(mutate, message):
    value = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    mutate(value)
    with pytest.raises(coverage.common.EvidenceError, match=message):
        coverage.validate_manifest(value)


def test_manifest_and_budgets_must_be_objects(tmp_path):
    with pytest.raises(coverage.common.EvidenceError, match='objeto JSON'):
        coverage.validate_manifest([])
    manifest = write_json(tmp_path / 'manifest.json', {
        'version': 1, 'minimum': 90, 'requirements': requirements(),
    })
    budgets = write_json(tmp_path / 'budgets.json', [])
    with pytest.raises(coverage.common.EvidenceError, match='objeto JSON'):
        coverage.load_manifest(manifest, budgets)


def test_budget_inventory_is_exact(tmp_path):
    manifest = write_json(tmp_path / 'manifest.json', {
        'version': 1, 'minimum': 90, 'requirements': requirements(),
    })
    budgets = write_json(tmp_path / 'budgets.json', {
        'limits': {'one': 1, 'two': 2, 'new': 3}, 'notes': 'ignored',
    })
    with pytest.raises(coverage.common.EvidenceError, match='faltan=.*limits.new'):
        coverage.load_manifest(manifest, budgets)
    value = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    value['requirements'][0]['budget_keys'].append('limits.ghost')
    manifest = write_json(manifest, value)
    with pytest.raises(coverage.common.EvidenceError, match='desconocidos=.*limits.ghost'):
        coverage.load_manifest(manifest, write_json(budgets, {'limits': {'one': 1, 'two': 2}}))


def test_base_manifest_bootstrap_and_validation(monkeypatch):
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'base\n')
    monkeypatch.setattr(coverage.subprocess, 'run', lambda *a, **k:
                        SimpleNamespace(returncode=1, stdout='', stderr='missing'))
    assert coverage.load_base_manifest('base') is None
    data = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    monkeypatch.setattr(coverage.subprocess, 'run', lambda *a, **k:
                        SimpleNamespace(returncode=0, stdout=json.dumps(data), stderr=''))
    assert coverage.load_base_manifest('base')['requirements'][0]['id'] == 'one'
    monkeypatch.setattr(
        coverage.subprocess, 'check_output',
        lambda *a, **k: (_ for _ in ()).throw(subprocess.CalledProcessError(1, 'git')))
    with pytest.raises(coverage.common.EvidenceError, match='resolver la base'):
        coverage.load_base_manifest('missing')


@pytest.mark.parametrize('mutate,message', [
    (lambda value: value.update(minimum=89), 'mínimo'),
    (lambda value: value['requirements'].pop(), 'eliminar'),
    (lambda value: value['requirements'][0].update(metric='other'), 'redefinir'),
    (lambda value: value['requirements'][0].update(budget_keys=[]), 'presupuestos'),
    (lambda value: value['requirements'][0].update(paths=['core']), 'recorridos'),
    (lambda value: value['requirements'][1].update(critical=False), 'criticidad'),
])
def test_base_inventory_cannot_shrink_redefine_or_weaken(mutate, message):
    previous = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    current = json.loads(json.dumps(previous))
    if message == 'mínimo':
        previous['minimum'] = 95
        current = json.loads(json.dumps(previous))
    mutate(current)
    with pytest.raises(coverage.common.EvidenceError, match=message):
        coverage.protect_denominator(current, previous)


def test_all_cases_cover_twelve_requirements_and_integer_threshold():
    rows = [
        {'id': str(index), 'critical': False}
        for index in range(12)
    ]
    results = {str(index): index != 11 for index in range(12)}
    summary = coverage.common.evaluate({'minimum': 90, 'requirements': rows}, results)
    assert summary['covered'] == 11 and summary['passed'] is True
    results['10'] = False
    assert coverage.common.evaluate(
        {'minimum': 90, 'requirements': rows}, results)['passed'] is False


def test_valid_evidence_covers_requirements_and_reports_unique_cases(tmp_path, monkeypatch):
    manifest, budgets, evidence = tree(tmp_path, monkeypatch)
    summary = coverage.check(manifest, budgets, evidence, 'core', 'source')
    assert summary['passed'] is True
    assert (summary['covered'], summary['total']) == (2, 2)
    assert (summary['case_covered'], summary['case_total']) == (2, 2)
    assert summary['budgets_sha256'] == hashlib.sha256(budgets.read_bytes()).hexdigest()


@pytest.mark.parametrize('bad', ['failure', 'error', 'skipped'])
def test_bad_case_leaves_critical_requirement_uncovered(tmp_path, monkeypatch, bad):
    cases = ('<testcase classname="tests.performance.test_flow" name="test_one"/>'
             f'<testcase classname="tests.performance.test_flow" name="test_two"><{bad}/></testcase>')
    manifest, budgets, evidence = tree(tmp_path, monkeypatch, cases)
    summary = coverage.check(manifest, budgets, evidence, 'core', 'source')
    assert summary['passed'] is False and summary['covered'] == 1
    assert summary['critical_missing'] == ['two']


def test_missing_case_is_uncovered(tmp_path, monkeypatch):
    manifest, budgets, evidence = tree(
        tmp_path, monkeypatch,
        '<testcase classname="tests.performance.test_flow" name="test_one"/>')
    summary = coverage.check(manifest, budgets, evidence, 'core', 'source')
    assert summary['passed'] is False and summary['case_covered'] == 1


def test_unknown_and_duplicate_cases_fail_closed(tmp_path, monkeypatch):
    unknown = '<testcase classname="tests.performance.test_new" name="test_new"/>'
    manifest, budgets, evidence = tree(tmp_path, monkeypatch, unknown)
    with pytest.raises(coverage.common.EvidenceError, match='no inventariado'):
        coverage.check(manifest, budgets, evidence, 'core', 'source')
    duplicate = '<testcase classname="tests.performance.test_flow" name="test_one"/>' * 2
    manifest, budgets, evidence = tree(tmp_path, monkeypatch, duplicate)
    with pytest.raises(coverage.common.EvidenceError, match='duplicado'):
        coverage.check(manifest, budgets, evidence, 'core', 'source')


def test_unrelated_junit_cases_are_ignored(tmp_path, monkeypatch):
    unrelated = '<testcase classname="tests.integration.test_flow" name="test_other"/>'
    manifest, budgets, evidence = tree(tmp_path, monkeypatch)
    junit = tmp_path / 'reports/performance.xml'
    junit.write_text(junit.read_text().replace('<testsuite>', '<testsuite>' + unrelated))
    data = json.loads(evidence.read_text())
    data['artifact_sha256'] = hashlib.sha256(junit.read_bytes()).hexdigest()
    write_json(evidence, data)
    assert coverage.check(manifest, budgets, evidence, 'core', 'source')['passed'] is True


def test_invalid_junit_path_and_stale_provenance_fail_closed(tmp_path, monkeypatch):
    manifest, budgets, evidence = tree(tmp_path, monkeypatch)
    junit = tmp_path / 'reports/performance.xml'; junit.write_text('<bad')
    data = json.loads(evidence.read_text())
    data['artifact_sha256'] = hashlib.sha256(junit.read_bytes()).hexdigest()
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='no se puede leer'):
        coverage.check(manifest, budgets, evidence, 'core', 'source')
    manifest, budgets, evidence = tree(tmp_path, monkeypatch)
    data = json.loads(evidence.read_text()); data['source_hash'] = 'old'
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='estas fuentes'):
        coverage.check(manifest, budgets, evidence, 'core', 'source')
    manifest, budgets, evidence = tree(tmp_path, monkeypatch, selected='catalog')
    with pytest.raises(coverage.common.EvidenceError, match='otro recorrido'):
        coverage.check(manifest, budgets, evidence, 'core', 'source')
    with pytest.raises(coverage.common.EvidenceError, match='desconocido'):
        coverage.check(manifest, budgets, evidence, 'erp-medusa', 'source')


def test_cli_writes_success_and_removes_stale_failure(tmp_path, monkeypatch):
    manifest, budgets, evidence = tree(tmp_path, monkeypatch)
    report = tmp_path / 'summary.json'
    assert coverage.main([
        '--manifest', str(manifest), '--budgets', str(budgets),
        '--evidence', str(evidence), '--source-hash', 'source',
        '--path', 'core', '--report', str(report),
    ]) == 0
    assert json.loads(report.read_text())['total'] == 2
    evidence.unlink()
    assert coverage.main([
        '--manifest', str(manifest), '--budgets', str(budgets),
        '--evidence', str(evidence), '--source-hash', 'source',
        '--path', 'core', '--report', str(report),
    ]) == 1
    assert not report.exists()

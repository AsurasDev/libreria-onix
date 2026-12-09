import hashlib
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
SPEC = importlib.util.spec_from_file_location(
    'integration_coverage', ROOT / 'test/quality/integration_coverage.py')
coverage = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(coverage)


def scenarios():
    return [
        {'id': 'core', 'nodeid': 'test/quality/tests/integration/test_flow.py::test_core',
         'dimension': 'success', 'critical': False, 'paths': ['core', 'full']},
        {'id': 'full', 'nodeid': 'test/quality/tests/integration/test_flow.py::test_full',
         'dimension': 'rollback', 'critical': True, 'paths': ['full']},
    ]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value))
    return path


def portable_nodeid(nodeid):
    """Ignore the browser fixture segment absent from host-only collection."""
    nodeid = nodeid.replace('[chromium-', '[')
    return nodeid[:-10] if nodeid.endswith('[chromium]') else nodeid


def tree(tmp_path, monkeypatch, cases=None, selected='core'):
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.common, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'head\n')
    monkeypatch.setattr(coverage.common.subprocess, 'check_output', lambda *a, **k: 'head\n')
    write_json(tmp_path / 'test/quality/paths.json', {'core': {}, 'full': {}, 'catalog': {}})
    manifest = write_json(tmp_path / 'manifest.json', {
        'version': 1, 'minimum': 90, 'scenarios': scenarios(),
    })
    if cases is None:
        cases = '<testcase classname="tests.integration.test_flow" name="test_core"/>'
        if selected == 'full':
            cases += '<testcase classname="tests.integration.test_flow" name="test_full"/>'
    junit = tmp_path / 'reports/integration.xml'
    junit.parent.mkdir(parents=True, exist_ok=True)
    junit.write_text(f'<testsuite>{cases}</testsuite>')
    evidence = write_json(tmp_path / 'reports/integration-evidence.json', {
        'version': 1, 'source_hash': 'source', 'head': 'head',
        'path': selected,
        'artifact': 'reports/integration.xml',
        'artifact_sha256': hashlib.sha256(junit.read_bytes()).hexdigest(),
    })
    return manifest, evidence


def test_versioned_manifest_covers_every_current_integration_case():
    manifest = coverage.load_manifest(ROOT / 'test/quality/integration-scenarios.json')
    assert manifest['minimum'] == 90
    assert len(manifest['scenarios']) == 38
    assert {row['dimension'] for row in manifest['scenarios']} == coverage.ALLOWED_DIMENSIONS
    assert all((ROOT / row['nodeid'].split('::', 1)[0]).is_file()
               for row in manifest['scenarios'])
    assert len([row for row in manifest['scenarios'] if row['critical']]) >= 20
    collected = subprocess.run([
        sys.executable, '-m', 'pytest', '-c', 'test/quality/pytest.ini',
        'test/quality/tests/integration', '--collect-only', '-q',
        '--integration-path', 'full', '-m', 'integration',
    ], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    actual = {
        portable_nodeid(f'test/quality/{line}')
        for line in collected if line.startswith('tests/integration/')
    }
    declared = {portable_nodeid(row['nodeid']) for row in manifest['scenarios']}
    assert declared == actual


@pytest.mark.parametrize('path', [
    'core', 'directus-medusa', 'medusa-storefront', 'directus-akeneo',
    'catalog', 'erp-medusa', 'full',
])
def test_each_path_inventory_matches_pytest_selection(path):
    manifest = coverage.load_manifest(ROOT / 'test/quality/integration-scenarios.json')
    markers = json.loads((ROOT / 'test/quality/paths.json').read_text())[path]['markers']
    collected = subprocess.run([
        sys.executable, '-m', 'pytest', '-c', 'test/quality/pytest.ini',
        'test/quality/tests/integration', '--collect-only', '-q',
        '--integration-path', path, '-m', markers,
    ], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    actual = {
        portable_nodeid(f'test/quality/{line}')
        for line in collected if line.startswith('tests/integration/')
    }
    declared = {
        portable_nodeid(row['nodeid'])
        for row in manifest['scenarios'] if path in row['paths']
    }
    assert declared == actual


@pytest.mark.parametrize('mutate,message', [
    (lambda value: value.update(version=2), 'versión'),
    (lambda value: value.update(minimum=89), 'minimum'),
    (lambda value: value.update(minimum=90.0), 'minimum'),
    (lambda value: value.update(scenarios=[]), 'declarar escenarios'),
    (lambda value: value['scenarios'][0].update(extra=True), 'esquema inválido'),
    (lambda value: value['scenarios'][0].update(id=''), 'sin id'),
    (lambda value: value['scenarios'][0].update(nodeid='bad'), 'nodeid inválido'),
    (lambda value: value['scenarios'][0].update(dimension='other'), 'dimensión desconocida'),
    (lambda value: value['scenarios'][0].update(critical=None), 'critical debe ser booleano'),
    (lambda value: value['scenarios'][0].update(paths=[]), 'recorridos inválidos'),
    (lambda value: value['scenarios'][0].update(paths=['unknown']), 'recorridos inválidos'),
    (lambda value: value['scenarios'].append(dict(value['scenarios'][0])), 'IDs.*duplicados'),
    (lambda value: value['scenarios'].append({
        **value['scenarios'][0], 'id': 'duplicate-node'}), 'Nodeids.*duplicados'),
])
def test_manifest_rejects_ambiguous_denominators(tmp_path, monkeypatch, mutate, message):
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    write_json(tmp_path / 'test/quality/paths.json', {'core': {}, 'full': {}})
    value = {'version': 1, 'minimum': 90, 'scenarios': scenarios()}
    mutate(value)
    with pytest.raises(coverage.common.EvidenceError, match=message):
        coverage.load_manifest(write_json(tmp_path / 'manifest.json', value))


def test_core_and_full_use_only_their_applicable_denominator(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    core = coverage.check(manifest, evidence, 'core', 'source')
    assert core['passed'] is True and (core['covered'], core['total']) == (1, 1)
    manifest, evidence = tree(tmp_path, monkeypatch, selected='full')
    full = coverage.check(manifest, evidence, 'full', 'source')
    assert full['passed'] is True and (full['covered'], full['total']) == (2, 2)


@pytest.mark.parametrize('case', [
    '<testcase classname="tests.integration.test_flow" name="test_core"><failure/></testcase>',
    '<testcase classname="tests.integration.test_flow" name="test_core"><error/></testcase>',
    '<testcase classname="tests.integration.test_flow" name="test_core"><skipped/></testcase>',
    '',
])
def test_failed_skipped_or_missing_scenario_is_uncovered(tmp_path, monkeypatch, case):
    manifest, evidence = tree(tmp_path, monkeypatch, case)
    summary = coverage.check(manifest, evidence, 'core', 'source')
    assert summary['passed'] is False and summary['covered'] == 0


def test_unknown_or_duplicate_executed_scenario_fails_closed(tmp_path, monkeypatch):
    unknown = '<testcase classname="tests.integration.test_new" name="test_new"/>'
    manifest, evidence = tree(tmp_path, monkeypatch, unknown)
    with pytest.raises(coverage.common.EvidenceError, match='no inventariado'):
        coverage.check(manifest, evidence, 'core', 'source')
    duplicate = '<testcase classname="tests.integration.test_flow" name="test_core"/>' * 2
    manifest, evidence = tree(tmp_path, monkeypatch, duplicate)
    with pytest.raises(coverage.common.EvidenceError, match='duplicado'):
        coverage.check(manifest, evidence, 'core', 'source')


def test_unrelated_junit_cases_are_ignored(tmp_path, monkeypatch):
    cases = ('<testcase classname="tests.e2e.test_flow" name="test_core"/>'
             '<testcase classname="tests.integration.test_flow" name="test_core"/>')
    manifest, evidence = tree(tmp_path, monkeypatch, cases)
    assert coverage.check(manifest, evidence, 'core', 'source')['passed'] is True


def test_unknown_or_empty_path_fails_closed(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    with pytest.raises(coverage.common.EvidenceError, match='desconocido'):
        coverage.check(manifest, evidence, 'unknown', 'source')
    with pytest.raises(coverage.common.EvidenceError, match='no tiene escenarios'):
        coverage.check(manifest, evidence, 'catalog', 'source')


def test_nodeid_must_stay_inside_quality_tree():
    with pytest.raises(coverage.common.EvidenceError, match='fuera de test/quality'):
        coverage.key_for_nodeid('outside/test.py::test_case')


def test_invalid_junit_and_provenance_fail_closed(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    junit = tmp_path / 'reports/integration.xml'
    junit.write_text('<bad')
    data = json.loads(evidence.read_text())
    data['artifact_sha256'] = hashlib.sha256(junit.read_bytes()).hexdigest()
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='no se puede leer'):
        coverage.check(manifest, evidence, 'core', 'source')
    manifest, evidence = tree(tmp_path, monkeypatch)
    data = json.loads(evidence.read_text())
    data['source_hash'] = 'old'
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='estas fuentes'):
        coverage.check(manifest, evidence, 'core', 'source')


def test_evidence_from_another_path_fails_closed(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    data = json.loads(evidence.read_text())
    data['path'] = 'full'
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='otro recorrido'):
        coverage.check(manifest, evidence, 'core', 'source')


def test_cli_writes_success_and_removes_stale_failure(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    report = tmp_path / 'summary.json'
    assert coverage.main([
        '--manifest', str(manifest), '--evidence', str(evidence), '--path', 'core',
        '--source-hash', 'source', '--report', str(report),
    ]) == 0
    assert json.loads(report.read_text())['path'] == 'core'
    evidence.unlink()
    assert coverage.main([
        '--manifest', str(manifest), '--evidence', str(evidence), '--path', 'core',
        '--source-hash', 'source', '--report', str(report),
    ]) == 1
    assert not report.exists()

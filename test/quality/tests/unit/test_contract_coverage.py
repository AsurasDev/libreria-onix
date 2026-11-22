import hashlib
import importlib.util
import json
from pathlib import Path

import pytest

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
SPEC = importlib.util.spec_from_file_location(
    'contract_coverage', ROOT / 'test/quality/contract_coverage.py')
coverage = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(coverage)


def manifest(requirements=None, minimum=90):
    requirements = requirements or [
        {'id': 'py', 'kind': 'pytest',
         'nodeid': 'test/quality/tests/contracts/test_a.py::test_a', 'critical': False},
        {'id': 'pact', 'kind': 'pact', 'consumer': 'web', 'provider': 'api', 'critical': True},
    ]
    return {'version': 1, 'minimum': minimum, 'requirements': requirements}


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value))
    return path


def test_source_hash_uses_the_repository_gate(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(
        coverage.subprocess, 'check_output',
        lambda command, **kwargs: calls.append((command, kwargs)) or 'source\n')
    assert coverage.source_hash() == 'source'
    assert calls[0][0][-2:] == [str(tmp_path / 'test/quality/pr_gate.py'), 'source-hash']
    assert calls[0][1]['cwd'] == tmp_path


def test_json_evidence_must_be_an_object(tmp_path):
    path = tmp_path / 'evidence.json'
    path.write_text('[]')
    with pytest.raises(coverage.EvidenceError, match='objeto JSON'):
        coverage.load_json(path, 'Evidencia')


def evidence_tree(
        tmp_path, monkeypatch,
        junit_case='<testcase classname="tests.contracts.test_a" name="test_a"/>'):
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'head\n')
    junit = tmp_path / 'reports/contracts.xml'
    junit.parent.mkdir(parents=True, exist_ok=True)
    junit.write_text(f'<testsuite>{junit_case}</testsuite>')
    pact = tmp_path / 'pacts/web-api.json'
    pact.parent.mkdir(parents=True, exist_ok=True)
    pact.write_text('{}')
    junit_evidence = write_json(tmp_path / 'reports/contracts-evidence.json', {
        'version': 1, 'source_hash': 'source', 'head': 'head',
        'artifact': 'reports/contracts.xml',
        'artifact_sha256': hashlib.sha256(junit.read_bytes()).hexdigest(),
    })
    pact_evidence = write_json(tmp_path / 'pacts/evidence.json', {
        'version': 1, 'source_hash': 'source', 'head': 'head',
        'relationships': [{
            'consumer': 'web', 'provider': 'api', 'artifact': 'pacts/web-api.json',
            'artifact_sha256': hashlib.sha256(pact.read_bytes()).hexdigest(),
            'consumer_generated': True, 'provider_verified': True,
        }],
    })
    manifest_path = write_json(tmp_path / 'manifest.json', manifest())
    return manifest_path, junit_evidence, pact_evidence, junit, pact


def test_versioned_manifest_has_exact_declared_inventory():
    data = coverage.load_manifest(ROOT / 'test/quality/contract-requirements.json')
    pytest_rows = [row for row in data['requirements'] if row['kind'] == 'pytest']
    pact_rows = [row for row in data['requirements'] if row['kind'] == 'pact']
    assert data['minimum'] == 90
    assert len(pytest_rows) == 10 and len(pact_rows) == 4
    assert {(row['consumer'], row['provider']) for row in pact_rows} == {
        ('literaria', 'medusa-store'), ('filosofica', 'medusa-store'),
        ('segundazo', 'medusa-store'), ('n8n-onix', 'onix-sync'),
    }
    assert all((ROOT / row['nodeid'].split('::', 1)[0]).is_file() for row in pytest_rows)


@pytest.mark.parametrize('mutate, message', [
    (lambda value: value.update(version=2), 'versión'),
    (lambda value: value.update(minimum=89), 'menor que 90'),
    (lambda value: value.update(minimum=90.0), 'entero'),
    (lambda value: value.update(requirements=[]), 'declarar requisitos'),
    (lambda value: value['requirements'].append(dict(value['requirements'][0])), 'duplicados'),
    (lambda value: value['requirements'][0].update(kind='unknown'), 'kind desconocido'),
    (lambda value: value['requirements'][0].update(id=''), 'id no vacío'),
    (lambda value: value['requirements'][0].update(critical=None), 'critical debe ser booleano'),
    (lambda value: value['requirements'][0].update(nodeid='missing-separator'), 'pytest inválido'),
    (lambda value: value['requirements'][1].update(extra=True), 'Pact inválido'),
    (lambda value: value['requirements'][1].update(provider=''), 'relación Pact inválida'),
    (lambda value: value['requirements'].append({
        **value['requirements'][0], 'id': 'py-duplicate'}), 'Nodeids pytest duplicados'),
    (lambda value: value['requirements'].append({
        **value['requirements'][1], 'id': 'pact-duplicate'}), 'Relaciones Pact duplicadas'),
])
def test_manifest_rejects_ambiguous_denominators(tmp_path, mutate, message):
    value = manifest()
    mutate(value)
    path = write_json(tmp_path / 'manifest.json', value)
    with pytest.raises(coverage.EvidenceError, match=message):
        coverage.load_manifest(path)


def test_valid_evidence_covers_requirements(tmp_path, monkeypatch):
    paths = evidence_tree(tmp_path, monkeypatch)
    summary = coverage.check(*paths[:3], 'source')
    assert summary['passed'] is True
    assert (summary['covered'], summary['total'], summary['percentage']) == (2, 2, 100)


@pytest.mark.parametrize('junit_case', [
    '<testcase classname="tests.contracts.test_a" name="test_a"><failure/></testcase>',
    '<testcase classname="tests.contracts.test_a" name="test_a"><error/></testcase>',
    '<testcase classname="tests.contracts.test_a" name="test_a"><skipped/></testcase>',
    '<testcase classname="tests.contracts.test_a" name="other"/>',
])
def test_failed_skipped_or_missing_junit_is_not_covered(tmp_path, monkeypatch, junit_case):
    paths = evidence_tree(tmp_path, monkeypatch, junit_case)
    if 'name="other"' in junit_case:
        with pytest.raises(coverage.EvidenceError, match='no inventariado'):
            coverage.check(*paths[:3], 'source')
    else:
        summary = coverage.check(*paths[:3], 'source')
        assert summary['passed'] is False and summary['covered'] == 1


def test_junit_duplicate_case_fails_closed(tmp_path, monkeypatch):
    case = '<testcase classname="tests.contracts.test_a" name="test_a"/>'
    paths = evidence_tree(tmp_path, monkeypatch, case + case)
    with pytest.raises(coverage.EvidenceError, match='duplicado'):
        coverage.check(*paths[:3], 'source')


def test_unrelated_junit_cases_are_ignored_but_new_contracts_fail_closed(tmp_path, monkeypatch):
    unrelated = '<testcase classname="tests.integration.test_flow" name="test_a"/>'
    declared = '<testcase classname="tests.contracts.test_a" name="test_a"/>'
    paths = evidence_tree(tmp_path, monkeypatch, unrelated + declared)
    assert coverage.check(*paths[:3], 'source')['passed'] is True
    extra = '<testcase classname="tests.contracts.test_new" name="test_new"/>'
    paths = evidence_tree(tmp_path, monkeypatch, declared + extra)
    with pytest.raises(coverage.EvidenceError, match='no inventariado'):
        coverage.check(*paths[:3], 'source')


@pytest.mark.parametrize('field,value', [
    ('consumer_generated', False), ('provider_verified', False),
    ('artifact_sha256', 'stale'),
])
def test_pact_requires_generation_verification_and_same_bytes(tmp_path, monkeypatch, field, value):
    paths = evidence_tree(tmp_path, monkeypatch)
    data = json.loads(paths[2].read_text())
    data['relationships'][0][field] = value
    write_json(paths[2], data)
    summary = coverage.check(*paths[:3], 'source')
    assert summary['passed'] is False
    assert summary['critical_missing'] == ['pact']


@pytest.mark.parametrize('evidence_index,field,value,message', [
    (1, 'source_hash', 'old', 'estas fuentes'),
    (1, 'head', 'old', 'este HEAD'),
    (1, 'artifact_sha256', 'old', 'artefacto'),
    (2, 'source_hash', 'old', 'estas fuentes'),
    (2, 'head', 'old', 'este HEAD'),
])
def test_stale_or_tampered_provenance_fails_closed(
        tmp_path, monkeypatch, evidence_index, field, value, message):
    paths = evidence_tree(tmp_path, monkeypatch)
    data = json.loads(paths[evidence_index].read_text())
    data[field] = value
    write_json(paths[evidence_index], data)
    with pytest.raises(coverage.EvidenceError, match=message):
        coverage.check(*paths[:3], 'source')


def test_integer_threshold_boundary_and_critical_rule():
    rows = [
        {'id': str(index), 'kind': 'pytest', 'nodeid': f'x::test_{index}',
         'critical': index == 9}
        for index in range(10)
    ]
    exact = coverage.evaluate(manifest(rows), {str(index): index < 9 for index in range(10)})
    assert exact['threshold_passed'] is True
    assert exact['critical_passed'] is False and exact['passed'] is False
    rows[-1]['critical'] = False
    assert coverage.evaluate(manifest(rows), {str(index): index < 9 for index in range(10)})['passed'] is True
    assert coverage.evaluate(manifest(rows), {str(index): index < 8 for index in range(10)})['passed'] is False


def test_unknown_or_duplicate_pact_evidence_fails_closed(tmp_path, monkeypatch):
    paths = evidence_tree(tmp_path, monkeypatch)
    data = json.loads(paths[2].read_text())
    data['relationships'].append(dict(data['relationships'][0]))
    write_json(paths[2], data)
    with pytest.raises(coverage.EvidenceError, match='duplicada'):
        coverage.check(*paths[:3], 'source')
    data['relationships'][1].update(consumer='unknown')
    write_json(paths[2], data)
    with pytest.raises(coverage.EvidenceError, match='desconocida'):
        coverage.check(*paths[:3], 'source')


def test_missing_or_malformed_evidence_fails_closed(tmp_path, monkeypatch):
    paths = evidence_tree(tmp_path, monkeypatch)
    paths[1].unlink()
    with pytest.raises(coverage.EvidenceError, match='ausente o inválida'):
        coverage.check(*paths[:3], 'source')
    paths = evidence_tree(tmp_path, monkeypatch)
    paths[2].write_text('{bad')
    with pytest.raises(coverage.EvidenceError, match='ausente o inválida'):
        coverage.check(*paths[:3], 'source')


def test_cli_writes_summary_and_returns_failure(tmp_path, monkeypatch):
    paths = evidence_tree(tmp_path, monkeypatch, '')
    report = tmp_path / 'summary.json'
    result = coverage.main([
        '--manifest', str(paths[0]), '--junit-evidence', str(paths[1]),
        '--pact-evidence', str(paths[2]), '--source-hash', 'source',
        '--report', str(report),
    ])
    assert result == 1 and json.loads(report.read_text())['passed'] is False


def test_cli_removes_stale_summary_when_evidence_is_invalid(tmp_path, monkeypatch):
    paths = evidence_tree(tmp_path, monkeypatch)
    paths[1].unlink()
    report = tmp_path / 'summary.json'
    report.write_text('{"passed": true}')
    result = coverage.main([
        '--manifest', str(paths[0]), '--junit-evidence', str(paths[1]),
        '--pact-evidence', str(paths[2]), '--source-hash', 'source',
        '--report', str(report),
    ])
    assert result == 1 and not report.exists()

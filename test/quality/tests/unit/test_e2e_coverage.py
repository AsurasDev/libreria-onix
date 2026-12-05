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
    'e2e_coverage', ROOT / 'test/quality/e2e_coverage.py')
coverage = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(coverage)


def variant(name='test_one[chromium]', viewport='1280x900'):
    return {
        'classname': 'tests.e2e.test_flow', 'name': name,
        'browser': 'chromium', 'viewport': viewport, 'motion': 'reduce',
    }


def journeys():
    return [
        {'id': 'one', 'journey': 'catalog', 'state': 'one', 'critical': False,
         'variants': [variant(), variant('test_one[chromium-mobile]', '390x844')]},
        {'id': 'two', 'journey': 'purchase', 'state': 'two', 'critical': True,
         'variants': [variant('test_two[chromium]')]},
    ]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value))
    return path


def tree(tmp_path, monkeypatch, cases=None):
    monkeypatch.setattr(coverage, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.common, 'ROOT', tmp_path)
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'head\n')
    monkeypatch.setattr(coverage.common.subprocess, 'check_output', lambda *a, **k: 'head\n')
    monkeypatch.setattr(coverage, 'load_base_manifest', lambda base: None)
    manifest = write_json(tmp_path / 'manifest.json', {
        'version': 1, 'minimum': 90, 'journeys': journeys(),
    })
    if cases is None:
        cases = ''.join([
            '<testcase classname="tests.e2e.test_flow" name="test_one[chromium]"/>',
            '<testcase classname="tests.e2e.test_flow" name="test_one[chromium-mobile]"/>',
            '<testcase classname="tests.e2e.test_flow" name="test_two[chromium]"/>',
        ])
    junit = tmp_path / 'reports/e2e.xml'
    junit.parent.mkdir(parents=True, exist_ok=True)
    junit.write_text(f'<testsuite>{cases}</testsuite>')
    evidence = write_json(tmp_path / 'reports/e2e-evidence.json', {
        'version': 1, 'source_hash': 'source', 'head': 'head',
        'artifact': 'reports/e2e.xml',
        'artifact_sha256': hashlib.sha256(junit.read_bytes()).hexdigest(),
    })
    return manifest, evidence


def portable_name(name):
    return name.replace('[chromium-', '[').replace('-chromium]', ']').replace('[chromium]', '')


def test_versioned_manifest_matches_every_current_e2e_variant():
    manifest = coverage.load_manifest(ROOT / 'test/quality/e2e-journeys.json')
    assert manifest['minimum'] == 90
    assert len(manifest['journeys']) == 23
    assert sum(len(row['variants']) for row in manifest['journeys']) == 30
    assert len([row for row in manifest['journeys'] if row['critical']]) == 7
    collected = subprocess.run([
        sys.executable, '-m', 'pytest', '-c', 'test/quality/pytest.ini',
        'test/quality/tests/e2e', '--collect-only', '-q', '--integration-path', 'core',
    ], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    actual = {
        'test/quality/' + line.rsplit('::', 1)[0] + '::' + portable_name(line.rsplit('::', 1)[1])
        for line in collected if line.startswith('tests/e2e/')
    }
    declared = {
        'test/quality/' + variant['classname'].replace('.', '/') + '.py::'
        + portable_name(variant['name'])
        for row in manifest['journeys'] for variant in row['variants']
    }
    assert declared == actual


@pytest.mark.parametrize('mutate,message', [
    (lambda value: value.update(version=2), 'versión'),
    (lambda value: value.update(minimum=89), 'minimum'),
    (lambda value: value.update(minimum=90.0), 'minimum'),
    (lambda value: value.update(journeys=[]), 'declarar journeys'),
    (lambda value: value['journeys'][0].update(extra=True), 'esquema inválido'),
    (lambda value: value['journeys'][0].update(id=''), 'identidad semántica'),
    (lambda value: value['journeys'][0].update(critical=None), 'critical debe ser booleano'),
    (lambda value: value['journeys'][0].update(variants=[]), 'variantes vacías'),
    (lambda value: value['journeys'][0]['variants'][0].update(extra=True), 'variante con esquema inválido'),
    (lambda value: value['journeys'][0]['variants'][0].update(classname='tests.unit.test_x'), 'evidencia JUnit inválida'),
    (lambda value: value['journeys'][0]['variants'][0].update(browser='firefox'), 'navegador no admitido'),
    (lambda value: value['journeys'][0]['variants'][0].update(viewport='desktop'), 'viewport inválido'),
    (lambda value: value['journeys'][0]['variants'][0].update(motion='other'), 'movimiento inválida'),
    (lambda value: value['journeys'].append(dict(value['journeys'][0])), 'IDs.*duplicados'),
    (lambda value: value['journeys'].append({
        **value['journeys'][0], 'id': 'duplicate'}), 'Celdas.*duplicadas'),
])
def test_manifest_rejects_ambiguous_denominators(tmp_path, mutate, message):
    value = {'version': 1, 'minimum': 90, 'journeys': journeys()}
    mutate(value)
    with pytest.raises(coverage.common.EvidenceError, match=message):
        coverage.load_manifest(write_json(tmp_path / 'manifest.json', value))


def test_manifest_must_be_an_object():
    with pytest.raises(coverage.common.EvidenceError, match='objeto JSON'):
        coverage.validate_manifest([])


def test_base_manifest_bootstrap_and_validation(monkeypatch):
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'base-sha\n')
    monkeypatch.setattr(
        coverage.subprocess, 'run',
        lambda *a, **k: SimpleNamespace(returncode=1, stdout='', stderr='missing'))
    assert coverage.load_base_manifest('base') is None
    data = {'version': 1, 'minimum': 90, 'journeys': journeys()}
    monkeypatch.setattr(
        coverage.subprocess, 'run',
        lambda *a, **k: SimpleNamespace(returncode=0, stdout=json.dumps(data), stderr=''))
    assert coverage.load_base_manifest('base')['journeys'][0]['id'] == 'one'
    monkeypatch.setattr(
        coverage.subprocess, 'check_output',
        lambda *a, **k: (_ for _ in ()).throw(subprocess.CalledProcessError(1, 'git')))
    with pytest.raises(coverage.common.EvidenceError, match='resolver la base'):
        coverage.load_base_manifest('missing')


def test_same_junit_variant_cannot_credit_two_journeys(tmp_path):
    value = {'version': 1, 'minimum': 90, 'journeys': journeys()}
    copied = dict(value['journeys'][0])
    copied.update(id='duplicate-evidence', state='different')
    value['journeys'].append(copied)
    with pytest.raises(coverage.common.EvidenceError, match='no puede acreditar'):
        coverage.load_manifest(write_json(tmp_path / 'manifest.json', value))


def test_base_inventory_cannot_shrink_or_weaken():
    previous = {'version': 1, 'minimum': 90, 'journeys': journeys()}
    current = json.loads(json.dumps(previous))
    coverage.protect_denominator(current, previous)

    current = json.loads(json.dumps(previous))
    current['journeys'].pop()
    with pytest.raises(coverage.common.EvidenceError, match='eliminar'):
        coverage.protect_denominator(current, previous)

    current = json.loads(json.dumps(previous))
    current['journeys'][0]['state'] = 'rewritten'
    with pytest.raises(coverage.common.EvidenceError, match='redefinir'):
        coverage.protect_denominator(current, previous)

    current = json.loads(json.dumps(previous))
    current['journeys'][1]['critical'] = False
    with pytest.raises(coverage.common.EvidenceError, match='criticidad'):
        coverage.protect_denominator(current, previous)

    current = json.loads(json.dumps(previous))
    current['journeys'][0]['variants'].pop()
    with pytest.raises(coverage.common.EvidenceError, match='reducir variantes'):
        coverage.protect_denominator(current, previous)


def test_all_variants_cover_their_journeys(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    summary = coverage.check(manifest, evidence, 'source')
    assert summary['passed'] is True
    assert (summary['covered'], summary['total']) == (2, 2)
    assert (summary['variant_covered'], summary['variant_total']) == (3, 3)


@pytest.mark.parametrize('bad', ['failure', 'error', 'skipped'])
def test_one_bad_variant_leaves_its_whole_journey_uncovered(tmp_path, monkeypatch, bad):
    cases = ''.join([
        '<testcase classname="tests.e2e.test_flow" name="test_one[chromium]"/>',
        f'<testcase classname="tests.e2e.test_flow" name="test_one[chromium-mobile]"><{bad}/></testcase>',
        '<testcase classname="tests.e2e.test_flow" name="test_two[chromium]"/>',
    ])
    manifest, evidence = tree(tmp_path, monkeypatch, cases)
    summary = coverage.check(manifest, evidence, 'source')
    assert summary['passed'] is False and summary['covered'] == 1
    assert summary['variant_covered'] == 2


def test_missing_variant_is_uncovered(tmp_path, monkeypatch):
    cases = ('<testcase classname="tests.e2e.test_flow" name="test_one[chromium]"/>'
             '<testcase classname="tests.e2e.test_flow" name="test_two[chromium]"/>')
    manifest, evidence = tree(tmp_path, monkeypatch, cases)
    summary = coverage.check(manifest, evidence, 'source')
    assert summary['passed'] is False and summary['covered'] == 1


def test_unknown_and_duplicate_executed_variants_fail_closed(tmp_path, monkeypatch):
    unknown = '<testcase classname="tests.e2e.test_new" name="test_new[chromium]"/>'
    manifest, evidence = tree(tmp_path, monkeypatch, unknown)
    with pytest.raises(coverage.common.EvidenceError, match='no inventariada'):
        coverage.check(manifest, evidence, 'source')
    duplicate = '<testcase classname="tests.e2e.test_flow" name="test_one[chromium]"/>' * 2
    manifest, evidence = tree(tmp_path, monkeypatch, duplicate)
    with pytest.raises(coverage.common.EvidenceError, match='duplicada'):
        coverage.check(manifest, evidence, 'source')


def test_unrelated_junit_cases_are_ignored(tmp_path, monkeypatch):
    unrelated = '<testcase classname="tests.integration.test_flow" name="test_other"/>'
    manifest, evidence = tree(tmp_path, monkeypatch)
    junit = tmp_path / 'reports/e2e.xml'
    junit.write_text(junit.read_text().replace('<testsuite>', '<testsuite>' + unrelated))
    data = json.loads(evidence.read_text())
    data['artifact_sha256'] = hashlib.sha256(junit.read_bytes()).hexdigest()
    write_json(evidence, data)
    assert coverage.check(manifest, evidence, 'source')['passed'] is True


def test_invalid_junit_and_stale_provenance_fail_closed(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    junit = tmp_path / 'reports/e2e.xml'
    junit.write_text('<bad')
    data = json.loads(evidence.read_text())
    data['artifact_sha256'] = hashlib.sha256(junit.read_bytes()).hexdigest()
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='no se puede leer'):
        coverage.check(manifest, evidence, 'source')
    manifest, evidence = tree(tmp_path, monkeypatch)
    data = json.loads(evidence.read_text())
    data['source_hash'] = 'old'
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='estas fuentes'):
        coverage.check(manifest, evidence, 'source')


def test_cli_writes_success_and_removes_stale_failure(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    report = tmp_path / 'summary.json'
    assert coverage.main([
        '--manifest', str(manifest), '--evidence', str(evidence),
        '--source-hash', 'source', '--report', str(report),
    ]) == 0
    assert json.loads(report.read_text())['variant_total'] == 3
    evidence.unlink()
    assert coverage.main([
        '--manifest', str(manifest), '--evidence', str(evidence),
        '--source-hash', 'source', '--report', str(report),
    ]) == 1
    assert not report.exists()

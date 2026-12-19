import hashlib
import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
SPEC = importlib.util.spec_from_file_location(
    'visual_coverage', ROOT / 'test/quality/visual_coverage.py')
coverage = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(coverage)


def requirement(identifier='home-desktop', surface='home', state='seeded',
                name='test_visual[chromium-home-desktop]', baseline='home-100x80.png',
                critical=False):
    return {
        'id': identifier, 'surface': surface, 'state': state, 'critical': critical,
        'classname': 'tests.visual.test_pages', 'name': name,
        'viewport': {'width': 100, 'height': 80},
        'baseline': f'test/quality/baselines/{baseline}',
    }


def requirements():
    return [
        requirement(),
        requirement('catalog-desktop', 'catalog', 'seeded',
                    'test_visual[chromium-catalog-desktop]', 'catalog-100x80.png', True),
        # Another store keeps a reference with the same file name in its own folder.
        requirement('store-home-desktop', 'store-home', 'seeded',
                    'test_store_visual[chromium-home-desktop]', 'store/home-100x80.png'),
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
    rows = requirements()
    manifest = write_json(tmp_path / 'manifest.json', {
        'version': 1, 'minimum': 90, 'requirements': rows,
    })
    if cases is None:
        cases = ''.join(
            f'<testcase classname="{row["classname"]}" name="{row["name"]}"/>'
            for row in rows)
    junit = tmp_path / 'reports/visual.xml'
    junit.parent.mkdir(parents=True, exist_ok=True)
    junit.write_text(f'<testsuite>{cases}</testsuite>')
    artifacts = []
    for row in rows:
        baseline = tmp_path / row['baseline']
        name = coverage.reference_name(row['baseline'])
        actual = tmp_path / 'reports/visual' / name
        baseline.parent.mkdir(parents=True, exist_ok=True)
        actual.parent.mkdir(parents=True, exist_ok=True)
        Image.new('RGB', (100, 80), 'white').save(baseline)
        Image.new('RGB', (100, 80), 'white').save(actual)
        artifacts.append({
            'name': name,
            'actual_sha256': hashlib.sha256(actual.read_bytes()).hexdigest(),
            'baseline_sha256': hashlib.sha256(baseline.read_bytes()).hexdigest(),
            'width': 100, 'height': 80,
        })
    evidence = write_json(tmp_path / 'reports/visual-evidence.json', {
        'version': 1, 'source_hash': 'source', 'head': 'head', 'path': 'core',
        'artifact': 'reports/visual.xml',
        'artifact_sha256': hashlib.sha256(junit.read_bytes()).hexdigest(),
        'baseline_update': False, 'visual_artifacts': artifacts,
    })
    return manifest, evidence


def portable_name(name):
    return name.replace('[chromium-', '[')


def test_versioned_manifest_matches_visual_cases_and_baselines():
    manifest = coverage.load_manifest(ROOT / 'test/quality/visual-requirements.json')
    assert manifest['minimum'] == 90
    # Literaria and Filosófica: five pages in two viewports each.
    assert len(manifest['requirements']) == 20
    assert len([row for row in manifest['requirements'] if row['critical']]) == 16
    collected = subprocess.run([
        sys.executable, '-m', 'pytest', '-c', 'test/quality/pytest.ini',
        'test/quality/tests/visual', '--collect-only', '-q', '--integration-path', 'core',
    ], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    actual = {
        'test/quality/' + line.rsplit('::', 1)[0] + '::'
        + portable_name(line.rsplit('::', 1)[1])
        for line in collected if line.startswith('tests/visual/')
    }
    declared = {
        'test/quality/' + row['classname'].replace('.', '/') + '.py::'
        + portable_name(row['name'])
        for row in manifest['requirements']
    }
    assert declared == actual
    assert {row['baseline'] for row in manifest['requirements']} == {
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / 'test/quality/baselines').rglob('*.png')}


@pytest.mark.parametrize('mutate,message', [
    (lambda value: value.update(version=2), 'versión'),
    (lambda value: value.update(minimum=89), 'minimum'),
    (lambda value: value.update(minimum=90.0), 'minimum'),
    (lambda value: value.update(requirements=[]), 'declarar estados'),
    (lambda value: value['requirements'][0].update(extra=True), 'esquema inválido'),
    (lambda value: value['requirements'][0].update(id=''), 'identidad semántica'),
    (lambda value: value['requirements'][0].update(critical=None), 'critical'),
    (lambda value: value['requirements'][0].update(classname='tests.e2e.test_x'), 'JUnit'),
    (lambda value: value['requirements'][0].update(viewport={'width': 0, 'height': 80}), 'viewport'),
    (lambda value: value['requirements'][0].update(baseline='../outside.png'), 'baseline'),
    (lambda value: value['requirements'].append(dict(value['requirements'][0])), 'IDs.*duplicados'),
    (lambda value: value['requirements'].append({
        **value['requirements'][0], 'id': 'duplicate-cell',
        'baseline': 'test/quality/baselines/other.png',
        'name': 'test_other'}), 'Celdas.*duplicadas'),
    (lambda value: value['requirements'].append({
        **value['requirements'][0], 'id': 'duplicate-case', 'state': 'other',
        'baseline': 'test/quality/baselines/other.png'}), 'JUnit no puede'),
    (lambda value: value['requirements'].append({
        **value['requirements'][0], 'id': 'duplicate-baseline', 'state': 'other',
        'name': 'test_other'}), 'baseline no puede'),
])
def test_manifest_rejects_ambiguous_denominators(tmp_path, mutate, message):
    value = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    mutate(value)
    with pytest.raises(coverage.common.EvidenceError, match=message):
        coverage.load_manifest(write_json(tmp_path / 'manifest.json', value))


def test_manifest_must_be_an_object():
    with pytest.raises(coverage.common.EvidenceError, match='objeto JSON'):
        coverage.validate_manifest([])


def test_base_manifest_bootstrap_and_validation(monkeypatch):
    monkeypatch.setattr(coverage.subprocess, 'check_output', lambda *a, **k: 'base\n')
    monkeypatch.setattr(coverage.subprocess, 'run', lambda *a, **k:
                        SimpleNamespace(returncode=1, stdout='', stderr='missing'))
    assert coverage.load_base_manifest('base') is None
    data = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    monkeypatch.setattr(coverage.subprocess, 'run', lambda *a, **k:
                        SimpleNamespace(returncode=0, stdout=json.dumps(data), stderr=''))
    assert coverage.load_base_manifest('base')['requirements'][0]['id'] == 'home-desktop'
    monkeypatch.setattr(
        coverage.subprocess, 'check_output',
        lambda *a, **k: (_ for _ in ()).throw(subprocess.CalledProcessError(1, 'git')))
    with pytest.raises(coverage.common.EvidenceError, match='resolver la base'):
        coverage.load_base_manifest('missing')


def test_base_inventory_cannot_shrink_redefine_or_weaken():
    previous = {'version': 1, 'minimum': 90, 'requirements': requirements()}
    current = json.loads(json.dumps(previous))
    coverage.protect_denominator(current, previous)
    current = json.loads(json.dumps(previous)); current['requirements'].pop()
    with pytest.raises(coverage.common.EvidenceError, match='eliminar'):
        coverage.protect_denominator(current, previous)
    current = json.loads(json.dumps(previous)); current['requirements'][0]['state'] = 'other'
    with pytest.raises(coverage.common.EvidenceError, match='redefinir'):
        coverage.protect_denominator(current, previous)
    current = json.loads(json.dumps(previous)); current['requirements'][1]['critical'] = False
    with pytest.raises(coverage.common.EvidenceError, match='criticidad'):
        coverage.protect_denominator(current, previous)
    previous['minimum'] = 95
    current = json.loads(json.dumps(previous)); current['minimum'] = 90
    with pytest.raises(coverage.common.EvidenceError, match='mínimo'):
        coverage.protect_denominator(current, previous)


def test_valid_visual_evidence_covers_every_state_and_records_hashes(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    summary = coverage.check(manifest, evidence, 'source')
    assert summary['passed'] is True
    assert (summary['covered'], summary['total']) == (3, 3)
    assert len(summary['artifacts']) == 3
    assert {row['actual'] for row in summary['artifacts']} >= {'reports/visual/store/home-100x80.png'}
    assert all(row['width'] == 100 and row['height'] == 80 for row in summary['artifacts'])
    assert all(row['actual_sha256'] and row['baseline_sha256'] for row in summary['artifacts'])


@pytest.mark.parametrize('bad', ['failure', 'error', 'skipped'])
def test_failed_visual_case_leaves_critical_state_uncovered(tmp_path, monkeypatch, bad):
    rows = requirements()
    cases = (f'<testcase classname="{rows[0]["classname"]}" name="{rows[0]["name"]}"/>'
             f'<testcase classname="{rows[1]["classname"]}" name="{rows[1]["name"]}"><{bad}/></testcase>')
    manifest, evidence = tree(tmp_path, monkeypatch, cases)
    summary = coverage.check(manifest, evidence, 'source')
    assert summary['passed'] is False and summary['covered'] == 1
    assert summary['critical_missing'] == ['catalog-desktop']


def test_unknown_and_duplicate_visual_cases_fail_closed(tmp_path, monkeypatch):
    unknown = '<testcase classname="tests.visual.test_new" name="test_new[chromium]"/>'
    manifest, evidence = tree(tmp_path, monkeypatch, unknown)
    with pytest.raises(coverage.common.EvidenceError, match='no inventariado'):
        coverage.check(manifest, evidence, 'source')
    row = requirements()[0]
    duplicate = f'<testcase classname="{row["classname"]}" name="{row["name"]}"/>' * 2
    manifest, evidence = tree(tmp_path, monkeypatch, duplicate)
    with pytest.raises(coverage.common.EvidenceError, match='duplicado'):
        coverage.check(manifest, evidence, 'source')


def test_baseline_and_actual_inventories_are_exact(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    Image.new('RGB', (100, 80), 'white').save(
        tmp_path / 'test/quality/baselines/unknown.png')
    with pytest.raises(coverage.common.EvidenceError, match='no inventariadas'):
        coverage.check(manifest, evidence, 'source')
    (tmp_path / 'test/quality/baselines/unknown.png').unlink()
    (tmp_path / 'reports/visual/home-100x80.png').unlink()
    with pytest.raises(coverage.common.EvidenceError, match='capturas actuales'):
        coverage.check(manifest, evidence, 'source')


def test_dimensions_pixels_and_baseline_updates_fail_closed(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    actual = tmp_path / 'reports/visual/home-100x80.png'
    Image.new('RGB', (90, 80), 'white').save(actual)
    with pytest.raises(coverage.common.EvidenceError, match='dimensiones'):
        coverage.check(manifest, evidence, 'source')
    Image.new('RGB', (100, 80), 'black').save(actual)
    with pytest.raises(coverage.common.EvidenceError, match='hashes o dimensiones'):
        coverage.check(manifest, evidence, 'source')
    manifest, evidence = tree(tmp_path, monkeypatch)
    data = json.loads(evidence.read_text()); data['baseline_update'] = True
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='no acredita'):
        coverage.check(manifest, evidence, 'source')


def test_invalid_junit_and_stale_provenance_fail_closed(tmp_path, monkeypatch):
    manifest, evidence = tree(tmp_path, monkeypatch)
    junit = tmp_path / 'reports/visual.xml'; junit.write_text('<bad')
    data = json.loads(evidence.read_text())
    data['artifact_sha256'] = hashlib.sha256(junit.read_bytes()).hexdigest()
    write_json(evidence, data)
    with pytest.raises(coverage.common.EvidenceError, match='no se puede leer'):
        coverage.check(manifest, evidence, 'source')
    manifest, evidence = tree(tmp_path, monkeypatch)
    data = json.loads(evidence.read_text()); data['source_hash'] = 'old'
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
    assert json.loads(report.read_text())['total'] == 3
    evidence.unlink()
    assert coverage.main([
        '--manifest', str(manifest), '--evidence', str(evidence),
        '--source-hash', 'source', '--report', str(report),
    ]) == 1
    assert not report.exists()

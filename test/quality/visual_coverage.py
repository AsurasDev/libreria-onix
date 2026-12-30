#!/usr/bin/env python3
"""Fail-closed coverage of versioned visual states and pixel baselines."""
import argparse
import importlib.util
import json
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
COMMON_SPEC = importlib.util.spec_from_file_location(
    'visual_coverage_common', ROOT / 'test/quality/contract_coverage.py')
common = importlib.util.module_from_spec(COMMON_SPEC)
COMMON_SPEC.loader.exec_module(common)
DEFAULT_MANIFEST = ROOT / 'test/quality/visual-requirements.json'
DEFAULT_EVIDENCE = ROOT / '.local-quality/reports/visual-evidence.json'
DEFAULT_REPORT = ROOT / '.local-quality/visual-coverage/summary.json'
MANIFEST_RELATIVE = 'test/quality/visual-requirements.json'


def validate_manifest(data):
    if not isinstance(data, dict):
        raise common.EvidenceError('Manifiesto visual debe ser un objeto JSON')
    if set(data) != {'version', 'minimum', 'requirements'} or data['version'] != 1:
        raise common.EvidenceError('Esquema o versión del manifiesto visual no admitidos')
    minimum, requirements = data['minimum'], data['requirements']
    if not isinstance(minimum, int) or isinstance(minimum, bool) or not 90 <= minimum <= 100:
        raise common.EvidenceError('minimum visual debe ser un entero entre 90 y 100')
    if not isinstance(requirements, list) or not requirements:
        raise common.EvidenceError('El manifiesto debe declarar estados visuales')
    ids, cells, cases, baselines = [], [], [], []
    expected_fields = {
        'id', 'surface', 'state', 'critical', 'classname', 'name', 'viewport', 'baseline'}
    for row in requirements:
        if not isinstance(row, dict) or set(row) != expected_fields:
            raise common.EvidenceError('Estado visual con esquema inválido')
        if not all(isinstance(row.get(key), str) and row[key]
                   for key in ('id', 'surface', 'state', 'classname', 'name', 'baseline')):
            raise common.EvidenceError('Estado visual sin identidad semántica')
        if type(row['critical']) is not bool:
            raise common.EvidenceError(f'{row["id"]}: critical debe ser booleano')
        if not row['classname'].startswith('tests.visual.'):
            raise common.EvidenceError(f'{row["id"]}: evidencia JUnit visual inválida')
        viewport = row['viewport']
        if (not isinstance(viewport, dict) or set(viewport) != {'width', 'height'}
                or any(not isinstance(viewport[key], int) or isinstance(viewport[key], bool)
                       or viewport[key] <= 0 for key in ('width', 'height'))):
            raise common.EvidenceError(f'{row["id"]}: viewport visual inválido')
        baseline = Path(row['baseline'])
        if (baseline.is_absolute() or '..' in baseline.parts
                or baseline.parts[:3] != ('test', 'quality', 'baselines')
                or baseline.suffix.lower() != '.png'):
            raise common.EvidenceError(f'{row["id"]}: baseline visual inválida')
        ids.append(row['id'])
        cells.append((row['surface'], row['state'], viewport['width'], viewport['height']))
        cases.append((row['classname'], row['name']))
        baselines.append(row['baseline'])
    for values, message in (
            (ids, 'IDs de estados visuales duplicados'),
            (cells, 'Celdas superficie/estado/viewport duplicadas'),
            (cases, 'Una variante JUnit no puede acreditar dos estados visuales'),
            (baselines, 'Una baseline no puede acreditar dos estados visuales')):
        if len(values) != len(set(values)):
            raise common.EvidenceError(message)
    return data


def load_manifest(path):
    return validate_manifest(common.load_json(path, 'Manifiesto visual'))


def load_base_manifest(base):
    try:
        subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', '--verify', f'{base}^{{commit}}'],
            text=True, stderr=subprocess.STDOUT)
    except subprocess.CalledProcessError as error:
        raise common.EvidenceError(f'No se puede resolver la base visual: {base}') from error
    result = subprocess.run(
        ['git', '-C', str(ROOT), 'show', f'{base}:{MANIFEST_RELATIVE}'],
        text=True, capture_output=True)
    if result.returncode != 0:
        return None
    try:
        return validate_manifest(json.loads(result.stdout))
    except json.JSONDecodeError as error:
        raise common.EvidenceError('El manifiesto visual de la base es inválido') from error


def protect_denominator(current, previous):
    if previous is None:
        return
    if current['minimum'] < previous['minimum']:
        raise common.EvidenceError('No se puede reducir el mínimo de cobertura visual')
    current_rows = {row['id']: row for row in current['requirements']}
    semantic = ('surface', 'state', 'classname', 'name', 'viewport', 'baseline')
    for old in previous['requirements']:
        row = current_rows.get(old['id'])
        if row is None:
            raise common.EvidenceError(f'No se puede eliminar el estado visual {old["id"]}')
        if any(row[key] != old[key] for key in semantic):
            raise common.EvidenceError(f'No se puede redefinir el estado visual {old["id"]}')
        if old['critical'] and not row['critical']:
            raise common.EvidenceError(f'No se puede degradar la criticidad visual {old["id"]}')


def validate_inventory(manifest):
    declared = {row['baseline'] for row in manifest['requirements']}
    actual = {
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / 'test/quality/baselines').rglob('*.png')}
    if declared != actual:
        missing = sorted(declared - actual)
        unknown = sorted(actual - declared)
        raise common.EvidenceError(
            f'Inventario de baselines no coincide; faltan={missing}, no inventariadas={unknown}')


def reference_name(baseline):
    """Path of a reference below test/quality/baselines/, shared by its capture."""
    return Path(baseline).relative_to('test/quality/baselines').as_posix()


def image_size(path):
    try:
        header = path.read_bytes()[:24]
    except OSError as error:
        raise common.EvidenceError(f'Imagen visual inválida: {path}') from error
    if (len(header) != 24 or header[:8] != b'\x89PNG\r\n\x1a\n'
            or header[12:16] != b'IHDR'):
        raise common.EvidenceError(f'Imagen visual inválida: {path}')
    return (int.from_bytes(header[16:20], 'big'),
            int.from_bytes(header[20:24], 'big'))


def check(manifest_path, evidence_path, expected_source):
    manifest = load_manifest(manifest_path)
    validate_inventory(manifest)
    evidence = common.load_json(evidence_path, 'Evidencia visual')
    report = common.validate_envelope(
        evidence, evidence_path, expected_source, 'Evidencia visual')
    if evidence.get('baseline_update') is not False:
        raise common.EvidenceError('La actualización de baselines no acredita cobertura visual')
    artifact_rows = evidence.get('visual_artifacts')
    if not isinstance(artifact_rows, list):
        raise common.EvidenceError('Evidencia visual no declara capturas')
    artifact_evidence = {}
    for artifact in artifact_rows:
        if (not isinstance(artifact, dict) or set(artifact) != {
                'name', 'actual_sha256', 'baseline_sha256', 'width', 'height'}):
            raise common.EvidenceError('Captura declarada con esquema inválido')
        if artifact['name'] in artifact_evidence:
            raise common.EvidenceError('Captura duplicada en evidencia visual')
        artifact_evidence[artifact['name']] = artifact
    try:
        root = ET.parse(report).getroot()
    except (ET.ParseError, OSError) as error:
        raise common.EvidenceError('JUnit visual no se puede leer') from error
    expected = {
        (row['classname'], row['name']): row for row in manifest['requirements']}
    cases = {}
    for case in root.iter('testcase'):
        classname, name = case.get('classname'), case.get('name')
        if not isinstance(classname, str) or not classname.startswith('tests.visual.'):
            continue
        key = (classname, name)
        if not name or key in cases:
            if key in cases:
                raise common.EvidenceError(
                    f'JUnit contiene un estado visual duplicado: {classname}::{name}')
            continue
        if key not in expected:
            raise common.EvidenceError(
                f'JUnit contiene un estado visual no inventariado: {classname}::{name}')
        cases[key] = not any(case.find(tag) is not None
                             for tag in ('failure', 'error', 'skipped'))
    # Captures mirror the reference path below test/quality/baselines/, so each
    # store keeps its own folder (Literaria at the root, Filosófica in filosofica/).
    expected_names = {reference_name(row['baseline']) for row in manifest['requirements']}
    actual_dir = evidence_path.parent / 'visual'
    actual_names = {
        path.relative_to(actual_dir).as_posix() for path in actual_dir.rglob('*.png')
        if not path.name.endswith('.diff.png')}
    if actual_names != expected_names:
        raise common.EvidenceError(
            'Inventario de capturas actuales no coincide; '
            f'faltan={sorted(expected_names - actual_names)}, '
            f'no inventariadas={sorted(actual_names - expected_names)}')
    if set(artifact_evidence) != expected_names:
        raise common.EvidenceError('Evidencia visual no coincide con las capturas requeridas')
    results, artifacts = {}, []
    for row in manifest['requirements']:
        baseline = ROOT / row['baseline']
        name = reference_name(row['baseline'])
        actual = actual_dir / name
        expected_size = (row['viewport']['width'], row['viewport']['height'])
        if image_size(baseline) != expected_size or image_size(actual) != expected_size:
            raise common.EvidenceError(f'{row["id"]}: dimensiones visuales no coinciden')
        artifact = artifact_evidence[name]
        if ((artifact['width'], artifact['height']) != expected_size
                or artifact['actual_sha256'] != common.sha256(actual)
                or artifact['baseline_sha256'] != common.sha256(baseline)):
            raise common.EvidenceError(f'{row["id"]}: hashes o dimensiones no coinciden')
        key = (row['classname'], row['name'])
        covered = cases.get(key, False)
        results[row['id']] = covered
        artifacts.append({
            'id': row['id'], 'actual': actual.relative_to(ROOT).as_posix(),
            'actual_sha256': common.sha256(actual),
            'baseline': row['baseline'], 'baseline_sha256': common.sha256(baseline),
            'width': expected_size[0], 'height': expected_size[1],
            'covered': covered,
        })
    summary = common.evaluate({
        'minimum': manifest['minimum'], 'requirements': manifest['requirements'],
    }, results)
    summary.update({
        'source_hash': expected_source,
        'head': subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip(),
        'manifest_sha256': common.sha256(manifest_path),
        'evidence_sha256': common.sha256(evidence_path),
        'artifacts': artifacts,
    })
    return summary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument('--evidence', type=Path, default=DEFAULT_EVIDENCE)
    parser.add_argument('--source-hash')
    parser.add_argument('--base', default='origin/main')
    parser.add_argument('--report', type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args(argv)
    args.report.unlink(missing_ok=True)
    try:
        manifest = load_manifest(args.manifest)
        protect_denominator(manifest, load_base_manifest(args.base))
        expected = args.source_hash or common.source_hash()
        summary = check(args.manifest, args.evidence, expected)
    except common.EvidenceError as error:
        print(f'Cobertura visual bloqueada: {error}', file=sys.stderr)
        return 1
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    print(f'Cobertura visual: {summary["covered"]}/{summary["total"]} '
          f'({summary["percentage"]:.1f} %), '
          f'críticos={"sí" if summary["critical_passed"] else "no"}')
    return 0 if summary['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

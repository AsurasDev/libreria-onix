#!/usr/bin/env python3
"""Fail-closed coverage of versioned integration scenarios applicable to a QA path."""
import argparse
import importlib.util
import json
import os
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
COMMON_SPEC = importlib.util.spec_from_file_location(
    'integration_coverage_common', ROOT / 'test/quality/contract_coverage.py')
common = importlib.util.module_from_spec(COMMON_SPEC)
COMMON_SPEC.loader.exec_module(common)
DEFAULT_MANIFEST = ROOT / 'test/quality/integration-scenarios.json'
DEFAULT_EVIDENCE = ROOT / '.local-quality/reports/integration-evidence.json'
DEFAULT_REPORT = ROOT / '.local-quality/integration-coverage/summary.json'
ALLOWED_DIMENSIONS = {'success', 'auth', 'validation', 'idempotency', 'concurrency', 'rollback'}


def load_manifest(path):
    data = common.load_json(path, 'Manifiesto de integración')
    if set(data) != {'version', 'minimum', 'scenarios'} or data['version'] != 1:
        raise common.EvidenceError('Esquema o versión del manifiesto de integración no admitidos')
    minimum = data['minimum']
    scenarios = data['scenarios']
    if not isinstance(minimum, int) or isinstance(minimum, bool) or minimum < 90 or minimum > 100:
        raise common.EvidenceError('minimum de integración debe ser un entero entre 90 y 100')
    if not isinstance(scenarios, list) or not scenarios:
        raise common.EvidenceError('El manifiesto debe declarar escenarios de integración')
    allowed_paths = set(json.loads((ROOT / 'test/quality/paths.json').read_text()))
    ids = []
    nodeids = []
    for row in scenarios:
        if not isinstance(row, dict) or set(row) != {
                'id', 'nodeid', 'dimension', 'critical', 'paths'}:
            raise common.EvidenceError('Escenario de integración con esquema inválido')
        if not isinstance(row['id'], str) or not row['id']:
            raise common.EvidenceError('Escenario de integración sin id')
        if not isinstance(row['nodeid'], str) or '::' not in row['nodeid']:
            raise common.EvidenceError(f'{row["id"]}: nodeid inválido')
        if row['dimension'] not in ALLOWED_DIMENSIONS:
            raise common.EvidenceError(f'{row["id"]}: dimensión desconocida')
        if type(row['critical']) is not bool:
            raise common.EvidenceError(f'{row["id"]}: critical debe ser booleano')
        if (not isinstance(row['paths'], list) or not row['paths']
                or len(row['paths']) != len(set(row['paths']))
                or not set(row['paths']) <= allowed_paths):
            raise common.EvidenceError(f'{row["id"]}: recorridos inválidos')
        ids.append(row['id'])
        nodeids.append(row['nodeid'])
    if len(ids) != len(set(ids)):
        raise common.EvidenceError('IDs de escenarios de integración duplicados')
    if len(nodeids) != len(set(nodeids)):
        raise common.EvidenceError('Nodeids de integración duplicados')
    return data


def key_for_nodeid(nodeid):
    path, name = nodeid.rsplit('::', 1)
    try:
        relative = Path(path).relative_to('test/quality').with_suffix('')
    except ValueError as error:
        raise common.EvidenceError(f'Nodeid fuera de test/quality: {nodeid}') from error
    return '.'.join(relative.parts), name


def applicable(manifest, path):
    allowed_paths = set(json.loads((ROOT / 'test/quality/paths.json').read_text()))
    if path not in allowed_paths:
        raise common.EvidenceError(f'Recorrido de integración desconocido: {path}')
    rows = [row for row in manifest['scenarios'] if path in row['paths']]
    if not rows:
        raise common.EvidenceError(f'El recorrido {path} no tiene escenarios inventariados')
    return rows


def junit_results(rows, evidence_path, path, expected_source):
    evidence = common.load_json(evidence_path, 'Evidencia de integración')
    if evidence.get('path') != path:
        raise common.EvidenceError('Evidencia de integración de otro recorrido')
    report = common.validate_envelope(
        evidence, evidence_path, expected_source, 'Evidencia de integración')
    try:
        root = ET.parse(report).getroot()
    except (ET.ParseError, OSError) as error:
        raise common.EvidenceError('JUnit de integración no se puede leer') from error
    expected = {key_for_nodeid(row['nodeid']): row['id'] for row in rows}
    cases = {}
    for case in root.iter('testcase'):
        classname = case.get('classname')
        name = case.get('name')
        if not isinstance(classname, str) or not classname.startswith('tests.integration.'):
            continue
        key = (classname, name)
        if not name or key in cases:
            if key in cases:
                raise common.EvidenceError(
                    f'JUnit contiene un escenario de integración duplicado: {classname}::{name}')
            continue
        if key not in expected:
            raise common.EvidenceError(
                f'JUnit contiene un escenario de integración no inventariado: {classname}::{name}')
        cases[key] = not any(case.find(tag) is not None for tag in ('failure', 'error', 'skipped'))
    return {scenario_id: bool(cases.get(key, False)) for key, scenario_id in expected.items()}


def check(manifest_path, evidence_path, path, expected_source):
    manifest = load_manifest(manifest_path)
    rows = applicable(manifest, path)
    results = junit_results(rows, evidence_path, path, expected_source)
    requirement_manifest = {
        'minimum': manifest['minimum'],
        'requirements': rows,
    }
    summary = common.evaluate(requirement_manifest, results)
    summary.update({
        'path': path,
        'source_hash': expected_source,
        'head': subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip(),
        'manifest_sha256': common.sha256(manifest_path),
        'evidence_sha256': common.sha256(evidence_path),
    })
    return summary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument('--evidence', type=Path, default=DEFAULT_EVIDENCE)
    parser.add_argument('--path', default=os.environ.get('QA_PATH', 'core'))
    parser.add_argument('--source-hash')
    parser.add_argument('--report', type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args(argv)
    args.report.unlink(missing_ok=True)
    try:
        expected = args.source_hash or common.source_hash()
        summary = check(args.manifest, args.evidence, args.path, expected)
    except common.EvidenceError as error:
        print(f'Cobertura de integración bloqueada: {error}', file=sys.stderr)
        return 1
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    print(f'Cobertura de integración ({args.path}): '
          f'{summary["covered"]}/{summary["total"]} ({summary["percentage"]:.1f} %), '
          f'críticos={"sí" if summary["critical_passed"] else "no"}')
    return 0 if summary['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

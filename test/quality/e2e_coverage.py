#!/usr/bin/env python3
"""Fail-closed coverage of versioned browser journeys and their required variants."""
import argparse
import importlib.util
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
COMMON_SPEC = importlib.util.spec_from_file_location(
    'e2e_coverage_common', ROOT / 'test/quality/contract_coverage.py')
common = importlib.util.module_from_spec(COMMON_SPEC)
COMMON_SPEC.loader.exec_module(common)
DEFAULT_MANIFEST = ROOT / 'test/quality/e2e-journeys.json'
DEFAULT_EVIDENCE = ROOT / '.local-quality/reports/e2e-evidence.json'
DEFAULT_REPORT = ROOT / '.local-quality/e2e-coverage/summary.json'
MANIFEST_RELATIVE = 'test/quality/e2e-journeys.json'
ALLOWED_BROWSERS = {'chromium'}
ALLOWED_MOTION = {'reduce', 'no-preference'}


def validate_manifest(data):
    if not isinstance(data, dict):
        raise common.EvidenceError('Manifiesto E2E debe ser un objeto JSON')
    if set(data) != {'version', 'minimum', 'journeys'} or data['version'] != 1:
        raise common.EvidenceError('Esquema o versión del manifiesto E2E no admitidos')
    minimum = data['minimum']
    journeys = data['journeys']
    if not isinstance(minimum, int) or isinstance(minimum, bool) or not 90 <= minimum <= 100:
        raise common.EvidenceError('minimum E2E debe ser un entero entre 90 y 100')
    if not isinstance(journeys, list) or not journeys:
        raise common.EvidenceError('El manifiesto debe declarar journeys E2E')
    ids, cells, evidence = [], [], []
    for row in journeys:
        if not isinstance(row, dict) or set(row) != {
                'id', 'journey', 'state', 'critical', 'variants'}:
            raise common.EvidenceError('Journey E2E con esquema inválido')
        if not all(isinstance(row.get(key), str) and row[key]
                   for key in ('id', 'journey', 'state')):
            raise common.EvidenceError('Journey E2E sin identidad semántica')
        if type(row['critical']) is not bool:
            raise common.EvidenceError(f'{row["id"]}: critical debe ser booleano')
        if not isinstance(row['variants'], list) or not row['variants']:
            raise common.EvidenceError(f'{row["id"]}: variantes vacías')
        ids.append(row['id'])
        for variant in row['variants']:
            if not isinstance(variant, dict) or set(variant) != {
                    'classname', 'name', 'browser', 'viewport', 'motion'}:
                raise common.EvidenceError(f'{row["id"]}: variante con esquema inválido')
            if (not isinstance(variant['classname'], str)
                    or not variant['classname'].startswith('tests.e2e.')
                    or not isinstance(variant['name'], str) or not variant['name']):
                raise common.EvidenceError(f'{row["id"]}: evidencia JUnit inválida')
            if variant['browser'] not in ALLOWED_BROWSERS:
                raise common.EvidenceError(f'{row["id"]}: navegador no admitido')
            if not re.fullmatch(r'[1-9]\d*x[1-9]\d*', variant['viewport']):
                raise common.EvidenceError(f'{row["id"]}: viewport inválido')
            if variant['motion'] not in ALLOWED_MOTION:
                raise common.EvidenceError(f'{row["id"]}: preferencia de movimiento inválida')
            cells.append((row['journey'], row['state'], variant['browser'],
                          variant['viewport'], variant['motion']))
            evidence.append((variant['classname'], variant['name']))
    if len(ids) != len(set(ids)):
        raise common.EvidenceError('IDs de journeys E2E duplicados')
    if len(cells) != len(set(cells)):
        raise common.EvidenceError('Celdas journey/estado/navegador/viewport/movimiento duplicadas')
    if len(evidence) != len(set(evidence)):
        raise common.EvidenceError('Una variante JUnit no puede acreditar dos journeys')
    return data


def load_manifest(path):
    return validate_manifest(common.load_json(path, 'Manifiesto E2E'))


def load_base_manifest(base):
    try:
        subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', '--verify', f'{base}^{{commit}}'],
            text=True, stderr=subprocess.STDOUT)
    except subprocess.CalledProcessError as error:
        raise common.EvidenceError(f'No se puede resolver la base E2E: {base}') from error
    result = subprocess.run(
        ['git', '-C', str(ROOT), 'show', f'{base}:{MANIFEST_RELATIVE}'],
        text=True, capture_output=True)
    if result.returncode != 0:
        return None
    try:
        return validate_manifest(json.loads(result.stdout))
    except json.JSONDecodeError as error:
        raise common.EvidenceError('El manifiesto E2E de la base es inválido') from error


def protect_denominator(current, previous):
    if previous is None:
        return
    current_rows = {row['id']: row for row in current['journeys']}
    for old in previous['journeys']:
        row = current_rows.get(old['id'])
        if row is None:
            raise common.EvidenceError(f'No se puede eliminar el journey E2E {old["id"]}')
        if (row['journey'], row['state']) != (old['journey'], old['state']):
            raise common.EvidenceError(f'No se puede redefinir el journey E2E {old["id"]}')
        if old['critical'] and not row['critical']:
            raise common.EvidenceError(f'No se puede degradar la criticidad E2E {old["id"]}')
        old_variants = {(item['classname'], item['name']) for item in old['variants']}
        new_variants = {(item['classname'], item['name']) for item in row['variants']}
        if not old_variants <= new_variants:
            raise common.EvidenceError(f'No se pueden reducir variantes E2E de {old["id"]}')


def junit_results(manifest, evidence_path, expected_source):
    evidence = common.load_json(evidence_path, 'Evidencia E2E')
    report = common.validate_envelope(evidence, evidence_path, expected_source, 'Evidencia E2E')
    try:
        root = ET.parse(report).getroot()
    except (ET.ParseError, OSError) as error:
        raise common.EvidenceError('JUnit E2E no se puede leer') from error
    expected = {
        (variant['classname'], variant['name']): row['id']
        for row in manifest['journeys'] for variant in row['variants']
    }
    cases = {}
    for case in root.iter('testcase'):
        classname, name = case.get('classname'), case.get('name')
        if not isinstance(classname, str) or not classname.startswith('tests.e2e.'):
            continue
        key = (classname, name)
        if not name or key in cases:
            if key in cases:
                raise common.EvidenceError(
                    f'JUnit contiene una variante E2E duplicada: {classname}::{name}')
            continue
        if key not in expected:
            raise common.EvidenceError(
                f'JUnit contiene una variante E2E no inventariada: {classname}::{name}')
        cases[key] = not any(case.find(tag) is not None
                             for tag in ('failure', 'error', 'skipped'))
    return {
        row['id']: all(cases.get((variant['classname'], variant['name']), False)
                       for variant in row['variants'])
        for row in manifest['journeys']
    }, cases


def check(manifest_path, evidence_path, expected_source):
    manifest = load_manifest(manifest_path)
    results, cases = junit_results(manifest, evidence_path, expected_source)
    summary = common.evaluate({
        'minimum': manifest['minimum'], 'requirements': manifest['journeys'],
    }, results)
    summary.update({
        'variant_covered': sum(cases.values()),
        'variant_total': sum(len(row['variants']) for row in manifest['journeys']),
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
        print(f'Cobertura E2E bloqueada: {error}', file=sys.stderr)
        return 1
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    print(f'Cobertura E2E: {summary["covered"]}/{summary["total"]} '
          f'({summary["percentage"]:.1f} %), variantes='
          f'{summary["variant_covered"]}/{summary["variant_total"]}, '
          f'críticos={"sí" if summary["critical_passed"] else "no"}')
    return 0 if summary['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

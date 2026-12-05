#!/usr/bin/env python3
"""Fail-closed coverage of versioned local performance requirements."""
import argparse
import importlib.util
import json
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
COMMON_SPEC = importlib.util.spec_from_file_location(
    'performance_coverage_common', ROOT / 'test/quality/contract_coverage.py')
common = importlib.util.module_from_spec(COMMON_SPEC)
COMMON_SPEC.loader.exec_module(common)
DEFAULT_MANIFEST = ROOT / 'test/quality/performance-requirements.json'
DEFAULT_BUDGETS = ROOT / 'test/quality/budgets.json'
DEFAULT_EVIDENCE = ROOT / '.local-quality/reports/performance-evidence.json'
DEFAULT_REPORT = ROOT / '.local-quality/performance-coverage/summary.json'
MANIFEST_RELATIVE = 'test/quality/performance-requirements.json'
ALLOWED_PATHS = {'core', 'catalog', 'full'}


def validate_manifest(data):
    if not isinstance(data, dict):
        raise common.EvidenceError('Manifiesto de rendimiento debe ser un objeto JSON')
    if set(data) != {'version', 'minimum', 'requirements'} or data['version'] != 1:
        raise common.EvidenceError('Esquema o versión del manifiesto de rendimiento no admitidos')
    minimum, requirements = data['minimum'], data['requirements']
    if not isinstance(minimum, int) or isinstance(minimum, bool) or not 90 <= minimum <= 100:
        raise common.EvidenceError('minimum de rendimiento debe ser un entero entre 90 y 100')
    if not isinstance(requirements, list) or not requirements:
        raise common.EvidenceError('El manifiesto debe declarar requisitos de rendimiento')
    fields = {'id', 'surface', 'metric', 'critical', 'nodeid', 'budget_keys', 'paths'}
    ids, cells = [], []
    for row in requirements:
        if not isinstance(row, dict) or set(row) != fields:
            raise common.EvidenceError('Requisito de rendimiento con esquema inválido')
        if not all(isinstance(row.get(key), str) and row[key]
                   for key in ('id', 'surface', 'metric', 'nodeid')):
            raise common.EvidenceError('Requisito de rendimiento sin identidad semántica')
        if type(row['critical']) is not bool:
            raise common.EvidenceError(f'{row["id"]}: critical debe ser booleano')
        if (not row['nodeid'].startswith('test/quality/tests/performance/')
                or '::' not in row['nodeid']):
            raise common.EvidenceError(f'{row["id"]}: nodeid de rendimiento inválido')
        keys = row['budget_keys']
        if (not isinstance(keys, list) or not keys
                or any(not isinstance(key, str) or not key for key in keys)
                or len(keys) != len(set(keys))):
            raise common.EvidenceError(f'{row["id"]}: budget_keys inválidas')
        paths = row['paths']
        if (not isinstance(paths, list) or not paths or len(paths) != len(set(paths))
                or any(path not in ALLOWED_PATHS for path in paths)):
            raise common.EvidenceError(f'{row["id"]}: recorridos de rendimiento inválidos')
        ids.append(row['id'])
        cells.append((row['surface'], row['metric']))
    if len(ids) != len(set(ids)):
        raise common.EvidenceError('IDs de requisitos de rendimiento duplicados')
    if len(cells) != len(set(cells)):
        raise common.EvidenceError('Celdas superficie/métrica de rendimiento duplicadas')
    return data


def numeric_budget_keys(value, prefix=''):
    keys = set()
    if not isinstance(value, dict):
        raise common.EvidenceError('Presupuestos de rendimiento deben ser un objeto JSON')
    for name, child in value.items():
        key = f'{prefix}.{name}' if prefix else name
        if isinstance(child, dict):
            keys.update(numeric_budget_keys(child, key))
        elif isinstance(child, (int, float)) and not isinstance(child, bool):
            keys.add(key)
    return keys


def validate_budget_inventory(manifest, budgets_path):
    budgets = common.load_json(budgets_path, 'Presupuestos de rendimiento')
    expected = numeric_budget_keys(budgets)
    declared = {key for row in manifest['requirements'] for key in row['budget_keys']}
    if declared != expected:
        raise common.EvidenceError(
            'Inventario de presupuestos no coincide; '
            f'faltan={sorted(expected - declared)}, desconocidos={sorted(declared - expected)}')


def load_manifest(path, budgets_path=DEFAULT_BUDGETS):
    manifest = validate_manifest(common.load_json(path, 'Manifiesto de rendimiento'))
    validate_budget_inventory(manifest, budgets_path)
    return manifest


def load_base_manifest(base):
    try:
        subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', '--verify', f'{base}^{{commit}}'],
            text=True, stderr=subprocess.STDOUT)
    except subprocess.CalledProcessError as error:
        raise common.EvidenceError(f'No se puede resolver la base de rendimiento: {base}') from error
    result = subprocess.run(
        ['git', '-C', str(ROOT), 'show', f'{base}:{MANIFEST_RELATIVE}'],
        text=True, capture_output=True)
    if result.returncode != 0:
        return None
    try:
        return validate_manifest(json.loads(result.stdout))
    except json.JSONDecodeError as error:
        raise common.EvidenceError('El manifiesto de rendimiento de la base es inválido') from error


def protect_denominator(current, previous):
    if previous is None:
        return
    if current['minimum'] < previous['minimum']:
        raise common.EvidenceError('No se puede reducir el mínimo de cobertura de rendimiento')
    current_rows = {row['id']: row for row in current['requirements']}
    for old in previous['requirements']:
        row = current_rows.get(old['id'])
        if row is None:
            raise common.EvidenceError(f'No se puede eliminar el requisito de rendimiento {old["id"]}')
        if any(row[key] != old[key] for key in ('surface', 'metric', 'nodeid')):
            raise common.EvidenceError(f'No se puede redefinir el requisito de rendimiento {old["id"]}')
        if not set(old['budget_keys']) <= set(row['budget_keys']):
            raise common.EvidenceError(f'No se pueden reducir presupuestos de {old["id"]}')
        if not set(old['paths']) <= set(row['paths']):
            raise common.EvidenceError(f'No se pueden reducir recorridos de {old["id"]}')
        if old['critical'] and not row['critical']:
            raise common.EvidenceError(f'No se puede degradar la criticidad de rendimiento {old["id"]}')


def key_for_nodeid(nodeid):
    path, name = nodeid.rsplit('::', 1)
    relative = Path(path).relative_to('test/quality').with_suffix('')
    return '.'.join(relative.parts), name


def applicable(manifest, path):
    if path not in ALLOWED_PATHS:
        raise common.EvidenceError(f'Recorrido de rendimiento desconocido: {path}')
    rows = [row for row in manifest['requirements'] if path in row['paths']]
    if not rows:
        raise common.EvidenceError(f'El recorrido {path} no tiene requisitos de rendimiento')
    return rows


def check(manifest_path, budgets_path, evidence_path, path, expected_source):
    manifest = load_manifest(manifest_path, budgets_path)
    rows = applicable(manifest, path)
    evidence = common.load_json(evidence_path, 'Evidencia de rendimiento')
    if evidence.get('path') != path:
        raise common.EvidenceError('Evidencia de rendimiento de otro recorrido')
    report = common.validate_envelope(
        evidence, evidence_path, expected_source, 'Evidencia de rendimiento')
    try:
        root = ET.parse(report).getroot()
    except (ET.ParseError, OSError) as error:
        raise common.EvidenceError('JUnit de rendimiento no se puede leer') from error
    expected = {}
    for row in rows:
        expected.setdefault(key_for_nodeid(row['nodeid']), []).append(row['id'])
    cases = {}
    for case in root.iter('testcase'):
        classname, name = case.get('classname'), case.get('name')
        if not isinstance(classname, str) or not classname.startswith('tests.performance.'):
            continue
        key = (classname, name)
        if not name or key in cases:
            if key in cases:
                raise common.EvidenceError(
                    f'JUnit contiene un caso de rendimiento duplicado: {classname}::{name}')
            continue
        if key not in expected:
            raise common.EvidenceError(
                f'JUnit contiene un caso de rendimiento no inventariado: {classname}::{name}')
        cases[key] = not any(case.find(tag) is not None
                             for tag in ('failure', 'error', 'skipped'))
    results = {
        requirement_id: cases.get(key, False)
        for key, requirement_ids in expected.items() for requirement_id in requirement_ids
    }
    summary = common.evaluate({'minimum': manifest['minimum'], 'requirements': rows}, results)
    summary.update({
        'path': path,
        'case_covered': sum(cases.values()),
        'case_total': len(expected),
        'source_hash': expected_source,
        'head': subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip(),
        'manifest_sha256': common.sha256(manifest_path),
        'budgets_sha256': common.sha256(budgets_path),
        'evidence_sha256': common.sha256(evidence_path),
    })
    return summary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument('--budgets', type=Path, default=DEFAULT_BUDGETS)
    parser.add_argument('--evidence', type=Path, default=DEFAULT_EVIDENCE)
    parser.add_argument('--path', default='core')
    parser.add_argument('--source-hash')
    parser.add_argument('--base', default='origin/main')
    parser.add_argument('--report', type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args(argv)
    args.report.unlink(missing_ok=True)
    try:
        manifest = load_manifest(args.manifest, args.budgets)
        protect_denominator(manifest, load_base_manifest(args.base))
        expected = args.source_hash or common.source_hash()
        summary = check(args.manifest, args.budgets, args.evidence, args.path, expected)
    except common.EvidenceError as error:
        print(f'Cobertura de rendimiento bloqueada: {error}', file=sys.stderr)
        return 1
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    print(f'Cobertura de rendimiento ({args.path}): '
          f'{summary["covered"]}/{summary["total"]} ({summary["percentage"]:.1f} %), '
          f'casos={summary["case_covered"]}/{summary["case_total"]}, '
          f'críticos={"sí" if summary["critical_passed"] else "no"}')
    return 0 if summary['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

#!/usr/bin/env python3
"""Fail-closed coverage of the versioned contract requirement inventory."""
import argparse
import hashlib
import json
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'projects.json').is_file())
DEFAULT_MANIFEST = ROOT / 'test/quality/contract-requirements.json'
DEFAULT_JUNIT_EVIDENCE = ROOT / '.local-quality/reports/contracts-evidence.json'
DEFAULT_PACT_EVIDENCE = ROOT / '.local-quality/pacts/evidence.json'
DEFAULT_REPORT = ROOT / '.local-quality/contract-coverage/summary.json'


class EvidenceError(RuntimeError):
    pass


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def source_hash():
    command = [sys.executable, str(ROOT / 'test/quality/pr_gate.py'), 'source-hash']
    return subprocess.check_output(command, cwd=ROOT, text=True).strip()


def load_json(path, label):
    try:
        value = json.loads(path.read_text())
    except (OSError, json.JSONDecodeError) as error:
        raise EvidenceError(f'{label} ausente o inválida: {path}') from error
    if not isinstance(value, dict):
        raise EvidenceError(f'{label} debe ser un objeto JSON')
    return value


def load_manifest(path):
    data = load_json(path, 'Manifiesto')
    if set(data) != {'version', 'minimum', 'requirements'} or data['version'] != 1:
        raise EvidenceError('Esquema o versión de manifiesto no admitidos')
    minimum = data['minimum']
    requirements = data['requirements']
    if not isinstance(minimum, int) or isinstance(minimum, bool) or not 0 <= minimum <= 100:
        raise EvidenceError('minimum debe ser un entero entre 0 y 100')
    if minimum < 90:
        raise EvidenceError('El umbral contractual no puede ser menor que 90')
    if not isinstance(requirements, list) or not requirements:
        raise EvidenceError('El manifiesto debe declarar requisitos')
    ids = []
    pytest_nodeids = []
    pacts = []
    for row in requirements:
        if not isinstance(row, dict) or not isinstance(row.get('id'), str) or not row['id']:
            raise EvidenceError('Cada requisito necesita id no vacío')
        if type(row.get('critical')) is not bool:
            raise EvidenceError(f'{row["id"]}: critical debe ser booleano')
        ids.append(row['id'])
        if row.get('kind') == 'pytest':
            if set(row) != {'id', 'kind', 'nodeid', 'critical'} or not isinstance(row['nodeid'], str) or '::' not in row['nodeid']:
                raise EvidenceError(f'{row["id"]}: requisito pytest inválido')
            pytest_nodeids.append(row['nodeid'])
        elif row.get('kind') == 'pact':
            if set(row) != {'id', 'kind', 'consumer', 'provider', 'critical'}:
                raise EvidenceError(f'{row["id"]}: requisito Pact inválido')
            if not all(isinstance(row[key], str) and row[key] for key in ('consumer', 'provider')):
                raise EvidenceError(f'{row["id"]}: relación Pact inválida')
            pacts.append((row['consumer'], row['provider']))
        else:
            raise EvidenceError(f'{row["id"]}: kind desconocido')
    if len(ids) != len(set(ids)):
        raise EvidenceError('IDs de requisito duplicados')
    if len(pytest_nodeids) != len(set(pytest_nodeids)):
        raise EvidenceError('Nodeids pytest duplicados')
    if len(pacts) != len(set(pacts)):
        raise EvidenceError('Relaciones Pact duplicadas')
    return data


def validate_envelope(data, path, expected_source, label):
    if data.get('version') != 1 or data.get('source_hash') != expected_source:
        raise EvidenceError(f'{label} no corresponde a estas fuentes')
    head = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
    if data.get('head') != head:
        raise EvidenceError(f'{label} no corresponde a este HEAD')
    artifact = data.get('artifact')
    if not isinstance(artifact, str) or not artifact:
        raise EvidenceError(f'{label} no declara artefacto')
    evidence_path = ROOT / artifact
    try:
        evidence_path.resolve().relative_to(ROOT.resolve())
    except (ValueError, TypeError):
        raise EvidenceError(f'{label} apunta fuera del monorepo')
    if not evidence_path.is_file() or data.get('artifact_sha256') != sha256(evidence_path):
        raise EvidenceError(f'{label} no coincide con su artefacto')
    return evidence_path


def pytest_results(manifest, envelope_path, expected_source):
    envelope = load_json(envelope_path, 'Evidencia JUnit')
    report = validate_envelope(envelope, envelope_path, expected_source, 'Evidencia JUnit')
    try:
        root = ET.parse(report).getroot()
    except (ET.ParseError, OSError) as error:
        raise EvidenceError('JUnit no se puede leer') from error
    expected = {}
    for row in manifest['requirements']:
        if row['kind'] != 'pytest':
            continue
        path, name = row['nodeid'].rsplit('::', 1)
        relative = Path(path).relative_to('test/quality').with_suffix('')
        expected[('.'.join(relative.parts), name)] = row['id']
    cases = {}
    for case in root.iter('testcase'):
        classname = case.get('classname')
        name = case.get('name')
        if not isinstance(classname, str) or not classname.startswith('tests.contracts.'):
            continue
        key = (classname, name)
        if not name or key in cases:
            if key in cases:
                raise EvidenceError(f'JUnit contiene un caso contractual duplicado: {classname}::{name}')
            continue
        if key not in expected:
            raise EvidenceError(f'JUnit contiene un contrato no inventariado: {classname}::{name}')
        cases[key] = not any(case.find(tag) is not None for tag in ('failure', 'error', 'skipped'))
    return {
        requirement_id: bool(cases.get(key, False))
        for key, requirement_id in expected.items()
    }


def pact_results(manifest, evidence_path, expected_source):
    evidence = load_json(evidence_path, 'Evidencia Pact')
    if evidence.get('version') != 1 or evidence.get('source_hash') != expected_source:
        raise EvidenceError('Evidencia Pact no corresponde a estas fuentes')
    head = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
    if evidence.get('head') != head or not isinstance(evidence.get('relationships'), list):
        raise EvidenceError('Evidencia Pact no corresponde a este HEAD o es inválida')
    relationships = {}
    expected_relationships = {
        (row['consumer'], row['provider'])
        for row in manifest['requirements'] if row['kind'] == 'pact'
    }
    for row in evidence['relationships']:
        if not isinstance(row, dict):
            raise EvidenceError('Relación Pact inválida')
        key = (row.get('consumer'), row.get('provider'))
        if key not in expected_relationships:
            raise EvidenceError('Evidencia Pact contiene una relación desconocida')
        if key in relationships:
            raise EvidenceError('Relación Pact duplicada en evidencia')
        artifact_value = row.get('artifact')
        if not isinstance(artifact_value, str) or not artifact_value:
            raise EvidenceError('Relación Pact sin artefacto')
        artifact = ROOT / artifact_value
        try:
            artifact.resolve().relative_to(ROOT.resolve())
        except (ValueError, TypeError):
            raise EvidenceError('Artefacto Pact fuera del monorepo')
        valid_artifact = artifact.is_file() and row.get('artifact_sha256') == sha256(artifact)
        relationships[key] = row.get('consumer_generated') is True and row.get('provider_verified') is True and valid_artifact
    return {
        row['id']: bool(relationships.get((row['consumer'], row['provider']), False))
        for row in manifest['requirements'] if row['kind'] == 'pact'
    }


def evaluate(manifest, results):
    rows = [{**row, 'covered': results.get(row['id']) is True} for row in manifest['requirements']]
    total = len(rows)
    covered = sum(row['covered'] for row in rows)
    critical_missing = [row['id'] for row in rows if row['critical'] and not row['covered']]
    threshold_passed = total > 0 and covered * 100 >= manifest['minimum'] * total
    return {
        'version': 1,
        'minimum': manifest['minimum'],
        'covered': covered,
        'total': total,
        'percentage': covered * 100 / total if total else 0,
        'threshold_passed': threshold_passed,
        'critical_passed': not critical_missing,
        'critical_missing': critical_missing,
        'passed': threshold_passed and not critical_missing,
        'requirements': rows,
    }


def check(manifest_path, junit_path, pact_path, expected_source):
    manifest = load_manifest(manifest_path)
    results = pytest_results(manifest, junit_path, expected_source)
    results.update(pact_results(manifest, pact_path, expected_source))
    summary = evaluate(manifest, results)
    summary.update({
        'source_hash': expected_source,
        'head': subprocess.check_output(
            ['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip(),
        'manifest_sha256': sha256(manifest_path),
        'junit_evidence_sha256': sha256(junit_path),
        'pact_evidence_sha256': sha256(pact_path),
    })
    return summary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument('--junit-evidence', type=Path, default=DEFAULT_JUNIT_EVIDENCE)
    parser.add_argument('--pact-evidence', type=Path, default=DEFAULT_PACT_EVIDENCE)
    parser.add_argument('--source-hash')
    parser.add_argument('--report', type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args(argv)
    args.report.unlink(missing_ok=True)
    try:
        expected = args.source_hash or source_hash()
        summary = check(args.manifest, args.junit_evidence, args.pact_evidence, expected)
    except EvidenceError as error:
        print(f'Cobertura contractual bloqueada: {error}', file=sys.stderr)
        return 1
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    print(f'Cobertura contractual: {summary["covered"]}/{summary["total"]} ({summary["percentage"]:.1f} %), críticos={"sí" if summary["critical_passed"] else "no"}')
    return 0 if summary['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())

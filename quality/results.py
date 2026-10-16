"""A successful pytest process must also have executed its selected tests."""
from pathlib import Path
import xml.etree.ElementTree as ET


def require_executed(report: Path):
    try:
        suites=list(ET.parse(report).getroot().iter('testsuite'))
        counts={key:sum(int(s.get(key,'0')) for s in suites) for key in ('tests','failures','errors','skipped')}
    except (OSError,ET.ParseError,ValueError) as error:
        raise RuntimeError(f'Informe de pruebas inválido: {report.name}') from error
    if not counts['tests'] or any(counts[key] for key in ('failures','errors','skipped')):
        raise RuntimeError(f'Resultados incompletos en {report.name}: {counts}; no se aprueban pruebas omitidas')
    return counts

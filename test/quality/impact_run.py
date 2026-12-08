"""Execute the exact pytest nodes and service dependencies in a trusted impact plan."""
import sys
import xml.etree.ElementTree as ET

import run as qa
from results import require_executed


def execute(plan, verify_contracts=None):
    services = set(plan['services'])
    if not services:
        return
    # Existing up/down targets share this dedicated, disposable QA project.
    qa.run([sys.executable, str(qa.ROOT/'test/quality/run.py'), 'down'])
    try:
        image_path = 'directus-akeneo' if 'medusa' not in services else 'directus-medusa'
        qa.build_images(image_path)
        qa.start_services('impact', services, thema='thema-event' in plan['routes'])
        nodes = plan['scenarios']
        if nodes:
            report = qa.STATE/'reports/impact.xml'
            report.unlink(missing_ok=True)
            qa.compose('run', '--rm', '-T', '--no-deps', 'runner', *nodes,
                       '--integration-path', 'impact', '--impact-services', ','.join(sorted(services)),
                       '--junitxml', '.local-quality/reports/impact.xml')
            require_executed(report)
            actual = []
            for case in ET.parse(report).iter('testcase'):
                path = case.attrib['classname'].replace('.', '/') + '.py'
                actual.append('test/quality/' + path + '::' + case.attrib['name'])
            if sorted(actual) != sorted(nodes):
                raise RuntimeError(f'Casos distintos del plan: {actual!r} / {nodes!r}')
        if verify_contracts:
            verify_contracts()
    finally:
        qa.run([sys.executable, str(qa.ROOT/'test/quality/run.py'), 'down'])

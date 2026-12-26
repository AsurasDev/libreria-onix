"""Execute the exact pytest nodes and service dependencies in a trusted impact plan."""
import sys
import xml.etree.ElementTree as ET

import run as qa
from results import require_executed


def verify_cases(report, nodes):
    require_executed(report)
    actual = []
    for case in ET.parse(report).iter('testcase'):
        if any(case.find(tag) is not None for tag in ('skipped', 'error', 'failure')):
            raise RuntimeError('Resultados incompletos en ' + report.name)
        path = case.attrib['classname'].replace('.', '/') + '.py'
        actual.append('test/quality/' + path + '::' + case.attrib['name'])
    if sorted(actual) != sorted(nodes):
        raise RuntimeError(f'Casos distintos del plan: {actual!r} / {nodes!r}')


def execute(plan, verify_contracts=None):
    services = set(plan['services'])
    if not services:
        return
    # Existing up/down targets share this dedicated, disposable QA project.
    qa.run([sys.executable, str(qa.ROOT/'test/quality/run.py'), 'down'])
    try:
        image_path = 'directus-akeneo' if 'medusa' not in services else 'directus-medusa'
        qa.build_images(image_path)
        options = {'erp_inventory': True} if 'erp-inventory-event' in plan['routes'] else {}
        qa.start_services('impact', services, thema='thema-event' in plan['routes'],
                          native_akeneo='akeneo-medusa-event' in plan['routes'], **options)
        if {'inventory-events', 'erp-inventory-event'}.intersection(plan['routes']):
            # The local-stock scenarios require the same native prerequisites as
            # the explicit ERP/full suite. A failed prerequisite stops the gate.
            qa.compose('exec', '-T', '-u', 'frappe', '-w', '/home/frappe/frappe-bench',
                       'erpnext', 'bench', '--site', 'frontend', 'execute',
                       'bookstore_imports.local_inventory_integration_tests.run')
            for script in ('test-local-stock-guard.cjs', 'test-local-supply.cjs',
                           'test-inventory-source-recovery.cjs'):
                qa.compose('exec', '-T', 'medusa', 'npx', 'medusa', 'exec', '/quality/' + script)
        nodes = plan['scenarios']
        if nodes:
            report = qa.STATE/'reports/impact.xml'
            report.unlink(missing_ok=True)
            qa.compose('run', '--rm', '-T', '--no-deps', 'runner', *nodes,
                       '--integration-path', 'impact', '--impact-services', ','.join(sorted(services)),
                       '--junitxml', '.local-quality/reports/impact.xml')
            verify_cases(report, nodes)
        if verify_contracts:
            verify_contracts()
    finally:
        qa.run([sys.executable, str(qa.ROOT/'test/quality/run.py'), 'down'])

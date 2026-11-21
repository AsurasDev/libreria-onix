#!/usr/bin/env python3
"""Execute the component checks chosen by the trusted base policy."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def read_plan(base, head=None):
    command = [sys.executable, str(ROOT / '.agent-workflow/test_scope.py'),
               '--root', str(ROOT), '--base', base, '--trusted-base', '--plan']
    if head:
        command += ['--head', head]
    return json.loads(subprocess.check_output(command, cwd=ROOT, text=True))


def run_components(plan, install=False, target="verify-quick"):
    if plan['mode'] not in {'component', 'integration'} or not plan['components']:
        raise RuntimeError('A component-only plan is required')
    allowed = {
        'apps/libreria/frontends/literaria', 'apps/libreria/frontends/filosofica',
        'apps/libreria/frontends/segundazo', 'apps/libreria/backend',
        'apps/catalogo-libros', 'apps/integraciones/n8n', 'apps/inventario',
        'apps/enriquecimiento-editorial', 'apps/libreria/mercadopago', 'apps/monitoring',
    }
    for component in plan['components']:
        if component == 'test/quality' and plan['mode'] == 'component':
            subprocess.run([sys.executable, 'test/quality/run.py', 'unit'], cwd=ROOT, check=True)
            continue
        if component not in allowed:
            raise RuntimeError('Unrecognized component: ' + component)
        # The inventory adapter lives in the Frappe app directory.
        directory = component + '/bookstore_imports' if component == 'apps/inventario' else component
        for target in (['deps', target] if install else [target]):
            subprocess.run(['make', '-C', directory, target, 'REPO_ROOT=' + str(ROOT)],
                           cwd=ROOT, check=True)
    if plan['mode'] == 'integration':
        subprocess.run(['make', '-C', 'test/quality', target, 'REPO_ROOT=' + str(ROOT)],
                       cwd=ROOT, check=True)
    if plan['mode'] == 'component' and plan['pacts']:
        subprocess.run(['npm', 'ci', '--prefix', 'test/pact'], cwd=ROOT, check=True)
        subprocess.run(['node', 'test/pact/run.mjs', 'consumer', *plan['pacts']],
                       cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', default='origin/main')
    parser.add_argument('--head')
    parser.add_argument('--install', action='store_true')
    parser.add_argument('--target', choices=['verify-quick', 'verify-normal', 'verify-full'], default='verify-quick')
    args = parser.parse_args()
    run_components(read_plan(args.base, args.head), args.install, args.target)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        print('VERIFY_FAIL: selected-components: ' + str(error), file=sys.stderr)
        sys.exit(1)

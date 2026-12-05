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
    if plan['mode'] == 'blocked':
        raise RuntimeError('; '.join(plan['reasons']))
    if plan['mode'] == 'review-only':
        print("Cambio documental; pruebas de aplicación no aplicables")
        return
    from test_scope import COMPONENTS
    allowed = set(COMPONENTS.values())
    if plan['mode'] == 'full' and plan.get('base_policy') == 1 and 'version' not in plan:
        plan = {**plan, 'components': sorted(allowed)}  # v1 base: every component.
    elif plan['mode'] not in {'component', 'integration'}:
        raise RuntimeError('Unrecognized impact mode')
    if not plan['components'] or not set(plan['components']) <= allowed:
        raise RuntimeError('Unrecognized component in impact plan')
    directories = [c + '/bookstore_imports' if c == 'apps/inventario' else c for c in plan['components']]
    # npm installs in a shared workspace. Install backend pnpm dependencies last.
    directories.sort(key=lambda c: c == 'apps/libreria/backend')
    for directory in directories:
        if directory == 'apps/pim':
            continue  # Its adapter is the PHP coverage runner.
        if install:
            if directory == 'test/quality':
                subprocess.run([sys.executable, '-m', 'pip', 'install', '-r', 'test/quality/requirements.lock'], cwd=ROOT, check=True)
            else:
                subprocess.run(['make', '-C', directory, 'deps', 'REPO_ROOT='+str(ROOT)], cwd=ROOT, check=True)
        else:
            subprocess.run(['make', '-C', directory, target, 'REPO_ROOT='+str(ROOT)], cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', default='origin/main')
    parser.add_argument('--head')
    parser.add_argument('--install', action='store_true')
    parser.add_argument('--target', choices=['verify-quick', 'verify-normal'], default='verify-quick')
    args = parser.parse_args()
    run_components(read_plan(args.base, args.head), args.install, args.target)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        print('VERIFY_FAIL: selected-components: ' + str(error), file=sys.stderr)
        sys.exit(1)

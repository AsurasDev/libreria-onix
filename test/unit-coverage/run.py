"""Measure the existing local suites against owned source, with a per-app floor.

No service or production credential is used. A missing tool/report fails closed.
JSON and HTML remain available even when the coverage floor is not reached.
"""
import argparse
import hashlib
from datetime import datetime, timezone
import glob
import json
import os
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = ROOT / '.local-quality/coverage'
APPS = {
    'backend': ('apps/libreria/backend', 'jest', ['src/**/*.{ts,tsx,js}']),
    'literaria': ('apps/libreria/frontends/literaria', 'c8', ['src/**/*.{ts,tsx,js,mjs}']),
    'filosofica': ('apps/libreria/frontends/filosofica', 'c8', ['src/**/*.{ts,tsx,js,mjs}']),
    'segundazo': ('apps/libreria/frontends/segundazo', 'c8', ['src/**/*.{ts,tsx,js,mjs}']),
    'catalogo': ('apps/catalogo-libros', 'c8', ['server.mjs', 'src/**/*.mjs', 'scripts/**/*.mjs']),
    'mercadopago': ('apps/libreria/mercadopago', 'c8', ['src/**/*.ts', 'dist/**/*.js']),
    'n8n': ('apps/integraciones/n8n', 'c8', ['safe-start.mjs']),
    'monitoring': ('apps/monitoring', 'c8', ['agent/**/*.cjs', 'agent/**/*.js']),
    'inventario': ('apps/inventario/bookstore_imports', 'python', ['bookstore_imports', '../scripts']),
    'enriquecimiento': ('apps/enriquecimiento-editorial', 'python', ['enrichment']),
    'gate': ('.', 'python', ['test/quality', '.agent-workflow', 'test/unit-coverage']),
    'pim': ('apps/pim', 'php', ['src/Onix']),
}


def execute(command, cwd, env, log):
    result = subprocess.run(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        raise RuntimeError(f'command exited {result.returncode}: {command}')


def measure(name, output):
    path, tool, sources = APPS[name]
    cwd = ROOT / path
    directory = output / name
    directory.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    with (directory / 'tests.log').open('w') as log:
        if tool == 'jest':
            env['TEST_TYPE'] = 'unit'
            env['NODE_OPTIONS'] = '--experimental-vm-modules'
            execute([str(cwd / 'node_modules/.bin/jest'), '--runInBand', '--forceExit', '--coverage',
                     '--collectCoverageFrom=' + sources[0], '--collectCoverageFrom=!src/**/__tests__/**',
                     '--collectCoverageFrom=!src/**/*.d.ts', '--coverageReporters=json-summary',
                     '--coverageReporters=json', '--coverageReporters=html', '--coverageReporters=text-summary',
                     '--coverageDirectory=' + str(directory)], cwd, env, log)
        elif tool == 'c8':
            if name == 'mercadopago':
                execute(['npm', 'run', 'build'], cwd, env, log)
            if name == 'monitoring':
                execute(['npm', 'run', 'build'], cwd / 'agent', env, log)
            exclusions = ['**/node_modules/**', '**/*.d.ts', '**/tests/**', '**/test/**', '**/__tests__/**',
                          '**/*.generated.mjs', 'agent/build.cjs']
            config = {
                'all': True, 'src': ['.'], 'include': sources, 'exclude': exclusions,
                'exclude-after-remap': True,
                'extension': ['.js', '.mjs', '.cjs', '.ts', '.tsx'],
                'reporter': ['json-summary', 'json', 'html', 'lcov', 'text-summary'],
                'reports-dir': str(directory), 'temp-directory': str(directory / 'raw'),
            }
            if name == 'monitoring':
                config['include'] = ['agent/*.cjs', 'agent/*.js']
            config_path = directory / 'c8.json'
            config_path.write_text(json.dumps(config, indent=2))
            tests = sorted(glob.glob(str(cwd / ('tests/unit/*.test.*js' if name == 'monitoring'
                                                else 'tests/unit/*.test.cjs' if name == 'mercadopago'
                                                else 'tests/unit/*.test.mjs'))))
            if not tests:
                raise RuntimeError('no unit test files discovered')
            execute([str(ROOT / 'test/unit-coverage/node_modules/.bin/c8'), '--config', str(config_path),
                     'node', '--experimental-vm-modules', '--test', *tests], cwd, env, log)
        elif tool == 'php':
            image = 'libreria-quality-pim-unit:local'
            execute(['docker', 'build', '--platform', 'linux/amd64', '--target', 'unit-test',
                     '-t', image, '.'], cwd, env, log)
            execute(['docker', 'run', '--rm', '--platform', 'linux/amd64',
                     '--network', 'none', '--mount', f'type=bind,src={directory.resolve()},target=/coverage',
                     image, 'php', 'vendor/bin/phpunit', '--coverage-clover', '/coverage/coverage.xml',
                     '--coverage-html', '/coverage/html'], cwd, env, log)
        else:
            python = str(cwd / '.venv/bin/python') if (cwd / '.venv/bin/python').exists() else sys.executable
            env['COVERAGE_FILE'] = str(directory / '.coverage')
            env['PYTHONPATH'] = str(cwd) + os.pathsep + (str((cwd / '../scripts').resolve()) + os.pathsep if name == 'inventario' else '') + env.get('PYTHONPATH', '')
            command = [python, '-m', 'coverage']
            options = ['--branch', '--source=' + ','.join(sources),
                       '--omit=*/tests/*,*/test_*.py,*/integration_tests.py,*_integration_tests.py']
            tests = ['-m', 'unittest', 'discover', '-s', 'tests/unit']
            if name == 'gate':
                tests = ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', '-c',
                         'test/quality/pytest.ini', 'test/quality/tests/unit']
            execute(command + ['run', *options, *tests], cwd, env, log)
            if name == 'inventario':
                execute(command + ['run', '--append', *options, '-m', 'unittest', 'discover',
                                   '-s', '../scripts/tests/unit', '-p', 'test_*.py'], cwd, env, log)
            execute(command + ['json', '-o', str(directory / 'coverage.json')], cwd, env, log)
            execute(command + ['html', '-d', str(directory)], cwd, env, log)
    if tool == 'php':
        metrics = ET.parse(directory / 'coverage.xml').getroot().find('./project/metrics')
        if metrics is None:
            raise RuntimeError('PHP coverage report has no project metrics')
        lines = {'total': int(metrics.get('statements', '0')),
                 'covered': int(metrics.get('coveredstatements', '0'))}
        branches = {'total': int(metrics.get('conditionals', '0')),
                    'covered': int(metrics.get('coveredconditionals', '0'))}
        data = None
    else:
        report = directory / ('coverage.json' if tool == 'python' else 'coverage-summary.json')
        data = json.loads(report.read_text())
    if tool == 'python':
        total = data['totals']
        lines = {'total': total['num_statements'], 'covered': total['covered_lines']}
        branches = {'total': total['num_branches'], 'covered': total['covered_branches']}
    elif tool != 'php':
        lines, branches = data['total']['lines'], data['total']['branches']
    if not lines['total']:
        raise RuntimeError('empty coverage denominator')
    return {'app': name, 'source': sources, 'lines': lines, 'branches': branches,
            'line_percent': round(100 * lines['covered'] / lines['total'], 2),
            'html': str((directory / ('html/index.html' if tool == 'php' else 'index.html')).relative_to(output))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apps', nargs='*', metavar='APP')
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--minimum', type=float, default=90)
    args = parser.parse_args()
    unknown = set(args.apps) - set(APPS)
    if unknown:
        parser.error('unknown app(s): ' + ', '.join(sorted(unknown)))
    if not 0 <= args.minimum <= 100:
        parser.error('--minimum must be between 0 and 100')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    rows = []
    for app in args.apps or APPS:
        # A previous report is never accepted as evidence for a failed command.
        try:
            row = measure(app, output)
            row['status'] = 'passed' if 100 * row['lines']['covered'] / row['lines']['total'] >= args.minimum else 'below-minimum'
        except (OSError, ValueError, KeyError, RuntimeError) as error:
            row = {'app': app, 'status': 'error', 'error': str(error)}
        rows.append(row)
        print(json.dumps(row), flush=True)
    result = {'measured_at': datetime.now(timezone.utc).isoformat(),
              'worktree_dirty': bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True).strip()),
              'tracked_patch_sha256': hashlib.sha256(subprocess.check_output(['git', 'diff', '--binary', 'HEAD'], cwd=ROOT)).hexdigest(),
              'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
              'minimum': args.minimum, 'results': rows,
              'scope': 'owned source only; upstream dependencies excluded'}
    (output / 'summary.json').write_text(json.dumps(result, indent=2) + '\n')
    table = ['| App | Lines | Result |', '|---|---:|---|']
    table += [f'| {row["app"]} | {str(row["line_percent"]) + "%" if "line_percent" in row else "N/D"} | {row["status"]} |' for row in rows]
    summary = '\n'.join(table) + '\n'
    (output / 'summary.md').write_text(summary)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as stream:
            stream.write(summary)
    return int(any(row['status'] != 'passed' for row in rows))


if __name__ == '__main__':
    sys.exit(main())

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
STOREFRONT_APPS = {'literaria', 'filosofica', 'segundazo'}
PIM_BRANCH_REASON = ('Clover/Xdebug reported conditionals=0; branch coverage is N/D '
                     'until PHPUnit exposes a reproducible branch denominator')


def execute(command, cwd, env, log):
    result = subprocess.run(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        raise RuntimeError(f'command exited {result.returncode}: {command}')


def coverage_dimension(counts, name, unavailable_reason=None):
    """Return raw counters plus an honest percentage for one dimension.

    Coverage formats disagree on the value of an empty denominator.  In
    particular, Istanbul may render it as 100 while Clover can emit zero
    conditionals even for branching PHP code.  Neither is evidence of covered
    branches, so an empty denominator is observable but not a percentage.
    """
    total = int(counts.get('total', 0))
    covered = int(counts.get('covered', 0))
    if total < 0 or covered < 0 or covered > total:
        raise RuntimeError(f'invalid {name} coverage counters: {covered}/{total}')
    raw = {'total': total, 'covered': covered}
    if not total:
        reason = unavailable_reason or f'{name} coverage report has no denominator'
        return raw, None, {'status': 'unavailable', 'reason': reason}
    return raw, round(100 * covered / total, 2), {'status': 'measured'}


def validate_source_map_report(name, data):
    """Reject compiled Mercado Pago files that survived source-map remapping.

    The measurement includes both TypeScript sources and built JavaScript so c8
    can observe the executed bundle, but exclude-after-remap must collapse the
    result onto src.  Keeping dist entries would count the same owned function
    twice and make both line and function denominators unreliable.
    """
    if name != 'mercadopago':
        return
    reported = [str(path).replace('\\', '/') for path in data if path != 'total']
    compiled = [path for path in reported if '/dist/' in f'/{path.lstrip("/")}/']
    if compiled:
        raise RuntimeError('Mercado Pago coverage retained dist after source-map remapping: '
                           + ', '.join(sorted(compiled)))


def measure(name, output):
    path, tool, sources = APPS[name]
    cwd = ROOT / path
    directory = output / name
    directory.mkdir(parents=True, exist_ok=True)
    # A command that exits zero without producing its report must not inherit
    # counters from an earlier run.
    for artifact in ('coverage-summary.json', 'coverage.json', 'coverage.xml',
                     'function-inventory.json', 'function-coverage.json'):
        (directory / artifact).unlink(missing_ok=True)
    for artifact in (directory / 'raw').glob('*.json'):
        artifact.unlink()
    for artifact in directory.glob('function-calls-*.json'):
        artifact.unlink()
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
            if name in STOREFRONT_APPS:
                execute([
                    'node', str(ROOT / 'test/unit-coverage/storefront_loader_guard.mjs'),
                    str(cwd / 'tests/support/load.mjs'),
                    str(ROOT / 'test/unit-coverage/fixtures/storefront-loader-branch.ts'),
                ], cwd, env, log)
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
            node_test = ['node', '--experimental-vm-modules', '--test']
            if name in STOREFRONT_APPS:
                # Each storefront test file runs in an isolated process and
                # several files exercise timers/global shims. Serial execution
                # preserves the full selection while making V8 ranges stable.
                node_test.append('--test-concurrency=1')
            execute([str(ROOT / 'test/unit-coverage/node_modules/.bin/c8'), '--config', str(config_path),
                     *node_test, *tests], cwd, env, log)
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
            function_tool = ROOT / 'test/unit-coverage/python_functions.py'
            inventory = directory / 'function-inventory.json'
            calls = [directory / 'function-calls-1.json']
            function_report = directory / 'function-coverage.json'
            env['COVERAGE_FILE'] = str(directory / '.coverage')
            env['PYTHONPATH'] = str(cwd) + os.pathsep + (str((cwd / '../scripts').resolve()) + os.pathsep if name == 'inventario' else '') + env.get('PYTHONPATH', '')
            command = [python, '-m', 'coverage']
            options = ['--branch', '--source=' + ','.join(sources),
                       '--omit=*/tests/*,*/test_*.py,*/integration_tests.py,*_integration_tests.py']
            tests = ['-m', 'unittest', 'discover', '-s', 'tests/unit']
            if name == 'gate':
                tests = ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', '-c',
                         'test/quality/pytest.ini', 'test/quality/tests/unit']
            execute([python, str(function_tool), 'inventory', '--root', str(cwd),
                     '--output', str(inventory), *sources], cwd, env, log)
            module, module_args = tests[1], tests[2:]
            execute(command + ['run', *options, str(function_tool), 'profile',
                                '--inventory', str(inventory), '--output', str(calls[0]),
                                '--module', module, '--', *module_args], cwd, env, log)
            if name == 'inventario':
                calls.append(directory / 'function-calls-2.json')
                execute(command + ['run', '--append', *options, str(function_tool), 'profile',
                                   '--inventory', str(inventory), '--output', str(calls[1]),
                                   '--module', 'unittest', '--', 'discover',
                                   '-s', '../scripts/tests/unit', '-p', 'test_*.py'], cwd, env, log)
            execute(command + ['json', '-o', str(directory / 'coverage.json')], cwd, env, log)
            execute(command + ['html', '-d', str(directory)], cwd, env, log)
            execute([python, str(function_tool), 'combine', '--inventory', str(inventory),
                     '--output', str(function_report), *map(str, calls)], cwd, env, log)
    if tool == 'php':
        metrics = ET.parse(directory / 'coverage.xml').getroot().find('./project/metrics')
        if metrics is None:
            raise RuntimeError('PHP coverage report has no project metrics')
        lines = {'total': int(metrics.get('statements', '0')),
                 'covered': int(metrics.get('coveredstatements', '0'))}
        branches = {'total': int(metrics.get('conditionals', '0')),
                    'covered': int(metrics.get('coveredconditionals', '0'))}
        functions = {'total': int(metrics.get('methods', '0')),
                     'covered': int(metrics.get('coveredmethods', '0'))}
        data = None
    else:
        report = directory / ('coverage.json' if tool == 'python' else 'coverage-summary.json')
        data = json.loads(report.read_text())
    if tool == 'python':
        total = data['totals']
        lines = {'total': total['num_statements'], 'covered': total['covered_lines']}
        branches = {'total': total['num_branches'], 'covered': total['covered_branches']}
        function_data = json.loads((directory / 'function-coverage.json').read_text())
        functions = {'total': function_data['total'], 'covered': function_data['covered']}
    elif tool != 'php':
        validate_source_map_report(name, data)
        lines, branches = data['total']['lines'], data['total']['branches']
        functions = data['total'].get('functions', {})
    lines, line_percent, line_observation = coverage_dimension(lines, 'line')
    if line_observation['status'] != 'measured':
        raise RuntimeError('empty coverage denominator')
    branches, branch_percent, branch_observation = coverage_dimension(
        branches, 'branch', PIM_BRANCH_REASON if tool == 'php' else None)
    functions, function_percent, function_observation = coverage_dimension(
        functions, 'function')
    return {'app': name, 'source': sources, 'lines': lines, 'branches': branches,
            'functions': functions,
            'line_percent': line_percent, 'branch_percent': branch_percent,
            'branch_observation': branch_observation,
            'function_percent': function_percent,
            'function_observation': function_observation,
            'html': str((directory / ('html/index.html' if tool == 'php' else 'index.html')).relative_to(output))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apps', nargs='*', metavar='APP')
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--minimum', type=float, default=90)
    parser.add_argument('--branch-minimum', type=float, default=90)
    args = parser.parse_args()
    unknown = set(args.apps) - set(APPS)
    if unknown:
        parser.error('unknown app(s): ' + ', '.join(sorted(unknown)))
    if not 0 <= args.minimum <= 100:
        parser.error('--minimum must be between 0 and 100')
    if not 0 <= args.branch_minimum <= 100:
        parser.error('--branch-minimum must be between 0 and 100')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    rows = []
    for app in args.apps or APPS:
        # A previous report is never accepted as evidence for a failed command.
        try:
            row = measure(app, output)
            lines_pass = (row['lines']['total'] > 0
                          and row['lines']['covered'] * 100 >= args.minimum * row['lines']['total'])
            functions_pass = (row['functions']['total'] > 0
                              and row['functions']['covered'] * 100
                              >= args.minimum * row['functions']['total'])
            branches_pass = (
                row['branches']['total'] > 0
                and row['branches']['covered'] * 100
                >= args.branch_minimum * row['branches']['total']
            )
            pim_branches_unavailable = (
                app == 'pim'
                and row['branches'] == {'total': 0, 'covered': 0}
                and row['branch_percent'] is None
                and row['branch_observation'] == {
                    'status': 'unavailable', 'reason': PIM_BRANCH_REASON,
                }
            )
            row['status'] = ('passed' if lines_pass and functions_pass
                             and (branches_pass or pim_branches_unavailable)
                             else 'below-minimum')
        except (OSError, ValueError, KeyError, RuntimeError) as error:
            row = {'app': app, 'status': 'error', 'error': str(error)}
        rows.append(row)
        print(json.dumps(row), flush=True)
    result = {'measured_at': datetime.now(timezone.utc).isoformat(),
              'worktree_dirty': bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True).strip()),
              'tracked_patch_sha256': hashlib.sha256(subprocess.check_output(['git', 'diff', '--binary', 'HEAD'], cwd=ROOT)).hexdigest(),
              'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
              'minimum': args.minimum, 'branch_minimum': args.branch_minimum,
              'function_minimum': args.minimum,
              'results': rows,
              'scope': 'owned source only; upstream dependencies excluded'}
    (output / 'summary.json').write_text(json.dumps(result, indent=2) + '\n')
    table = ['| App | Lines | Branches | Functions | Coverage gate |',
             '|---|---:|---:|---:|---|']
    table += [
        f'| {row["app"]} | '
        f'{str(row["line_percent"]) + "%" if "line_percent" in row else "N/D"} | '
        f'{str(row["branch_percent"]) + "%" if row.get("branch_percent") is not None else "N/D"} | '
        f'{str(row["function_percent"]) + "%" if row.get("function_percent") is not None else "N/D"} | '
        f'{row["status"]} |'
        for row in rows
    ]
    unavailable = [
        f'- {row["app"]}: {row["branch_observation"]["reason"]}'
        for row in rows
        if row.get('branch_observation', {}).get('status') == 'unavailable'
    ]
    summary = '\n'.join(table) + '\n'
    if unavailable:
        summary += '\nBranch coverage unavailable:\n' + '\n'.join(unavailable) + '\n'
    unavailable_functions = [
        f'- {row["app"]}: {row["function_observation"]["reason"]}'
        for row in rows
        if row.get('function_observation', {}).get('status') == 'unavailable'
    ]
    if unavailable_functions:
        summary += '\nFunction coverage unavailable:\n' + '\n'.join(unavailable_functions) + '\n'
    (output / 'summary.md').write_text(summary)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as stream:
            stream.write(summary)
    return int(any(row['status'] != 'passed' for row in rows))


if __name__ == '__main__':
    sys.exit(main())

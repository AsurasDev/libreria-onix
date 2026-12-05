"""Run each selected app's checks against its mutants and report the ones that survive."""
import argparse
from dataclasses import asdict
import importlib.util
import json
import shutil
import time

from . import PACKAGE, ROOT, STATE
from .operators import candidates, catalog_mutants, sample
from .sandbox import apply, create_worktree, git, link_dependencies, remove_worktree, run_checks

EXCLUDED_APPS = {'pim'}  # PHP, outside the verify-* contract.


def components(root=ROOT):
    spec = importlib.util.spec_from_file_location('test_scope', root / '.agent-workflow/test_scope.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return {name: path for name, path in module.COMPONENTS.items() if name not in EXCLUDED_APPS}


def resolve_apps(requested, available):
    if not requested:
        return sorted(available)
    names = []
    for name in requested:
        for part in name.replace(',', ' ').split():
            if part not in available:
                raise ValueError('App desconocida: ' + part + '. Disponibles: ' + ', '.join(sorted(available)))
            if part not in names:
                names.append(part)
    return names


def adapter_directory(component):
    # The inventory adapter lives in the Frappe app directory.
    return component + '/bookstore_imports' if component == 'apps/inventario' else component


def evaluate_app(sandbox, app, component, count, seed, timeout, logs, exclude=(PACKAGE,), catalog=None):
    directory = adapter_directory(component)
    result = {'component': component, 'directory': directory, 'mutants': []}
    try:
        domain = catalog_mutants(sandbox, app, directory, **({} if catalog is None else {'catalog': catalog}))
    except ValueError as error:
        result.update(status='env', reason=str(error))
        return result
    baseline = run_checks(sandbox, directory, logs / (app + '-base.log'), timeout)
    if baseline != 'passed':
        result.update(status='env', reason='Los checks sin mutar no pasan (' + baseline + ')')
        return result
    chosen = domain + sample(candidates(sandbox, app, directory, exclude), count, seed, app)
    if not chosen:
        result.update(status='env', reason='No hay operadores que mutar en el código de la app')
        return result
    for index, mutant in enumerate(chosen, 1):
        original = apply(sandbox, mutant)
        try:
            outcome = run_checks(sandbox, directory, logs / '{}-{}.log'.format(app, index), timeout)
        finally:
            (sandbox / mutant.path).write_bytes(original)
        mutant.status = 'survived' if outcome == 'passed' else 'killed'
        result['mutants'].append(asdict(mutant))
        print('  {} {}:{} {}'.format('detectado ' if mutant.status == 'killed' else 'SOBREVIVE ',
                                     mutant.path, mutant.line, mutant.operator), flush=True)
    killed = sum(1 for mutant in result['mutants'] if mutant['status'] == 'killed')
    result.update(status='measured', killed=killed, total=len(chosen), domain=len(domain),
                  score=round(100 * killed / len(chosen), 1))
    return result


def summarize(report, minimum):
    lines, failing, unverified = [], [], []
    for app, result in report['apps'].items():
        if result['status'] != 'measured':
            unverified.append(app)
            lines.append('{:<12} no verificado: {}'.format(app, result['reason']))
            continue
        lines.append('{:<12} {}/{} detectados ({} %)'.format(app, result['killed'], result['total'], result['score']))
        for mutant in result['mutants']:
            if mutant['status'] == 'survived':
                lines.append('    sobrevive {}:{} [{}]{}\n      - {}\n      + {}'.format(
                    mutant['path'], mutant['line'], mutant['operator'],
                    ' ' + mutant['why'] if mutant.get('why') else '',
                    mutant['original'].strip(), mutant['mutated'].strip()))
        if result['score'] < minimum:
            failing.append(app)
    return lines, failing, unverified


def main(argv=None):
    parser = argparse.ArgumentParser(description='Daña las apps elegidas y exige que sus checks lo detecten.')
    parser.add_argument('--apps', nargs='*', default=[], help='Apps a validar; vacío = todas')
    parser.add_argument('--mutants', type=int, default=5, help='Mutantes genéricos por app (el catálogo va aparte)')
    parser.add_argument('--seed', default='1', help='Semilla de la selección')
    parser.add_argument('--min-score', type=float, default=100.0, help='Porcentaje mínimo de mutantes detectados')
    parser.add_argument('--timeout', type=int, default=900, help='Segundos por ejecución de checks')
    parser.add_argument('--list', action='store_true', help='Lista las apps disponibles')
    args = parser.parse_args(argv)
    available = components()
    if args.list:
        for name in sorted(available):
            print('{:<12} {}'.format(name, available[name]))
        return 0
    if args.mutants < 0:
        raise ValueError('--mutants no puede ser negativo')
    apps = resolve_apps(args.apps, available)
    if git(ROOT, 'status', '--porcelain', '--untracked-files=no').strip():
        print('Aviso: se mutan los commits de HEAD; los cambios sin guardar no se incluyen.')
    sandbox, logs = STATE / 'worktree', STATE / 'logs'
    shutil.rmtree(logs, ignore_errors=True)
    report = {'head': git(ROOT, 'rev-parse', 'HEAD').strip(), 'seed': args.seed,
              'mutants_per_app': args.mutants, 'min_score': args.min_score, 'apps': {}}
    start = time.monotonic()
    create_worktree(ROOT, sandbox)
    try:
        report['linked_dependencies'] = link_dependencies(ROOT, sandbox)
        for app in apps:
            print('== ' + app, flush=True)
            report['apps'][app] = evaluate_app(sandbox, app, available[app], args.mutants, args.seed,
                                               args.timeout, logs)
    finally:
        remove_worktree(ROOT, sandbox)
    report['seconds'] = round(time.monotonic() - start, 1)
    STATE.mkdir(parents=True, exist_ok=True)
    (STATE / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False))
    lines, failing, unverified = summarize(report, args.min_score)
    print('\n'.join(['', 'Resultado de mutación (HEAD ' + report['head'][:7] + ')', *lines,
                     'Informe: ' + str(STATE / 'report.json'), 'Logs: ' + str(logs)]))
    if unverified:
        print('VERIFY_ENV: harness-mutation: ' + ', '.join(unverified))
    if failing:
        print('VERIFY_FAIL: harness-mutation: ' + ', '.join(failing))
        return 1
    return 2 if unverified else 0

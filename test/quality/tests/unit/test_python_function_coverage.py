"""Focused contracts for static Python callable inventory and call profiling."""
import importlib.util
import json
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[4]
SPEC = importlib.util.spec_from_file_location(
    'python_functions', ROOT / 'test/unit-coverage/python_functions.py')
functions = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(functions)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def inventory(tmp_path, sources=('owned',)):
    data = functions.build_inventory(tmp_path, sources)
    target = tmp_path / 'inventory.json'
    functions.write_json(target, data)
    return data, target


def test_static_inventory_includes_explicit_callable_kinds_and_unimported_modules(tmp_path):
    write(tmp_path / 'owned/sample.py', '''
def decorate(fn):
    def wrapper(*args, **kwargs):
        return fn(*args, **kwargs)
    return wrapper

@decorate
def decorated(value):
    return value

class Worker:
    def method(self):
        return 1

    async def async_method(self):
        return 2

def outer():
    def nested():
        return 3
    return nested()

same_line = (lambda: 1, lambda: 2)

def comprehension():
    return [(lambda: value)() for value in range(2)]
''')
    write(tmp_path / 'owned/never_imported.py', 'def untouched():\n    return False\n')
    data, _ = inventory(tmp_path)
    names = [item['name'] for item in data['callables']]

    assert {'decorate', 'wrapper', 'decorated', 'method', 'async_method',
            'outer', 'nested', 'comprehension', 'untouched'} <= set(names)
    assert names.count('<lambda>') == 3
    assert not (functions.IMPLICIT_CODE_NAMES & set(names))
    assert 'Worker' not in names  # A class body is not a callable invocation.
    lambdas = [item['id'] for item in data['callables'] if item['name'] == '<lambda>']
    assert len(lambdas) == len(set(lambdas)) == 3


def test_profiler_matches_methods_decorators_async_nested_lambdas_and_threads(
        tmp_path, monkeypatch):
    write(tmp_path / 'owned/__init__.py', '')
    write(tmp_path / 'owned/sample.py', '''
import asyncio

def decorate(fn):
    def wrapper(*args, **kwargs):
        return fn(*args, **kwargs)
    return wrapper

@decorate
def decorated():
    return True

class Worker:
    def method(self):
        return 1
    async def async_method(self):
        return 2

def outer():
    def nested():
        return 3
    return nested()

chosen = lambda: 4
# This runtime-generated wrapper has no owned static code identity.
generated_wrapper = eval(compile('lambda: 7', '<generated-wrapper>', 'eval'))
def threaded():
    return 5
def never_called():
    return 6
''')
    write(tmp_path / 'exercise.py', '''
import asyncio
import threading
from owned import sample
sample.decorated()
worker = sample.Worker()
worker.method()
asyncio.run(worker.async_method())
sample.outer()
sample.chosen()
sample.generated_wrapper()
thread = threading.Thread(target=sample.threaded)
thread.start()
thread.join()
''')
    data, inventory_path = inventory(tmp_path)
    calls = tmp_path / 'calls.json'
    monkeypatch.chdir(tmp_path)
    monkeypatch.syspath_prepend(str(tmp_path))

    assert functions.profile_module(inventory_path, calls, 'exercise', []) == 0
    combined = functions.combine(inventory_path, [calls])
    by_name = {}
    for item in combined['callables']:
        by_name.setdefault(item['name'], []).append(item['covered'])

    for name in ('decorate', 'wrapper', 'decorated', 'method', 'async_method',
                 'outer', 'nested', '<lambda>', 'threaded'):
        assert any(by_name[name]), name
    assert len(by_name['<lambda>']) == 1
    assert by_name['never_called'] == [False]


def test_unimported_module_stays_in_denominator_and_multiple_runs_are_unioned(
        tmp_path, monkeypatch):
    write(tmp_path / 'multi_owned/__init__.py', '')
    write(tmp_path / 'multi_owned/first.py', 'def first():\n    return 1\n')
    write(tmp_path / 'multi_owned/second.py', 'def second():\n    return 2\n')
    write(tmp_path / 'multi_owned/unseen.py', 'def unseen():\n    return 3\n')
    write(tmp_path / 'run_first.py', 'from multi_owned.first import first\nfirst()\n')
    write(tmp_path / 'run_second.py', 'from multi_owned.second import second\nsecond()\n')
    _, inventory_path = inventory(tmp_path, ('multi_owned',))
    first_calls, second_calls = tmp_path / 'first.json', tmp_path / 'second.json'
    monkeypatch.chdir(tmp_path)
    monkeypatch.syspath_prepend(str(tmp_path))

    assert functions.profile_module(inventory_path, first_calls, 'run_first', []) == 0
    assert functions.profile_module(inventory_path, second_calls, 'run_second', []) == 0
    combined = functions.combine(inventory_path, [first_calls, second_calls])

    assert combined['total'] == 3
    assert combined['covered'] == 2
    unseen = next(item for item in combined['callables'] if item['name'] == 'unseen')
    assert unseen['covered'] is False


def test_test_files_generated_directories_and_implicit_comprehensions_are_excluded(tmp_path):
    write(tmp_path / 'owned/product.py', '''
def explicit():
    return [value for value in range(2)]
''')
    write(tmp_path / 'owned/tests/test_product.py', 'def test_only():\n    pass\n')
    write(tmp_path / 'owned/test_helper.py', 'def test_only():\n    pass\n')
    write(tmp_path / 'owned/__pycache__/generated.py', 'def generated():\n    pass\n')
    data, _ = inventory(tmp_path)
    assert [item['name'] for item in data['callables']] == ['explicit']


def test_combine_rejects_stale_or_foreign_call_reports(tmp_path):
    write(tmp_path / 'owned/product.py', 'def explicit():\n    return True\n')
    _, inventory_path = inventory(tmp_path)
    calls = tmp_path / 'calls.json'
    functions.write_json(calls, {
        'version': functions.FORMAT_VERSION,
        'inventory_sha256': 'stale',
        'called': [],
    })
    with pytest.raises(RuntimeError, match='does not match inventory'):
        functions.combine(inventory_path, [calls])


def test_combine_rejects_unknown_ids_even_with_a_valid_inventory_digest(tmp_path):
    write(tmp_path / 'owned/product.py', 'def explicit():\n    return True\n')
    _, inventory_path = inventory(tmp_path)
    calls = tmp_path / 'calls.json'
    functions.write_json(calls, {
        'version': functions.FORMAT_VERSION,
        'inventory_sha256': functions.inventory_digest(inventory_path),
        'called': ['unknown-callable-id'],
    })

    with pytest.raises(RuntimeError, match='contains unknown identities'):
        functions.combine(inventory_path, [calls])


def test_empty_inventory_emits_honest_zero_denominator(tmp_path):
    (tmp_path / 'owned').mkdir()
    _, inventory_path = inventory(tmp_path)
    calls = tmp_path / 'calls.json'
    functions.write_json(calls, {
        'version': functions.FORMAT_VERSION,
        'inventory_sha256': functions.inventory_digest(inventory_path),
        'called': [],
    })
    combined = functions.combine(inventory_path, [calls])
    assert combined['total'] == 0
    assert combined['covered'] == 0
    assert combined['callables'] == []


def test_constant_fingerprints_cover_structured_and_opaque_values():
    assert functions.normalized_constant((1, None))['tuple']
    assert functions.normalized_constant(frozenset({1, 2}))['frozenset']
    assert functions.normalized_constant(Ellipsis) == {'special': 'Ellipsis'}
    assert functions.normalized_constant(object()) == {'type': 'object'}


def test_inventory_rejects_duplicate_static_identities(tmp_path, monkeypatch):
    source = tmp_path / 'owned.py'
    source.write_text('value = 1\n')
    record = {'id': 'same', 'path': 'owned.py', 'line': 1,
              'name': 'callable', 'fingerprint': 'fingerprint'}
    monkeypatch.setattr(functions, 'source_files', lambda root, sources: [source])
    monkeypatch.setattr(functions, 'walk_code', lambda code, path, root: [record, record.copy()])
    with pytest.raises(RuntimeError, match='duplicate Python callable'):
        functions.build_inventory(tmp_path, ['owned.py'])


def test_profiler_returns_non_integer_system_exit_and_cli_dispatches(tmp_path, monkeypatch):
    write(tmp_path / 'owned/__init__.py', '')
    write(tmp_path / 'owned/product.py', 'def value():\n    return 1\n')
    write(tmp_path / 'exit_bad.py', 'raise SystemExit("bad")\n')
    _, inventory_path = inventory(tmp_path)
    calls = tmp_path / 'calls.json'
    monkeypatch.chdir(tmp_path)
    monkeypatch.syspath_prepend(str(tmp_path))
    assert functions.profile_module(inventory_path, calls, 'exit_bad', []) == 1

    output = tmp_path / 'output.json'
    monkeypatch.setattr(functions, 'build_inventory', lambda root, sources: {'inventory': list(sources)})
    assert functions.main(['inventory', '--root', str(tmp_path), '--output', str(output), 'owned']) == 0
    assert json.loads(output.read_text()) == {'inventory': ['owned']}
    monkeypatch.setattr(functions, 'profile_module', lambda *args: 7)
    assert functions.main(['profile', '--inventory', str(inventory_path), '--output', str(output),
                           '--module', 'sample', '--', 'one']) == 7
    monkeypatch.setattr(functions, 'combine', lambda *args: {'combined': True})
    assert functions.main(['combine', '--inventory', str(inventory_path), '--output', str(output),
                           str(calls)]) == 0
    assert json.loads(output.read_text()) == {'combined': True}

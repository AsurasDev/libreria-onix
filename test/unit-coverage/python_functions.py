"""Inventory and profile owned Python callables without importing source modules."""
import argparse
import hashlib
import inspect
import json
import os
from pathlib import Path
import runpy
import sys
import threading
import tokenize
from types import CodeType


FORMAT_VERSION = 1
IMPLICIT_CODE_NAMES = {'<listcomp>', '<setcomp>', '<dictcomp>', '<genexpr>'}
EXCLUDED_DIRECTORIES = {'__pycache__', '.git', '.local-quality', '.venv', 'node_modules'}


def normalized_constant(value):
    """Return a JSON-safe representation used only to distinguish code objects."""
    if isinstance(value, CodeType):
        return {'code': code_fingerprint(value)}
    if isinstance(value, tuple):
        return {'tuple': [normalized_constant(item) for item in value]}
    if isinstance(value, frozenset):
        items = [normalized_constant(item) for item in value]
        return {'frozenset': sorted(items, key=lambda item: json.dumps(item, sort_keys=True))}
    if value is Ellipsis:
        return {'special': 'Ellipsis'}
    if value is None or isinstance(value, (bool, int, float, complex, str, bytes)):
        return {'type': type(value).__name__, 'repr': repr(value)}
    return {'type': type(value).__name__}


def code_fingerprint(code):
    """Identify same-line lambdas and similarly named nested functions stably."""
    payload = {
        'bytecode': code.co_code.hex(),
        'argcount': code.co_argcount,
        'posonlyargcount': getattr(code, 'co_posonlyargcount', 0),
        'kwonlyargcount': code.co_kwonlyargcount,
        'flags': code.co_flags,
        'names': list(code.co_names),
        'varnames': list(code.co_varnames),
        'constants': [normalized_constant(value) for value in code.co_consts],
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()
    return hashlib.sha256(encoded).hexdigest()


def is_test_file(path):
    return ('tests' in path.parts or path.name.startswith('test_') or
            path.name == 'integration_tests.py' or path.name.endswith('_integration_tests.py'))


def source_files(root, sources):
    """Expand coverage.py-style source roots without importing their modules."""
    found = set()
    for source in sources:
        candidate = (root / source).resolve()
        paths = [candidate] if candidate.is_file() else candidate.rglob('*.py') if candidate.is_dir() else []
        for path in paths:
            relative_parts = path.relative_to(candidate if candidate.is_dir() else path.parent).parts
            if any(part in EXCLUDED_DIRECTORIES for part in relative_parts):
                continue
            if not is_test_file(path):
                found.add(path.resolve())
    return sorted(found, key=lambda path: path.as_posix())


def relative_path(path, root):
    return Path(os.path.relpath(path, root)).as_posix()


def callable_record(code, path, root):
    fingerprint = code_fingerprint(code)
    record = {
        'path': relative_path(path, root),
        'line': code.co_firstlineno,
        'name': code.co_name,
        'fingerprint': fingerprint,
    }
    identity = json.dumps(record, sort_keys=True, separators=(',', ':')).encode()
    record['id'] = hashlib.sha256(identity).hexdigest()
    return record


def walk_code(code, path, root):
    records = []
    for value in code.co_consts:
        if not isinstance(value, CodeType):
            continue
        if (value.co_flags & inspect.CO_NEWLOCALS and
                value.co_name not in IMPLICIT_CODE_NAMES):
            records.append(callable_record(value, path, root))
        # An explicit lambda or nested function inside a comprehension remains
        # product code even though the comprehension's implicit frame is not.
        records.extend(walk_code(value, path, root))
    return records


def build_inventory(root, sources):
    root = root.resolve()
    records = []
    for path in source_files(root, sources):
        with tokenize.open(path) as stream:
            source = stream.read()
        module = compile(source, str(path), 'exec', dont_inherit=True)
        records.extend(walk_code(module, path, root))
    records.sort(key=lambda item: (item['path'], item['line'], item['name'], item['fingerprint']))
    ids = [record['id'] for record in records]
    if len(ids) != len(set(ids)):
        raise RuntimeError('duplicate Python callable identities in static inventory')
    return {'version': FORMAT_VERSION, 'sources': list(sources), 'callables': records}


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + '\n')


def inventory_digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def profile_module(inventory_path, output, module, arguments):
    inventory_path = Path(inventory_path)
    inventory = json.loads(inventory_path.read_text())
    root = Path.cwd().resolve()
    by_location = {}
    for record in inventory['callables']:
        absolute = os.path.normcase(os.path.abspath(root / record['path']))
        location = (absolute, record['line'], record['name'])
        by_location.setdefault(location, {})[record['fingerprint']] = record['id']
    called = set()
    code_ids = {}

    def profiler(frame, event, arg):
        if event != 'call':
            return
        code = frame.f_code
        if code not in code_ids:
            filename = os.path.normcase(os.path.abspath(code.co_filename))
            location = (filename, code.co_firstlineno, code.co_name)
            candidates = by_location.get(location)
            code_ids[code] = (candidates.get(code_fingerprint(code))
                              if candidates else None)
        callable_id = code_ids[code]
        if callable_id:
            called.add(callable_id)

    previous_sys = sys.getprofile()
    get_thread_profile = getattr(threading, 'getprofile', lambda: None)
    previous_thread = get_thread_profile()
    status = 0
    sys.setprofile(profiler)
    threading.setprofile(profiler)
    try:
        old_argv = sys.argv
        sys.argv = [module, *arguments]
        try:
            runpy.run_module(module, run_name='__main__', alter_sys=False)
        except SystemExit as error:
            if error.code not in (None, 0):
                status = int(error.code) if isinstance(error.code, int) else 1
        finally:
            sys.argv = old_argv
    finally:
        sys.setprofile(previous_sys)
        threading.setprofile(previous_thread)
        write_json(output, {
            'version': FORMAT_VERSION,
            'inventory_sha256': inventory_digest(inventory_path),
            'called': sorted(called),
        })
    return status


def combine(inventory_path, call_paths):
    inventory_path = Path(inventory_path)
    inventory = json.loads(inventory_path.read_text())
    digest = inventory_digest(inventory_path)
    known = {record['id'] for record in inventory['callables']}
    called = set()
    for call_path in call_paths:
        data = json.loads(Path(call_path).read_text())
        if data.get('version') != FORMAT_VERSION or data.get('inventory_sha256') != digest:
            raise RuntimeError(f'call report does not match inventory: {call_path}')
        unknown = set(data.get('called', [])) - known
        if unknown:
            raise RuntimeError(f'call report contains unknown identities: {call_path}')
        called.update(data.get('called', []))
    return {
        'version': FORMAT_VERSION,
        'total': len(known),
        'covered': len(called),
        'callables': [
            {**record, 'covered': record['id'] in called}
            for record in inventory['callables']
        ],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest='command', required=True)
    inventory_parser = subparsers.add_parser('inventory')
    inventory_parser.add_argument('--root', type=Path, required=True)
    inventory_parser.add_argument('--output', type=Path, required=True)
    inventory_parser.add_argument('sources', nargs='+')
    profile_parser = subparsers.add_parser('profile')
    profile_parser.add_argument('--inventory', type=Path, required=True)
    profile_parser.add_argument('--output', type=Path, required=True)
    profile_parser.add_argument('--module', required=True)
    profile_parser.add_argument('arguments', nargs=argparse.REMAINDER)
    combine_parser = subparsers.add_parser('combine')
    combine_parser.add_argument('--inventory', type=Path, required=True)
    combine_parser.add_argument('--output', type=Path, required=True)
    combine_parser.add_argument('calls', nargs='+')
    args = parser.parse_args(argv)
    if args.command == 'inventory':
        write_json(args.output, build_inventory(args.root, args.sources))
        return 0
    if args.command == 'profile':
        arguments = args.arguments[1:] if args.arguments[:1] == ['--'] else args.arguments
        return profile_module(args.inventory, args.output, args.module, arguments)
    write_json(args.output, combine(args.inventory, args.calls))
    return 0


if __name__ == '__main__':
    sys.exit(main())

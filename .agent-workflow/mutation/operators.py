"""Generic operator mutants and the domain mutants declared per app in catalog/<app>.json."""
from dataclasses import dataclass
import json
import os
from pathlib import Path
import random
import re
import subprocess

CATALOG = Path(__file__).resolve().parent / 'catalog'
SCRIPT_SUFFIXES = {'.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'}
TEST_PARTS = {'tests', 'test', '__tests__', '__mocks__', 'e2e', 'fixtures', 'migrations',
              'node_modules', '.medusa', 'dist', 'build', '.next'}
TEST_NAME = re.compile(r'(\.(test|spec)\.|^test_|_tests?\.py$|^conftest\.py$|\.config\.|\.d\.ts$)')
SKIPPED_LINE = ('//', '#', '*', '/*', 'import ', 'from ', 'export *', '"""', "'''")
# (operator name, literal text or compiled pattern, replacement, languages)
OPERATORS = (
    ('estricta-igual', ' === ', ' !== ', 'js'),
    ('estricta-distinta', ' !== ', ' === ', 'js'),
    ('igual', ' == ', ' != ', 'js py'),
    ('distinta', ' != ', ' == ', 'js py'),
    ('mayor-igual', ' >= ', ' < ', 'js py'),
    ('menor-igual', ' <= ', ' > ', 'js py'),
    ('mayor', ' > ', ' <= ', 'js py'),
    ('menor', ' < ', ' >= ', 'js py'),
    ('y-logico', ' && ', ' || ', 'js'),
    ('o-logico', ' || ', ' && ', 'js'),
    ('y-python', ' and ', ' or ', 'py'),
    ('o-python', ' or ', ' and ', 'py'),
    ('verdadero', re.compile(r'\btrue\b'), 'false', 'js'),
    ('falso', re.compile(r'\bfalse\b'), 'true', 'js'),
    ('verdadero-python', re.compile(r'\bTrue\b'), 'False', 'py'),
    ('falso-python', re.compile(r'\bFalse\b'), 'True', 'py'),
    ('negacion-python', re.compile(r'\bnot '), '', 'py'),
    ('suma-uno', re.compile(r'\+ 1\b'), '- 1', 'js py'),
    ('resta-uno', re.compile(r'(?<![-+*/=<>!]) - 1\b'), ' + 1', 'js py'),
)


@dataclass
class Mutant:
    app: str
    path: str
    line: int
    column: int
    operator: str
    original: str
    mutated: str
    why: str = ''
    status: str = 'pending'


def language(path):
    suffix = Path(path).suffix
    if suffix == '.py':
        return 'py'
    return 'js' if suffix in SCRIPT_SUFFIXES else None


def is_source(relative):
    parts = Path(relative).parts
    if language(relative) is None or TEST_NAME.search(parts[-1]):
        return False
    return not any(part in TEST_PARTS for part in parts[:-1])


def outside_strings(line, position):
    prefix = line[:position]
    return all(prefix.count(quote) % 2 == 0 for quote in ('"', "'", '`'))


def string_block_lines(lines):
    """Numbers of the lines that open, continue or close a Python triple-quoted string.

    A docstring spans several lines, so the per-line quote check cannot see it.
    """
    skipped, delimiter = set(), None
    for number, text in enumerate(lines, 1):
        position, touched = 0, delimiter is not None
        while True:
            if delimiter is not None:
                end = text.find(delimiter, position)
                if end < 0:
                    break
                delimiter, position = None, end + 3
            else:
                opened = [(text.find(quote, position), quote) for quote in ('"""', "'''")
                          if text.find(quote, position) >= 0]
                if not opened:
                    break
                start, delimiter = min(opened)
                position, touched = start + 3, True
        if touched:
            skipped.add(number)
    return skipped


def line_mutants(app, path, number, text):
    stripped = text.strip()
    if not stripped or stripped.startswith(SKIPPED_LINE):
        return []
    kind = language(path)
    found = []
    for name, pattern, replacement, languages in OPERATORS:
        if kind not in languages.split():
            continue
        regex = pattern if isinstance(pattern, re.Pattern) else re.compile(re.escape(pattern))
        for match in regex.finditer(text):
            if outside_strings(text, match.start()):
                mutated = text[:match.start()] + replacement + text[match.end():]
                found.append(Mutant(app, path, number, match.start() + 1, name, text, mutated))
    return found


def tracked(root, directory):
    listed = subprocess.run(['git', '-C', str(root), 'ls-files', '-z', '--', directory],
                            check=True, capture_output=True).stdout.split(b'\0')
    return [os.fsdecode(raw) for raw in listed if raw]


def candidates(root, app, directory, exclude=()):
    found = []
    for path in tracked(root, directory):
        if path.startswith(tuple(exclude)) or not is_source(path[len(directory) + 1:]):
            continue
        try:
            lines = (root / path).read_text(encoding='utf-8').splitlines(keepends=True)
        except (OSError, UnicodeDecodeError):
            continue
        strings = string_block_lines(lines) if language(path) == 'py' else set()
        for number, text in enumerate(lines, 1):
            if number not in strings:
                found.extend(line_mutants(app, path, number, text))
    return found


def sample(found, count, seed, app):
    chosen = found if len(found) <= count else random.Random(str(seed) + ':' + app).sample(found, count)
    return sorted(chosen, key=lambda mutant: (mutant.path, mutant.line, mutant.column))


def catalog_mutants(root, app, directory, catalog=CATALOG):
    """Domain faults chosen by a person. A stale entry is an error, never a silent skip."""
    file = catalog / (app + '.json')
    if not file.is_file():
        return []
    entries = json.loads(file.read_text(encoding='utf-8'))
    found, seen = [], set()
    for entry in entries:
        missing = {'id', 'path', 'find', 'replace', 'why'} - set(entry)
        if missing or entry['id'] in seen or entry['find'] == entry['replace'] or '\n' in entry['find']:
            raise ValueError('Entrada de catálogo inválida en {}: {}'.format(file.name, entry.get('id', entry)))
        seen.add(entry['id'])
        path = directory + '/' + entry['path']
        try:
            lines = (root / path).read_text(encoding='utf-8').splitlines(keepends=True)
        except OSError as error:
            raise ValueError('Mutación de catálogo obsoleta {}: falta {}'.format(entry['id'], path)) from error
        matches = [(number, text) for number, text in enumerate(lines, 1) if entry['find'] in text]
        if len(matches) != 1 or matches[0][1].count(entry['find']) != 1:
            raise ValueError('Mutación de catálogo obsoleta {}: el texto aparece {} veces en {}'.format(
                entry['id'], sum(text.count(entry['find']) for _, text in matches), path))
        number, text = matches[0]
        found.append(Mutant(app, path, number, text.index(entry['find']) + 1, 'catalogo:' + entry['id'],
                            text, text.replace(entry['find'], entry['replace']), entry['why']))
    return found

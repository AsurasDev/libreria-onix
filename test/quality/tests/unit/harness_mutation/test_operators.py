"""Mutants change one operator of application source, never tests, strings or comments."""
import json
import subprocess

import pytest

from mutation_repo import repo  # noqa: F401 (fixture)
from mutation import operators
from mutation.operators import Mutant, candidates, catalog_mutants, is_source, line_mutants, sample


@pytest.mark.parametrize('relative, expected', [
    ('src/rules.ts', True), ('lib/module.py', True), ('index.mjs', True),
    ('tests/unit/rules.test.ts', False), ('src/rules.spec.tsx', False), ('test_rules.py', False),
    ('bookstore_imports/integration_tests.py', False), ('conftest.py', False),
    ('next.config.js', False), ('types.d.ts', False), ('migrations/0001.py', False),
    ('node_modules/pkg/index.js', False), ('README.md', False), ('styles.css', False),
])
def test_only_application_source_is_mutated(relative, expected):
    assert is_source(relative) is expected


def test_operators_skip_comments_imports_and_string_literals():
    found = line_mutants('demo', 'a.ts', 3, 'if (a === b && c > 1) return true;\n')
    assert [m.operator for m in found] == ['estricta-igual', 'mayor', 'y-logico', 'verdadero']
    assert found[0].mutated == 'if (a !== b && c > 1) return true;\n' and found[0].line == 3
    for text in ('// a === b\n', 'import { a } from "b"\n', 'const s = "a === b"\n', '\n'):
        assert line_mutants('demo', 'a.ts', 1, text) == []
    python = line_mutants('demo', 'a.py', 1, 'if x == 1 and not y: return False\n')
    assert [m.operator for m in python] == ['igual', 'y-python', 'falso-python', 'negacion-python']
    assert line_mutants('demo', 'a.ts', 1, 'x = n - 1\n')[0].mutated == 'x = n + 1\n'
    assert line_mutants('demo', 'a.ts', 1, 'x = n + 1\n')[0].mutated == 'x = n - 1\n'
    assert line_mutants('demo', 'a.css', 1, 'a == b\n') == []


def test_sample_is_deterministic_bounded_and_per_app():
    found = [Mutant('a', 'f.ts', line, 1, 'op', 'x', 'y') for line in range(1, 21)]
    first = sample(found, 5, '7', 'literaria')
    assert first == sample(found, 5, '7', 'literaria') and len(first) == 5
    assert [m.line for m in first] == sorted(m.line for m in first)
    assert first != sample(found, 5, '7', 'medusa')
    assert len(sample(found[:3], 5, '7', 'literaria')) == 3


def test_candidates_use_tracked_sources_and_honour_exclusions(repo):
    sources = {'apps/demo/src/rules.ts', 'apps/demo/src/rules.py'}
    assert {m.path for m in candidates(repo, 'demo', 'apps/demo')} == sources
    assert not candidates(repo, 'demo', 'apps/demo', exclude=('apps/demo/src/',))
    (repo / 'apps/demo/src/binary.ts').write_bytes(b'\xff\xfe === \n')
    subprocess.run(['git', '-C', str(repo), 'add', '.'], check=True)
    assert {m.path for m in candidates(repo, 'demo', 'apps/demo')} == sources


def test_python_triple_quoted_strings_are_never_mutated(repo):
    lines = ['"""Needs a project and a service.\n', 'Never reads secrets or keys.\n', '"""\n',
             'x = a == 1\n', "y = '''one line and done'''\n", 'z = b == 2\n']
    assert operators.string_block_lines(lines) == {1, 2, 3, 5}
    assert operators.string_block_lines(['s = """a and b""" if c else d\n', 'e = f and g\n']) == {1}
    (repo / 'apps/demo/src/deploy.py').write_text(''.join(lines))
    subprocess.run(['git', '-C', str(repo), 'add', '.'], check=True)
    found = [m for m in candidates(repo, 'demo', 'apps/demo') if m.path.endswith('deploy.py')]
    assert {m.line for m in found} == {4, 6}


def write_catalog(folder, entries):
    folder.mkdir(exist_ok=True)
    (folder / 'demo.json').write_text(json.dumps(entries))
    return folder


ENTRY = {'id': 'uno', 'path': 'src/rules.ts', 'find': 'a === 1', 'replace': 'a === 2', 'why': 'Acepta otro valor.'}


def test_catalog_declares_domain_faults_in_the_app_directory(repo, tmp_path):
    assert catalog_mutants(repo, 'demo', 'apps/demo', catalog=tmp_path) == []
    [mutant] = catalog_mutants(repo, 'demo', 'apps/demo', catalog=write_catalog(tmp_path / 'c', [ENTRY]))
    assert (mutant.path, mutant.line, mutant.operator) == ('apps/demo/src/rules.ts', 1, 'catalogo:uno')
    assert 'a === 2' in mutant.mutated and mutant.why == 'Acepta otro valor.'


@pytest.mark.parametrize('entries, message', [
    ([{**ENTRY, 'nota': 'campo extra permitido'}], None),
    ([{k: v for k, v in ENTRY.items() if k != 'why'}], 'inválida'),
    ([ENTRY, ENTRY], 'inválida'),
    ([{**ENTRY, 'replace': ENTRY['find']}], 'inválida'),
    ([{**ENTRY, 'find': 'a\n'}], 'inválida'),
    ([{**ENTRY, 'path': 'src/missing.ts'}], 'falta apps/demo/src/missing.ts'),
    ([{**ENTRY, 'find': 'nunca aparece'}], 'aparece 0 veces'),
    ([{**ENTRY, 'path': 'src/rules.py', 'find': 'a'}], 'aparece 4 veces'),
])
def test_stale_or_malformed_catalog_entries_are_errors(repo, tmp_path, entries, message):
    folder = write_catalog(tmp_path / 'c', entries)
    if message is None:
        assert len(catalog_mutants(repo, 'demo', 'apps/demo', catalog=folder)) == 1
        return
    with pytest.raises(ValueError, match=message):
        catalog_mutants(repo, 'demo', 'apps/demo', catalog=folder)


def test_shipped_catalogs_still_match_their_applications():
    from mutation import ROOT
    from mutation.runner import adapter_directory, components
    apps = components()
    shipped = sorted(path.stem for path in operators.CATALOG.glob('*.json'))
    assert shipped and set(shipped) <= set(apps)
    for app in shipped:
        found = catalog_mutants(ROOT, app, adapter_directory(apps[app]))
        assert found and all(m.why for m in found)

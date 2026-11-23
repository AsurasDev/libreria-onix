"""Shared helpers: a throwaway Git repository with one app and a fake verify-quick adapter.

Not named conftest.py: other suites import the top-level conftest module by name.
"""
from pathlib import Path
import subprocess
import sys
import tempfile

import pytest

ROOT = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(ROOT / '.agent-workflow'))

RULES_TS = "export const ok = (a: number) => a === 1 && true;\n"


def make_repo(root):
    git = lambda *args: subprocess.run(['git', '-C', str(root), *args], check=True, capture_output=True)
    git('init', '-q')
    git('config', 'user.name', 'Mutation tests')
    git('config', 'user.email', 'mutation@example.invalid')
    app = root / 'apps/demo'
    (app / 'src').mkdir(parents=True)
    (app / 'tests').mkdir()
    (app / 'src/rules.ts').write_text(RULES_TS)
    (app / 'src/rules.py').write_text("def ok(a):\n    return a == 1 and not False\n")
    (app / 'tests/rules.test.ts').write_text("expect(ok(1) === true)\n")
    (app / '.gitignore').write_text('node_modules\n')
    # The fake checks only notice the strict equality: every other mutant survives.
    (app / 'Makefile').write_text("verify-quick:\n\t@grep -q '=== 1' src/rules.ts\n")
    git('add', '.')
    git('commit', '-qm', 'base')


@pytest.fixture
def repo(monkeypatch):
    state = ROOT / '.local-quality'
    state.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=state) as folder:
        # Docker Desktop exposes this host-backed directory with a different UID.
        monkeypatch.setenv('GIT_CONFIG_COUNT', '1')
        monkeypatch.setenv('GIT_CONFIG_KEY_0', 'safe.directory')
        monkeypatch.setenv('GIT_CONFIG_VALUE_0', '*')
        root = Path(folder) / 'repo'
        root.mkdir()
        make_repo(root)
        yield root

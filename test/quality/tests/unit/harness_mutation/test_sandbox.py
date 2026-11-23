"""Mutants live in a disposable worktree that runs the app's checks without the caller's environment."""
import subprocess

import pytest

from mutation_repo import RULES_TS, repo  # noqa: F401 (fixture)
from mutation import sandbox
from mutation.operators import line_mutants


def test_worktree_links_installed_dependencies_and_is_removed(repo):
    (repo / 'apps/demo/node_modules/pkg/nested/node_modules').mkdir(parents=True)
    box = repo / '.sandbox/worktree'
    (repo / '.git/info/exclude').write_text('.sandbox/\n')
    box.mkdir(parents=True)
    (box / 'stale').write_text('left by an interrupted run')
    sandbox.create_worktree(repo, box)
    assert not (box / 'stale').exists() and (box / 'apps/demo/src/rules.ts').is_file()
    assert sandbox.link_dependencies(repo, box) == ['apps/demo/node_modules']
    assert (box / 'apps/demo/node_modules').resolve() == (repo / 'apps/demo/node_modules').resolve()
    assert sandbox.link_dependencies(repo, box) == []
    sandbox.remove_worktree(repo, box)
    assert not box.exists() and str(box) not in sandbox.git(repo, 'worktree', 'list')


def test_checks_run_in_the_sandbox_without_the_outer_environment(repo, tmp_path, monkeypatch):
    monkeypatch.setenv('MAKEFLAGS', 'REPO_ROOT=/real')
    monkeypatch.setenv('PYTHONPATH', '/real')
    monkeypatch.setenv('CI', 'true')
    env = sandbox.clean_environment()
    assert not {'MAKEFLAGS', 'PYTHONPATH', 'REPO_ROOT', 'CI'} & set(env)
    # Linked dependencies are the real tree's: no package manager may reinstall them.
    assert env['npm_config_verify_deps_before_run'] == env['pnpm_config_verify_deps_before_run'] == 'false'
    log = tmp_path / 'logs/base.log'
    assert sandbox.run_checks(repo, 'apps/demo', log, 30) == 'passed' and log.is_file()
    (repo / 'apps/demo/src/rules.ts').write_text('broken\n')
    assert sandbox.run_checks(repo, 'apps/demo', log, 30) == 'failed'

    def slow(*args, **kwargs):
        raise subprocess.TimeoutExpired(args[0], 1)
    monkeypatch.setattr(sandbox.subprocess, 'run', slow)
    assert sandbox.run_checks(repo, 'apps/demo', log, 1) == 'timeout'


def test_apply_refuses_a_line_that_changed(repo):
    mutant = line_mutants('demo', 'apps/demo/src/rules.ts', 1, RULES_TS)[0]
    original = sandbox.apply(repo, mutant)
    assert original.decode() == RULES_TS and '!== 1' in (repo / 'apps/demo/src/rules.ts').read_text()
    with pytest.raises(RuntimeError, match='La línea cambió'):
        sandbox.apply(repo, mutant)

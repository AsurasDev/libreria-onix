"""Disposable worktree where mutants are applied; the repository's working tree is never modified."""
import os
from pathlib import Path
import shutil
import subprocess

DEPENDENCY_DIRS = {'node_modules', '.venv', 'venv'}


def git(root, *args):
    return subprocess.run(['git', '-C', str(root), *args], check=True, capture_output=True, text=True).stdout


def remove_worktree(root, sandbox):
    if sandbox.exists():
        subprocess.run(['git', '-C', str(root), 'worktree', 'remove', '--force', str(sandbox)],
                       capture_output=True)
        shutil.rmtree(sandbox, ignore_errors=True)
    subprocess.run(['git', '-C', str(root), 'worktree', 'prune'], capture_output=True)


def create_worktree(root, sandbox):
    remove_worktree(root, sandbox)
    sandbox.parent.mkdir(parents=True, exist_ok=True)
    git(root, 'worktree', 'add', '--detach', str(sandbox), 'HEAD')


def link_dependencies(root, sandbox):
    """Reuse installed dependencies: a worktree only holds tracked files."""
    listed = git(root, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z',
                 '--', 'apps', 'test')
    linked = []
    for entry in filter(None, listed.split('\0')):
        relative = Path(entry.rstrip('/'))
        if relative.name in DEPENDENCY_DIRS and not DEPENDENCY_DIRS & set(relative.parts[:-1]):
            target = sandbox / relative
            if not os.path.lexists(target):
                target.parent.mkdir(parents=True, exist_ok=True)
                target.symlink_to(root / relative, target_is_directory=True)
                linked.append(str(relative))
    return sorted(linked)


def clean_environment():
    # An outer make or the caller's PYTHONPATH must not point the checks at the real tree.
    env = {key: value for key, value in os.environ.items()
           if key not in {'MAKEFLAGS', 'MFLAGS', 'MAKELEVEL', 'REPO_ROOT', 'PYTHONPATH', 'CI'}}
    # The linked node_modules belong to the real tree. pnpm would see a different
    # project path and reinstall, and with CI set it purges them without asking.
    env.update(npm_config_verify_deps_before_run='false', pnpm_config_verify_deps_before_run='false')
    return env


def run_checks(sandbox, directory, log, timeout):
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open('w') as output:
        try:
            result = subprocess.run(['make', '-C', str(sandbox / directory), 'verify-quick', 'REPO_ROOT=' + str(sandbox)],
                                    cwd=sandbox, env=clean_environment(), stdout=output,
                                    stderr=subprocess.STDOUT, timeout=timeout)
        except subprocess.TimeoutExpired:
            return 'timeout'
    return 'passed' if result.returncode == 0 else 'failed'


def apply(sandbox, mutant):
    file = sandbox / mutant.path
    original = file.read_bytes()
    lines = original.decode('utf-8').splitlines(keepends=True)
    if lines[mutant.line - 1] != mutant.original:
        raise RuntimeError('La línea cambió antes de mutar: ' + mutant.path + ':' + str(mutant.line))
    lines[mutant.line - 1] = mutant.mutated
    file.write_text(''.join(lines), encoding='utf-8')
    return original

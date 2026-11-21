#!/usr/bin/env python3
"""Select application tests or documentation-only verification from explicit paths."""
import argparse
import fnmatch
import json
import re
import os
import stat
from pathlib import PurePosixPath
import subprocess
import sys

SCRIPT = ".agent-workflow/test_scope.py"
ROOT_DOCUMENTS = {
    "README.md", "PROGRESS.md", "AGENTS.md", "CLAUDE.md", "REVIEW.md",
    "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "LICENSE", "LICENSE.md",
}
APP_DOCUMENTS = {
    "README.md", "AGENTS.md", "CLAUDE.md", "REVIEW.md", "CHANGELOG.md",
    "CONTRIBUTING.md", "DEPLOYMENT.md", "VALIDATION.md", "INTEGRACION.md",
}
DOCUMENT_EXTENSIONS = {".md", ".markdown", ".rst", ".adoc"}


def review_document(path):
    parts = PurePosixPath(path).parts
    if not parts or ".." in parts or path.startswith("/") or "\\" in path:
        return False
    if len(parts) == 1:
        return path in ROOT_DOCUMENTS
    if any(part in {"src", "public", "static", "fixtures", "__fixtures__", "templates"}
           for part in parts):
        return False
    suffix = PurePosixPath(path).suffix.lower()
    if parts[0] == "docs":
        return suffix in DOCUMENT_EXTENSIONS
    if parts[0] in {".claude", ".agents"}:
        return suffix == ".md" and len(parts) > 2 and parts[1] in {"agents", "skills"}
    if parts[0] == "apps" and "specs" in parts:
        return suffix in DOCUMENT_EXTENSIONS
    return parts[-1] in APP_DOCUMENTS and parts[0] in {"apps", "test"}


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.PIPE)


def scope(root, base, head=None):
    ancestor = git(root, "merge-base", base, head or "HEAD").decode().strip()
    # Raw diffs retain file modes. Renames appear as deletion + addition so moving
    # application code into a document path cannot hide the original path.
    changes = [git(root, "diff", "--raw", "--no-abbrev", "--no-renames", "-z",
                   ancestor, head or "HEAD")]
    if head is None:
        changes.append(git(root, "diff", "--raw", "--no-abbrev", "--no-renames", "-z", "HEAD"))
        untracked = git(root, "ls-files", "--others", "--exclude-standard", "-z")
        for value in filter(None, untracked.split(b"\0")):
            path = os.fsdecode(value)
            mode = os.lstat(os.path.join(root, path)).st_mode
            if not review_document(path) or not stat.S_ISREG(mode) or mode & 0o111:
                return "tests"
    paths = []
    for change in changes:
        tokens = change.split(b"\0")
        for index in range(0, len(tokens) - 1, 2):
            header, path = tokens[index].decode(), os.fsdecode(tokens[index + 1])
            old_mode, new_mode = header.split()[:2]
            if old_mode not in {":000000", ":100644"} or new_mode not in {"000000", "100644"}:
                return "tests"
            paths.append(path)
    if head is None:
        paths.extend(os.fsdecode(value) for value in filter(None, untracked.split(b"\0")))
    return "review-only" if paths and all(map(review_document, paths)) else "tests"



STORES = ('literaria', 'filosofica', 'segundazo')
COMPONENTS = {
    **{name: 'apps/libreria/frontends/' + name for name in STORES},
    'medusa': 'apps/libreria/backend',
    'catalog': 'apps/catalogo-libros',
    'n8n': 'apps/integraciones/n8n',
    'erp': 'apps/inventario',
    'enrichment': 'apps/enriquecimiento-editorial',
    'payments': 'apps/libreria/mercadopago',
    'monitoring': 'apps/monitoring',
}
INTERNAL = {
    **{name: ('src/modules/common/components/**', 'src/lib/hooks/use-toggle-state.tsx', 'src/styles/**',
              'tests/unit/*.test.mjs') for name in STORES},
    'medusa': ('src/admin/**', 'tests/unit/**/*.unit.spec.ts'),
    'catalog': ('tests/unit/*.test.mjs',),
    'n8n': ('tests/unit/*.test.mjs', 'tests/workflows/*.test.mjs'),
    'erp': ('bookstore_imports/tests/unit/test_*.py',),
    'enrichment': ('tests/unit/test_*.py',),
    'payments': ('tests/unit/*.test.cjs',),
    'monitoring': ('tests/unit/*.test.cjs', 'tests/unit/*.test.mjs'),
}
# These behaviors can cross an application boundary even from a UI directory.
STOREFRONT_BOUNDARIES = (
    'src/lib/data/**', 'src/lib/config.ts', 'src/app/**',
    'src/modules/checkout/**', 'src/modules/cart/**', 'src/modules/account/**',
    'src/modules/products/components/product-actions/**',
    'src/modules/*/lib/**', 'src/types/**',
)
CHECK_CONFIGURATION = re.compile(
    r'(^|/)(Makefile|package[^/]*\.json|[^/]*lock[^/]*|'
    r'eslint\.config\.[^/]*|tsconfig[^/]*\.json|jest\.config\.[^/]*|'
    r'playwright\.config\.[^/]*|pytest\.ini|requirements[^/]*\.txt)$'
)


def full_plan(reason):
    return {'mode': 'full', 'components': [], 'pacts': [],
            'integration_path': 'full', 'reasons': [reason]}


def plan_paths(paths):
    if not paths:
        return full_plan('No changes could be identified')
    active = [path for path in paths if not review_document(path)]
    if not active:
        return {'mode': 'review-only', 'components': [], 'pacts': [],
                'integration_path': None, 'reasons': ['Written material has no executable application tests']}
    affected, reasons, boundaries = set(), [], set()
    full_flow = False
    for path in active:
        matches = [(name, folder) for name, folder in COMPONENTS.items()
                   if path.startswith(folder + '/')]
        if not matches or CHECK_CONFIGURATION.search(path) or re.search(r'(^|/)(migrations?|schema)/', path):
            return full_plan('Shared, configuration or unclassified path: ' + path)
        name, folder = matches[0]
        relative = path[len(folder) + 1:]
        affected.add(name)
        if name == 'medusa' and (relative.startswith('src/api/admin/erpnext/')
                or relative.startswith('src/workflows/inventory-book/')):
            full_flow = True
        if name in STORES and relative.startswith(('src/modules/checkout/', 'src/modules/cart/')):
            full_flow = True
        internal = any(fnmatch.fnmatchcase(relative, pattern) for pattern in INTERNAL[name])
        if name in STORES and any(fnmatch.fnmatchcase(relative, pattern)
                                 for pattern in STOREFRONT_BOUNDARIES):
            internal = False
        reasons.append(('Internal component: ' if internal else 'Integration boundary: ') + path)
        if not internal:
            boundaries.add(name)
    # A shared workspace, payment, stock or workflow change retains the real
    # end-to-end checks. Only explicitly classified internal paths get reduced tests.
    path = None
    if boundaries:
        path = ('full' if full_flow or boundaries & {'erp', 'payments', 'n8n'} else
                'catalog' if boundaries & {'catalog', 'enrichment'} else 'core')
    if 'monitoring' in boundaries:
        return full_plan('Monitoring runtime requires full validation')
    consumers = {
        'medusa': set(STORES), 'catalog': {'n8n', 'medusa', *STORES},
        'erp': {'medusa', *STORES}, 'payments': {'medusa', *STORES},
        'n8n': {'catalog', 'medusa', 'erp', *STORES},
        'enrichment': {'catalog', 'medusa', *STORES},
    }
    for provider in boundaries:
        affected.update(consumers.get(provider, set()))
    pacts = sorted(affected.intersection(STORES))
    if boundaries & {'medusa'}:
        pacts = list(STORES)
    if boundaries & {'catalog', 'n8n'}:
        pacts.append('n8n')
    return {'mode': 'integration' if boundaries else 'component',
            'components': sorted(COMPONENTS[name] for name in affected),
            'pacts': pacts, 'integration_path': path, 'reasons': reasons}


def impact_plan(root, base, head=None):
    if scope(root, base, head) == 'review-only':
        return plan_paths(['README.md'])
    ancestor = git(root, 'merge-base', base, head or 'HEAD').decode().strip()
    paths = git(root, 'diff', '--name-only', '--no-renames', '-z',
                ancestor, head or 'HEAD').split(b'\0')
    if head is None:
        paths += git(root, 'diff', '--name-only', '--no-renames', '-z', 'HEAD').split(b'\0')
        paths += git(root, 'ls-files', '--others', '--exclude-standard', '-z').split(b'\0')
    result = plan_paths(sorted({os.fsdecode(path) for path in paths if path}))
    if result['mode'] == 'component':
        # Retain the existing content guard: deleted tests, skip markers, DDL
        # and check configuration changes cannot acquire a component exemption.
        source = git(root, 'show', base + ':.agent-workflow/diff_guard.py')
        command = [sys.executable, '-', '--root', str(root), '--base', base, '--output', 'level']
        if head:
            command += ['--head', head]
        guard = subprocess.run(command, input=source, stdout=subprocess.PIPE, check=True)
        if guard.stdout.decode().strip() != 'none':
            return full_plan('The base content guard requires full validation')
        raw = git(root, 'diff', '--raw', '--no-renames', ancestor, head or 'HEAD')
        if b'120000' in raw or b'160000' in raw or b'100755' in raw:
            return full_plan('Links or executable modes require full validation')
        if head is None:
            for value in paths:
                if not value:
                    continue
                path = os.path.join(root, os.fsdecode(value))
                if os.path.lexists(path) and (os.path.islink(path) or os.stat(path).st_mode & 0o111):
                    return full_plan('Links or executable modes require full validation')
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head")
    parser.add_argument("--trusted-base", action="store_true")
    parser.add_argument("--plan", action="store_true")
    args = parser.parse_args()
    try:
        if args.trusted_base:
            source = git(args.root, "show", args.base + ":" + SCRIPT)
            command = [sys.executable, "-", "--root", args.root, "--base", args.base]
            if args.head:
                command += ["--head", args.head]
            if args.plan:
                command.append("--plan")
            result = subprocess.run(command, input=source, stdout=subprocess.PIPE, check=True)
            selected = result.stdout.decode().strip()
            if args.plan:
                plan = json.loads(selected)
                if plan.get('mode') not in {'review-only', 'component', 'integration', 'full'}:
                    raise ValueError('Invalid base plan')
                plan['policy_revision'] = git(args.root, 'rev-parse', args.base).decode().strip()
                print(json.dumps(plan))
            else:
                print(selected if selected in {"tests", "review-only"} else "tests")
        else:
            if args.plan:
                print(json.dumps(impact_plan(args.root, args.base, args.head)))
            else:
                print(scope(args.root, args.base, args.head))
    except (OSError, subprocess.CalledProcessError, ValueError):
        # Missing base policy/history never grants the documentation exception.
        print(json.dumps(full_plan("Base policy or history unavailable")) if args.plan else "tests")


if __name__ == "__main__":
    main()

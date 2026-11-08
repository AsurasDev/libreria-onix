#!/usr/bin/env python3
"""Content checks that force a change to critical (Python standard library only).

risk.py classifies by path. A change under a low or normal path can still weaken
verification. This script reads the diff and reports these cases:

  deleted-test        a test file is deleted
  skip-marker         an added line skips or focuses tests (skip, only, xfail, todo, fixme)
  check-config        a lint, type or test runner configuration changes
  destructive-ddl     an added line drops or truncates data, or renames a column or table

Usage:
  diff_guard.py [--root DIR] --base REF [--head REF] [--output text|level|json]

With --output level it prints "critical" when there is a finding and "none" otherwise.
The exit code is 0 in both cases; 1 means the diff could not be read, and callers
must then treat the change as critical.
"""

import argparse
import json
import re
import subprocess
import sys

TEST_PATH_RE = re.compile(
    r"(^|/)(tests?|__tests__|e2e)/"
    r"|\.(test|spec)\.[cm]?[jt]sx?$"
    r"|(^|/)test_[^/]*\.py$"
    r"|_test\.py$"
)
SKIP_RE = re.compile(
    r"\b(?:it|test|describe|context|suite)\.(?:skip|only|todo|fixme)\s*\("
    r"|\b(?:xit|xdescribe|xtest|fit|fdescribe)\s*\("
    r"|pytest\.mark\.(?:skip|skipif|xfail)\b"
    r"|pytest\.skip\s*\("
    r"|\bunittest\.skip"
    r"|@skip(?:If|Unless)?\b"
    r"|\{\s*skip\s*:\s*true"
    r"|--passWithNoTests"
)
CHECK_CONFIG_RE = re.compile(
    r"(^|/)(eslint\.config\.[cm]?[jt]s|\.eslintrc[^/]*|tsconfig[^/]*\.json|jest\.config\.[cm]?[jt]s"
    r"|vitest\.config\.[cm]?[jt]s|playwright\.config\.[cm]?[jt]s|pytest\.ini|setup\.cfg|\.flake8"
    r"|ruff\.toml|pyproject\.toml|budgets\.json)$"
    r"|(^|/)baselines/"
)
DDL_RE = re.compile(
    r"\b(?:DROP\s+(?:TABLE|COLUMN|INDEX|CONSTRAINT|SCHEMA|VIEW|TYPE)|TRUNCATE\b"
    r"|RENAME\s+(?:COLUMN|TO)\b|ALTER\s+COLUMN\s+\S+\s+(?:SET\s+NOT\s+NULL|TYPE)\b"
    r"|dropTable\s*\(|dropColumn\s*\(|renameColumn\s*\()",
    re.I,
)
DDL_FILE_RE = re.compile(r"\.(sql|[cm]?[jt]s|py)$")
SELF = ".agent-workflow/diff_guard.py"


def parse_name_status(output):
    """git diff --name-status -z -M output -> [(status letter, path)] using the new path."""
    tokens = [t for t in output.split("\0") if t]
    rows, i = [], 0
    while i < len(tokens):
        status = tokens[i]
        i += 1
        count = 2 if status[:1] in ("R", "C") else 1
        paths = tokens[i:i + count]
        i += count
        if status[:1] == "R" and len(paths) == 2:
            rows.append(("D" if TEST_PATH_RE.search(paths[0]) and not TEST_PATH_RE.search(paths[1]) else "R", paths[0]))
            rows.append(("R", paths[1]))
        elif paths:
            rows.append((status[:1], paths[-1]))
    return rows


def added_lines(patch):
    """Unified diff (-U0) -> {path: [added line, ...]}."""
    result, current = {}, None
    for line in patch.splitlines():
        if line.startswith("+++ "):
            target = line[4:]
            current = None if target == "/dev/null" else re.sub(r"^b/", "", target)
            if current is not None:
                result.setdefault(current, [])
        elif line.startswith("+") and current is not None:
            result[current].append(line[1:])
    return result


def findings(rows, added):
    out = []
    for status, path in rows:
        if status == "D" and TEST_PATH_RE.search(path):
            out.append({"rule": "deleted-test", "path": path, "detail": "test file deleted or moved out of a test path"})
        if status != "D" and CHECK_CONFIG_RE.search(path):
            out.append({"rule": "check-config", "path": path, "detail": "lint, type, test or budget configuration changed"})
    for path, lines in sorted(added.items()):
        if path == SELF or path.startswith("test/quality/tests/unit/test_diff_guard"):
            continue
        for line in lines:
            if SKIP_RE.search(line):
                out.append({"rule": "skip-marker", "path": path, "detail": line.strip()[:160]})
            if DDL_FILE_RE.search(path) and DDL_RE.search(line):
                out.append({"rule": "destructive-ddl", "path": path, "detail": line.strip()[:160]})
    return out


def git(root, *args):
    proc = subprocess.run(["git", "-C", root] + list(args), stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, universal_newlines=True)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "git %s failed" % " ".join(args))
    return proc.stdout


def collect(root, base, head=None):
    spec = "%s...%s" % (base, head) if head else "%s...HEAD" % base
    rows = parse_name_status(git(root, "diff", "--name-status", "-z", "-M", spec))
    added = added_lines(git(root, "diff", "-U0", "--no-color", "-M", spec))
    if not head:
        rows += parse_name_status(git(root, "diff", "--name-status", "-z", "-M", "HEAD"))
        for path, lines in added_lines(git(root, "diff", "-U0", "--no-color", "-M", "HEAD")).items():
            added.setdefault(path, []).extend(lines)
    return findings(rows, added)


def main(argv=None):
    parser = argparse.ArgumentParser(description="content checks that force critical")
    parser.add_argument("--root", default=".")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head")
    parser.add_argument("--output", choices=["text", "level", "json"], default="text")
    args = parser.parse_args(argv)
    try:
        found = collect(args.root, args.base, args.head)
    except RuntimeError as exc:
        print("diff-guard: cannot read the diff (%s); treat the change as critical" % exc, file=sys.stderr)
        return 1
    if args.output == "level":
        print("critical" if found else "none")
    elif args.output == "json":
        print(json.dumps(found, indent=2))
    else:
        print("diff-guard: %s" % ("critical (%d finding%s)" % (len(found), "" if len(found) == 1 else "s") if found else "no findings"))
        for item in found:
            print("  %-15s %s  %s" % (item["rule"], item["path"], item["detail"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())

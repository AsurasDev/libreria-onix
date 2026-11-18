#!/usr/bin/env python3
"""Select application tests or human review using explicit documentation paths."""
import argparse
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head")
    parser.add_argument("--trusted-base", action="store_true")
    args = parser.parse_args()
    try:
        if args.trusted_base:
            source = git(args.root, "show", args.base + ":" + SCRIPT)
            command = [sys.executable, "-", "--root", args.root, "--base", args.base]
            if args.head:
                command += ["--head", args.head]
            result = subprocess.run(command, input=source, stdout=subprocess.PIPE, check=True)
            selected = result.stdout.decode().strip()
            print(selected if selected in {"tests", "review-only"} else "tests")
        else:
            print(scope(args.root, args.base, args.head))
    except (OSError, subprocess.CalledProcessError, ValueError):
        # Missing base policy/history never grants the documentation exception.
        print("tests")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Risk classifier for the agent workflow (Python standard library only).

Reads agent-risk.yml, classifies paths as low, normal or critical and picks
the level of a change set. The highest level wins, a change takes the level
of its riskiest file, and anything unclassified is critical. The same file is
used by CI (copied from the base branch), by the Makefile adapters and by the
agent-workflow Claude Code hooks.

Commands:
  classify   [PATH ...] [--base REF [--head REF]] [--config F | --config-ref REF]
  validate   [--config F] [--codeowners F] [--strict]
  lint-files [PATH ...] [--base REF [--head REF]]   minimal checks for low-risk files

agent-risk.yml format (a small YAML subset, parsed without PyYAML):

  version: 1
  default: critical
  paths:
    critical: [".github/**", "Makefile"]
    normal:
      - "src/**"
    low:
      - "docs/**"
"""

import argparse
import json
import os
import re
import subprocess
import sys

LEVELS = ("low", "normal", "critical")
RANK = {level: i for i, level in enumerate(LEVELS)}
CONFIG_NAME = "agent-risk.yml"

# Critical in every project, whatever agent-risk.yml says.
MANDATORY_CRITICAL = (
    ".github/**",
    "Makefile",
    "**/Makefile",
    "AGENTS.md",
    "**/AGENTS.md",
    "CLAUDE.md",
    "**/CLAUDE.md",
    "REVIEW.md",
    "CODEOWNERS",
    "docs/CODEOWNERS",
    "agent-risk.yml",
    ".agent-workflow/**",
    ".claude/**",
)

CODEOWNERS_LOCATIONS = (".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS")
CONFLICT_RE = re.compile(r"^(?:<{7}|>{7})(?: |$)", re.M)
TEXT_EXTS = {
    ".md", ".markdown", ".txt", ".rst", ".adoc", ".json", ".yml", ".yaml",
    ".toml", ".csv", ".html", ".css", ".svg", ".xml",
}
SECRET_RE = re.compile(
    r"(?:^|/)(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|crt|cer|jks|keystore|tfstate|tfvars)|id_(?:rsa|dsa|ecdsa|ed25519).*)$"
)
ENV_TEMPLATE_RE = re.compile(r"\.(?:example|sample|template)$")
MAX_LINT_SIZE = 5 * 1024 * 1024


class ConfigError(Exception):
    pass


# ---- agent-risk.yml parsing -------------------------------------------------

def _strip_comment(line, lineno):
    out = []
    quote = None
    for i, ch in enumerate(line):
        if quote:
            if ch == quote:
                quote = None
        elif ch in "'\"":
            quote = ch
        elif ch == "#" and (i == 0 or line[i - 1] in " \t"):
            break
        out.append(ch)
    if quote:
        raise ConfigError("line %d: unterminated quote" % lineno)
    return "".join(out).rstrip()


def _scalar(text, lineno):
    text = text.strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in "'\"":
        return text[1:-1]
    if text[:1] in ("'", '"', "[", "{", "&", "*", "!", "|", ">"):
        raise ConfigError("line %d: unsupported value %r" % (lineno, text))
    return text


def _flow_list(text, lineno):
    inner = text.strip()
    if not (inner.startswith("[") and inner.endswith("]")):
        raise ConfigError("line %d: expected a list like [\"a/**\", \"b\"]" % lineno)
    inner = inner[1:-1].strip()
    if not inner:
        return []
    items, current, quote = [], [], None
    for ch in inner:
        if quote:
            current.append(ch)
            if ch == quote:
                quote = None
        elif ch in "'\"":
            quote = ch
            current.append(ch)
        elif ch == ",":
            items.append("".join(current))
            current = []
        else:
            current.append(ch)
    items.append("".join(current))
    values = []
    for item in items:
        value = _scalar(item, lineno)
        if not value:
            raise ConfigError("line %d: empty list item" % lineno)
        values.append(value)
    return values


def parse_config(text):
    """Parse agent-risk.yml into {"version", "default", "paths": {level: [patterns]}}."""
    data = {}
    paths = None
    last_top = None
    level_indent = None
    current_level = None
    for lineno, raw in enumerate(text.splitlines(), 1):
        leading = raw[: len(raw) - len(raw.lstrip())]
        if "\t" in leading:
            raise ConfigError("line %d: tabs are not allowed for indentation" % lineno)
        line = _strip_comment(raw, lineno)
        if not line.strip() or line.strip() == "---":
            continue
        indent = len(line) - len(line.lstrip())
        stripped = line.strip()

        if indent == 0:
            current_level = None
            key, sep, value = stripped.partition(":")
            key, value = key.strip(), value.strip()
            if not sep or not key:
                raise ConfigError("line %d: expected 'key: value'" % lineno)
            if key in data:
                raise ConfigError("line %d: duplicate key %r" % (lineno, key))
            if key == "version":
                try:
                    data[key] = int(_scalar(value, lineno))
                except ValueError:
                    raise ConfigError("line %d: version must be an integer" % lineno)
            elif key == "default":
                data[key] = _scalar(value, lineno)
            elif key == "paths":
                if value not in ("", "{}"):
                    raise ConfigError("line %d: paths must be a mapping of levels" % lineno)
                paths = data[key] = {}
            else:
                raise ConfigError("line %d: unknown key %r" % (lineno, key))
            last_top = key
            continue

        if last_top != "paths" or paths is None:
            raise ConfigError("line %d: unexpected indentation" % lineno)

        if stripped == "-" or stripped.startswith("- "):
            if current_level is None or indent < level_indent:
                raise ConfigError("line %d: list item outside a level" % lineno)
            item = _scalar(stripped[1:], lineno)
            if not item:
                raise ConfigError("line %d: empty list item" % lineno)
            paths[current_level].append(item)
            continue

        key, sep, value = stripped.partition(":")
        key, value = key.strip(), value.strip()
        if not sep:
            raise ConfigError("line %d: expected 'level: [patterns]'" % lineno)
        if level_indent is None:
            level_indent = indent
        if indent != level_indent:
            raise ConfigError("line %d: inconsistent indentation" % lineno)
        if key not in LEVELS:
            raise ConfigError("line %d: unknown level %r (use critical, normal or low)" % (lineno, key))
        if key in paths:
            raise ConfigError("line %d: duplicate level %r" % (lineno, key))
        if value == "":
            paths[key] = []
            current_level = key
        else:
            paths[key] = _flow_list(value, lineno)
            current_level = None

    if data.get("version") != 1:
        raise ConfigError("version must be 1")
    if data.get("default") != "critical":
        raise ConfigError("default must be critical: anything unclassified is critical")
    if paths is None:
        raise ConfigError("missing paths")
    for level in LEVELS:
        paths.setdefault(level, [])
    return data


def load_config(root=".", config=None, config_ref=None):
    if config_ref:
        rel = config or CONFIG_NAME
        try:
            text = git(root, "show", "%s:%s" % (config_ref, rel))
        except RuntimeError as exc:
            raise ConfigError("cannot read %s from %s: %s" % (rel, config_ref, exc))
        return parse_config(text)
    path = config or os.path.join(root, CONFIG_NAME)
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return parse_config(fh.read())
    except OSError as exc:
        raise ConfigError("cannot read %s: %s" % (path, exc))


# ---- matching ---------------------------------------------------------------

def _translate(pattern):
    out, i = [], 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pattern.startswith("/**", i) and i + 3 == len(pattern):
            out.append("(?:/.*)?")
            i += 3
        elif pattern.startswith("**", i):
            out.append(".*")
            i += 2
        elif pattern[i] == "*":
            out.append("[^/]*")
            i += 1
        elif pattern[i] == "?":
            out.append("[^/]")
            i += 1
        elif pattern[i] == "[" and "]" in pattern[i + 1:]:
            end = pattern.index("]", i + 1)
            body = pattern[i + 1:end]
            if body.startswith("!"):
                body = "^" + body[1:]
            out.append("[%s]" % body.replace("\\", "\\\\"))
            i = end + 1
        else:
            out.append(re.escape(pattern[i]))
            i += 1
    return "".join(out)


_CACHE = {}


def glob_regex(pattern):
    """agent-risk.yml glob: anchored at the repository root; ** spans directories."""
    if pattern not in _CACHE:
        p = pattern.strip()
        if p.startswith("./"):
            p = p[2:]
        p = p.lstrip("/")
        if p.endswith("/"):
            p += "**"
        _CACHE[pattern] = re.compile("^" + _translate(p) + "$")
    return _CACHE[pattern]


def normalize(path):
    path = path.replace("\\", "/")
    while path.startswith("./"):
        path = path[2:]
    return path.lstrip("/")


def classify_path(path, config):
    """Return (level, reasons) for one repository-relative path."""
    path = normalize(path)
    matches = []
    for level in LEVELS:
        for pattern in config["paths"][level]:
            if glob_regex(pattern).match(path):
                matches.append((level, pattern))
    for pattern in MANDATORY_CRITICAL:
        if glob_regex(pattern).match(path):
            matches.append(("critical", pattern + " (mandatory)"))
    if not matches:
        return "critical", ["unclassified (default: critical)"]
    level = max((m[0] for m in matches), key=RANK.get)
    return level, [p for lvl, p in matches if lvl == level]


def classify_files(paths, config):
    files = []
    for path in paths:
        level, reasons = classify_path(path, config)
        files.append({"path": normalize(path), "level": level, "reasons": reasons})
    if not files:
        return {"level": "critical", "reason": "no changed files: indeterminate", "files": []}
    level = max((f["level"] for f in files), key=RANK.get)
    return {"level": level, "reason": "highest file level", "files": files}


# ---- git --------------------------------------------------------------------

def git(root, *args):
    proc = subprocess.run(
        ["git", "-C", root] + list(args),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "git %s failed" % " ".join(args))
    return proc.stdout


def _name_status(output):
    tokens = [t for t in output.split("\0") if t]
    paths, i = [], 0
    while i < len(tokens):
        status = tokens[i]
        i += 1
        count = 2 if status[:1] in ("R", "C") else 1
        paths.extend(tokens[i:i + count])
        i += count
    return paths


def changed_files(root, base, head=None):
    """Files changed from the merge base of BASE. Without HEAD, includes local changes."""
    if head:
        return sorted(set(_name_status(git(root, "diff", "--name-status", "-z", "-M", "%s...%s" % (base, head)))))
    files = set(_name_status(git(root, "diff", "--name-status", "-z", "-M", "%s...HEAD" % base)))
    files.update(_name_status(git(root, "diff", "--name-status", "-z", "-M", "HEAD")))
    files.update(t for t in git(root, "ls-files", "--others", "--exclude-standard", "-z").split("\0") if t)
    return sorted(files)


def tracked_files(root):
    try:
        return [t for t in git(root, "ls-files", "-z").split("\0") if t]
    except RuntimeError:
        found = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d != ".git" and not os.path.islink(os.path.join(dirpath, d))]
            for name in filenames:
                found.append(os.path.relpath(os.path.join(dirpath, name), root).replace(os.sep, "/"))
        return sorted(found)


# ---- CODEOWNERS -------------------------------------------------------------

def codeowners_regex(pattern):
    anchored = pattern.startswith("/") or "/" in pattern.rstrip("/")
    p = pattern.lstrip("/").rstrip("/")
    prefix = "" if anchored else "(?:.*/)?"
    return re.compile("^" + prefix + _translate(p) + "(?:/.*)?$")


def parse_codeowners(text):
    rules = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        line = re.split(r"\s+#", line, 1)[0]
        parts = line.split()
        rules.append((parts[0], codeowners_regex(parts[0]), parts[1:]))
    return rules


def owners_for(path, rules):
    owners = None
    for _, regex, rule_owners in rules:
        if regex.match(path):
            owners = rule_owners
    return owners


def find_codeowners(root):
    for rel in CODEOWNERS_LOCATIONS:
        if os.path.isfile(os.path.join(root, rel)):
            return os.path.join(root, rel)
    return None


# ---- validate ---------------------------------------------------------------

def validate(root, config_path=None, codeowners_path=None):
    errors, warnings = [], []
    try:
        config = load_config(root, config_path)
    except ConfigError as exc:
        return [str(exc)], []
    files = tracked_files(root)

    seen = {}
    for level in LEVELS:
        for pattern in config["paths"][level]:
            if pattern in seen and seen[pattern] != level:
                warnings.append("pattern %r is listed as %s and %s; the highest level wins" % (pattern, seen[pattern], level))
            seen[pattern] = level
            regex = glob_regex(pattern)
            if not any(regex.match(f) for f in files):
                warnings.append("pattern %r (%s) matches no tracked files" % (pattern, level))

    codeowners_path = codeowners_path or find_codeowners(root)
    critical = [f for f in files if classify_path(f, config)[0] == "critical"]
    if not codeowners_path:
        warnings.append("no CODEOWNERS file: critical paths have no responsible owner")
    else:
        try:
            with open(codeowners_path, "r", encoding="utf-8") as fh:
                rules = parse_codeowners(fh.read())
        except OSError as exc:
            errors.append("cannot read %s: %s" % (codeowners_path, exc))
            rules = []
        unowned = [f for f in critical if not owners_for(f, rules)]
        if unowned:
            sample = ", ".join(unowned[:10]) + (" ... and %d more" % (len(unowned) - 10) if len(unowned) > 10 else "")
            warnings.append("%d critical files have no owner in CODEOWNERS: %s" % (len(unowned), sample))
    return errors, warnings


# ---- lint-files (low risk) ---------------------------------------------------

def lint_file(root, rel):
    path = os.path.join(root, rel)
    if os.path.islink(path) or not os.path.isfile(path):
        return None  # deleted, renamed away or a symlink: nothing to read
    if SECRET_RE.search(rel) and not ENV_TEMPLATE_RE.search(rel):
        return "looks like a secret file; low-risk changes must not touch it"
    if os.path.getsize(path) > MAX_LINT_SIZE:
        return "larger than %d bytes" % MAX_LINT_SIZE
    ext = os.path.splitext(rel)[1].lower()
    with open(path, "rb") as fh:
        data = fh.read()
    if ext not in TEXT_EXTS:
        return None
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return "not valid UTF-8"
    if CONFLICT_RE.search(text):
        return "contains merge conflict markers"
    if ext == ".json":
        try:
            json.loads(text)
        except ValueError as exc:
            return "invalid JSON: %s" % exc
    elif ext in (".yml", ".yaml"):
        try:
            import yaml  # optional; not required
        except ImportError:
            for n, line in enumerate(text.splitlines(), 1):
                if line[: len(line) - len(line.lstrip())].find("\t") >= 0:
                    return "tab indentation on line %d" % n
        else:
            try:
                list(yaml.safe_load_all(text))
            except yaml.YAMLError as exc:
                return "invalid YAML: %s" % exc
    elif ext == ".toml":
        try:
            import tomllib
        except ImportError:
            return None
        try:
            tomllib.loads(text)
        except tomllib.TOMLDecodeError as exc:
            return "invalid TOML: %s" % exc
    return None


# ---- CLI --------------------------------------------------------------------

def _paths_from(args):
    if args.paths:
        return list(args.paths)
    if args.base:
        return changed_files(args.root, args.base, args.head)
    raise RuntimeError("give paths or --base")


def cmd_classify(args):
    try:
        config = load_config(args.root, args.config, args.config_ref)
        result = classify_files(_paths_from(args), config)
    except (ConfigError, RuntimeError) as exc:
        result = {"level": "critical", "reason": "indeterminate: %s" % exc, "files": []}
    if args.output == "level":
        print(result["level"])
    elif args.output == "json":
        print(json.dumps(result, indent=2))
    else:
        print("risk: %s (%s)" % (result["level"], result["reason"]))
        for f in result["files"]:
            print("  %-8s %s  [%s]" % (f["level"], f["path"], "; ".join(f["reasons"])))
    return 0


def cmd_validate(args):
    errors, warnings = validate(args.root, args.config, args.codeowners)
    if args.output == "json":
        print(json.dumps({"errors": errors, "warnings": warnings}, indent=2))
    else:
        for e in errors:
            print("ERROR: %s" % e)
        for w in warnings:
            print("WARNING: %s" % w)
    if errors or (args.strict and warnings):
        if args.output != "json":
            print("VERIFY_FAIL: risk config")
        return 1
    if args.output != "json":
        print("risk config OK")
    return 0


def cmd_lint_files(args):
    try:
        paths = _paths_from(args)
    except RuntimeError as exc:
        print("VERIFY_ENV: verify-low cannot list changed files: %s" % exc)
        return 1
    failures = 0
    for rel in paths:
        problem = lint_file(args.root, normalize(rel))
        if problem:
            failures += 1
            print("VERIFY_FAIL: verify-low %s: %s" % (rel, problem))
    if failures:
        return 1
    print("verify-low: %d files checked" % len(paths))
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="agent-workflow risk classifier")
    sub = parser.add_subparsers(dest="command")

    def common(p, outputs):
        p.add_argument("--root", default=".", help="repository root (default: .)")
        p.add_argument("--config", help="path to agent-risk.yml (default: ROOT/agent-risk.yml)")
        p.add_argument("--output", choices=outputs, default=outputs[0])

    p = sub.add_parser("classify", help="classify paths or a diff")
    common(p, ("text", "level", "json"))
    p.add_argument("--config-ref", help="read agent-risk.yml from this git ref (for example the PR base)")
    p.add_argument("--base", help="diff against the merge base with this ref")
    p.add_argument("--head", help="diff BASE...HEAD instead of the working tree")
    p.add_argument("paths", nargs="*")
    p.set_defaults(func=cmd_classify)

    p = sub.add_parser("validate", help="validate agent-risk.yml and owners")
    common(p, ("text", "json"))
    p.add_argument("--codeowners", help="path to CODEOWNERS (default: GitHub lookup order)")
    p.add_argument("--strict", action="store_true", help="fail on warnings")
    p.set_defaults(func=cmd_validate)

    p = sub.add_parser("lint-files", help="minimal file-type checks for low-risk changes")
    p.add_argument("--root", default=".")
    p.add_argument("--base")
    p.add_argument("--head")
    p.add_argument("paths", nargs="*")
    p.set_defaults(func=cmd_lint_files)

    args = parser.parse_args(argv)
    if not args.command:
        parser.print_help()
        return 2
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())

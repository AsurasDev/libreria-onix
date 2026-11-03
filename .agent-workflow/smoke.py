#!/usr/bin/env python3
"""Read-only post-deploy smoke test (Python standard library only).

Sends GET requests only, never writes data:
  GET <BASE_URL>/health   must return 200 (and status ok/pass/healthy if JSON)
  GET <BASE_URL>/version  must return JSON whose "commit" matches the expected commit
  GET <BASE_URL><path>    for each --check path, must return 2xx

Exit 0 only when every check passes. Prints VERIFY_FAIL or VERIFY_ENV otherwise.

Usage: smoke.py --base-url URL [--expected-commit SHA] [--check /path ...]
       (BASE_URL and EXPECTED_COMMIT environment variables also work)
"""

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HEALTHY = {"ok", "pass", "healthy", "up"}
COMMIT_KEYS = ("commit", "sha", "git_sha", "gitCommit")


def fetch(url, timeout):
    request = urllib.request.Request(url, method="GET", headers={"User-Agent": "agent-workflow-smoke"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read(1024 * 1024).decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, ""
    except (urllib.error.URLError, OSError) as exc:
        return None, str(getattr(exc, "reason", exc))


def local_commit():
    try:
        out = subprocess.run(["git", "rev-parse", "HEAD"], stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, universal_newlines=True, check=True)
        return out.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def same_commit(deployed, expected):
    deployed, expected = deployed.strip().lower(), expected.strip().lower()
    if len(deployed) < 7 or len(expected) < 7:
        return False
    return deployed.startswith(expected) or expected.startswith(deployed)


def main(argv=None):
    parser = argparse.ArgumentParser(description="read-only smoke test")
    parser.add_argument("--base-url", default=os.environ.get("BASE_URL", ""))
    parser.add_argument("--expected-commit", default=os.environ.get("EXPECTED_COMMIT", ""))
    parser.add_argument("--check", action="append", default=[], help="extra read-only GET path")
    parser.add_argument("--timeout", type=float, default=10)
    parser.add_argument("--retries", type=int, default=5)
    parser.add_argument("--interval", type=float, default=5)
    args = parser.parse_args(argv)

    base = args.base_url.strip().rstrip("/")
    if not base:
        print("VERIFY_ENV: verify-smoke needs BASE_URL (for example make verify-smoke BASE_URL=https://app.example.com)")
        return 1
    if urllib.parse.urlparse(base).scheme not in ("http", "https"):
        print("VERIFY_ENV: BASE_URL must start with http:// or https://")
        return 1
    expected = args.expected_commit.strip() or local_commit()
    if not expected:
        print("VERIFY_ENV: verify-smoke needs EXPECTED_COMMIT (the commit that should be deployed)")
        return 1

    status, body = None, ""
    for attempt in range(max(1, args.retries)):
        status, body = fetch(base + "/health", args.timeout)
        if status == 200:
            break
        if attempt + 1 < args.retries:
            time.sleep(args.interval)
    if status != 200:
        print("VERIFY_FAIL: verify-smoke /health returned %s" % (status if status else "no response (%s)" % body))
        return 1
    try:
        health = json.loads(body) if body.strip() else {}
    except ValueError:
        health = {}
    if isinstance(health, dict) and "status" in health and str(health["status"]).lower() not in HEALTHY:
        print("VERIFY_FAIL: verify-smoke /health status is %r" % health["status"])
        return 1
    print("PASS /health")

    status, body = fetch(base + "/version", args.timeout)
    if status != 200:
        print("VERIFY_FAIL: verify-smoke /version returned %s" % (status or "no response"))
        return 1
    try:
        version = json.loads(body)
    except ValueError:
        print("VERIFY_FAIL: verify-smoke /version is not JSON")
        return 1
    deployed = next((str(version[k]) for k in COMMIT_KEYS if isinstance(version, dict) and version.get(k)), "")
    if not deployed:
        print("VERIFY_FAIL: verify-smoke /version has no commit field")
        return 1
    if not same_commit(deployed, expected):
        print("VERIFY_FAIL: verify-smoke deployed commit %s does not match expected %s" % (deployed, expected))
        return 1
    print("PASS /version (commit %s)" % deployed)

    for path in args.check:
        path = path if path.startswith("/") else "/" + path
        status, _ = fetch(base + path, args.timeout)
        if status is None or not 200 <= status < 300:
            print("VERIFY_FAIL: verify-smoke %s returned %s" % (path, status or "no response"))
            return 1
        print("PASS %s" % path)

    print("verify-smoke passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())

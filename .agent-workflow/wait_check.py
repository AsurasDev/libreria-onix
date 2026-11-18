#!/usr/bin/env python3
"""Wait for a GitHub check run on a commit (Python standard library only).

CI uses it so the Docker quality gate runs once per commit: the quality-gate job
in quality.yml runs it, and verify-pr / verify-full wait for that result on the
same SHA instead of building and running the gate again.

Usage:
  wait_check.py --check quality-gate --sha SHA [--repo OWNER/NAME]
                [--timeout-minutes 110] [--interval 30]

Environment: GITHUB_TOKEN or GH_TOKEN (checks: read), GITHUB_REPOSITORY.
Exit 0 only when the latest run of that check completed with success.
Prints VERIFY_FAIL when it failed, was cancelled or did not finish in time,
and VERIFY_ENV when the token, repository or SHA is missing.
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.github.com"
PASS = {"success"}


def latest(runs):
    """The most recent run of the check; re-runs replace earlier attempts."""
    return max(runs, key=lambda r: (r.get("started_at") or "", r.get("id") or 0)) if runs else None


def decide(runs):
    """-> ("pass" | "fail" | "wait", detail). Pure function, no network."""
    run = latest(runs)
    if run is None:
        return "wait", "no check run yet"
    if run.get("status") != "completed":
        return "wait", "status %s" % run.get("status")
    conclusion = run.get("conclusion")
    if conclusion in PASS:
        return "pass", run.get("html_url") or ""
    return "fail", "conclusion %s %s" % (conclusion, run.get("html_url") or "")


def fetch(repo, sha, name, token):
    query = urllib.parse.urlencode({"check_name": name, "per_page": 100, "filter": "all"})
    request = urllib.request.Request(
        "%s/repos/%s/commits/%s/check-runs?%s" % (API, repo, sha, query),
        headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                 "User-Agent": "agent-workflow-wait-check"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode()).get("check_runs", [])


def main(argv=None, sleep=time.sleep, now=time.monotonic, fetcher=fetch):
    parser = argparse.ArgumentParser(description="wait for a check run")
    parser.add_argument("--check", default="quality-gate")
    parser.add_argument("--sha", default=os.environ.get("HEAD_SHA", ""))
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    parser.add_argument("--timeout-minutes", type=float, default=110)
    parser.add_argument("--interval", type=float, default=30)
    args = parser.parse_args(argv)
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""
    missing = [n for n, v in (("GITHUB_TOKEN", token), ("--repo", args.repo), ("--sha", args.sha)) if not v]
    if missing:
        print("VERIFY_ENV: wait-check needs %s" % ", ".join(missing))
        return 1
    deadline = now() + args.timeout_minutes * 60
    errors = 0
    while True:
        try:
            state, detail = decide(fetcher(args.repo, args.sha, args.check, token))
            errors = 0
        except (urllib.error.URLError, OSError, ValueError) as exc:
            errors += 1
            state, detail = "wait", "API error %s" % exc
            if errors >= 5:
                print("VERIFY_FAIL: wait-check could not read %s for %s: %s" % (args.check, args.sha[:12], exc))
                return 1
        if state == "pass":
            print("PASS %s on %s %s" % (args.check, args.sha[:12], detail))
            return 0
        if state == "fail":
            print("VERIFY_FAIL: %s on %s: %s" % (args.check, args.sha[:12], detail))
            return 1
        if now() >= deadline:
            print("VERIFY_FAIL: %s on %s did not finish in %.0f min (%s)" % (args.check, args.sha[:12], args.timeout_minutes, detail))
            return 1
        print("waiting for %s on %s: %s" % (args.check, args.sha[:12], detail), flush=True)
        sleep(args.interval)


if __name__ == "__main__":
    sys.exit(main())

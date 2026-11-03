#!/usr/bin/env python3
"""Update the Status field of a GitHub user Project from repository events.

Python standard library only. Runs in .github/workflows/project-status.yml,
always from the default branch, never with code from a pull request.

Statuses: Backlog, Design, Ready, In Progress, In Review, Final Verification,
In Production, Done.

Environment:
  PROJECT_TOKEN    token with access to the user Project (only in this workflow)
  GITHUB_TOKEN     workflow token for repository reads and the blocked comment
  PROJECT_OWNER    user that owns the Project
  PROJECT_NUMBER   Project number
  GITHUB_REPOSITORY, GITHUB_EVENT_NAME, GITHUB_EVENT_PATH (set by Actions)

Use --dry-run to print the decision without calling any API.
"""

import argparse
import json
import os
import sys
import urllib.request

STATUSES = (
    "Backlog", "Design", "Ready", "In Progress", "In Review",
    "Final Verification", "In Production", "Done",
)
API = "https://api.github.com"


class Decision(object):
    def __init__(self, kind=None, number=None, status=None, linked=False, check_blocked=False,
                 needs_verify_full_check=False, error=None):
        self.kind = kind            # "issue" or "pr"
        self.number = number
        self.status = status
        self.linked = linked        # also update issues the PR closes
        self.check_blocked = check_blocked
        self.needs_verify_full_check = needs_verify_full_check
        self.error = error

    def as_dict(self):
        return {k: v for k, v in self.__dict__.items() if v not in (None, False)}


def _pr_open_status(pr):
    return "In Progress" if pr.get("draft") else "In Review"


def decide(event_name, payload):
    """Map an event to a Decision. Pure function; no network."""
    action = payload.get("action")
    label = (payload.get("label") or {}).get("name")

    if event_name == "issues":
        number = payload["issue"]["number"]
        if action in ("opened", "reopened"):
            return Decision("issue", number, "Backlog")
        if action == "labeled":
            if label == "needs-design":
                return Decision("issue", number, "Design")
            if label == "agent-ready":
                return Decision("issue", number, "Ready")
            if label == "blocked":
                return Decision("issue", number, check_blocked=True)
        if action == "unlabeled" and label == "agent-ready":
            labels = {l["name"] for l in payload["issue"].get("labels", [])}
            return Decision("issue", number, "Design" if "needs-design" in labels else "Backlog")
        return Decision()

    if event_name in ("pull_request", "pull_request_target"):
        pr = payload["pull_request"]
        number = pr["number"]
        if action in ("opened", "reopened", "converted_to_draft", "ready_for_review", "synchronize"):
            # A new push sends the PR back from Final Verification to review.
            return Decision("pr", number, _pr_open_status(pr), linked=True)
        if action == "labeled" and label == "ready-to-merge":
            return Decision("pr", number, "Final Verification", linked=True)
        if action == "unlabeled" and label == "ready-to-merge":
            return Decision("pr", number, _pr_open_status(pr), linked=True)
        if action == "labeled" and label == "blocked":
            return Decision("pr", number, check_blocked=True)
        if action == "closed" and pr.get("merged"):
            return Decision("pr", number, "In Production", linked=True)
        return Decision()

    if event_name == "workflow_run":
        run = payload["workflow_run"]
        if run.get("conclusion") == "failure" and run.get("pull_requests"):
            return Decision("pr", run["pull_requests"][0]["number"], "In Review", linked=True,
                            needs_verify_full_check=True)
        return Decision()

    if event_name == "workflow_dispatch":
        inputs = payload.get("inputs") or {}
        if str(inputs.get("smoke_passed")).lower() != "true" or str(inputs.get("observed")).lower() != "true":
            return Decision(error="Done requires smoke_passed=true and observed=true")
        kind = inputs.get("kind") or "issue"
        return Decision(kind, int(inputs["number"]), "Done", linked=(kind == "pr"))

    return Decision()


def has_blocked_reason(comments):
    return any((c.get("body") or "").strip().lower().startswith("blocked:") for c in comments)


# ---- API --------------------------------------------------------------------

def _request(url, token, data=None, method=None):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "agent-workflow-project-status"}
    if token:
        headers["Authorization"] = "Bearer " + token
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method or ("POST" if body else "GET"))
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode() or "null")


def graphql(token, query, variables):
    result = _request(API + "/graphql", token, {"query": query, "variables": variables})
    if result.get("errors"):
        raise RuntimeError(json.dumps(result["errors"]))
    return result["data"]


def project_field(token, owner, number):
    data = graphql(token, """
      query($owner: String!, $number: Int!) {
        user(login: $owner) { projectV2(number: $number) {
          id
          field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } }
        } }
      }""", {"owner": owner, "number": number})
    project = data["user"]["projectV2"]
    if not project or not project.get("field"):
        raise RuntimeError("Project %s/%s or its Status field was not found" % (owner, number))
    options = {o["name"]: o["id"] for o in project["field"]["options"]}
    missing = [s for s in STATUSES if s not in options]
    if missing:
        raise RuntimeError("Status field is missing options: %s" % ", ".join(missing))
    return project["id"], project["field"]["id"], options


def content_node(token, repo, kind, number):
    owner, name = repo.split("/")
    field = "pullRequest" if kind == "pr" else "issue"
    extra = "closingIssuesReferences(first: 20) { nodes { id number } }" if kind == "pr" else ""
    data = graphql(token, """
      query($owner: String!, $name: String!, $number: Int!) {
        repository(owner: $owner, name: $name) { %s(number: $number) { id %s } }
      }""" % (field, extra), {"owner": owner, "name": name, "number": number})
    node = data["repository"][field]
    linked = [n["id"] for n in node.get("closingIssuesReferences", {}).get("nodes", [])] if kind == "pr" else []
    return node["id"], linked


def set_status(token, project_id, field_id, option_id, content_id):
    item = graphql(token, """
      mutation($project: ID!, $content: ID!) {
        addProjectV2ItemById(input: {projectId: $project, contentId: $content}) { item { id } }
      }""", {"project": project_id, "content": content_id})["addProjectV2ItemById"]["item"]["id"]
    graphql(token, """
      mutation($project: ID!, $item: ID!, $field: ID!, $option: String!) {
        updateProjectV2ItemFieldValue(input: {projectId: $project, itemId: $item, fieldId: $field,
          value: {singleSelectOptionId: $option}}) { projectV2Item { id } }
      }""", {"project": project_id, "item": item, "field": field_id, "option": option_id})


def verify_full_failed(repo, run_id, token):
    jobs = _request("%s/repos/%s/actions/runs/%s/jobs?per_page=100" % (API, repo, run_id), token)
    return any(j["name"] == "verify-full" and j.get("conclusion") == "failure" for j in jobs.get("jobs", []))


def pr_labels(repo, number, token):
    pr = _request("%s/repos/%s/pulls/%s" % (API, repo, number), token)
    return {l["name"] for l in pr.get("labels", [])}


def main(argv=None):
    parser = argparse.ArgumentParser(description="update Project Status from events")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--event-name", default=os.environ.get("GITHUB_EVENT_NAME", ""))
    parser.add_argument("--event-path", default=os.environ.get("GITHUB_EVENT_PATH", ""))
    args = parser.parse_args(argv)

    with open(args.event_path, "r", encoding="utf-8") as fh:
        payload = json.load(fh)
    decision = decide(args.event_name, payload)
    if args.dry_run:
        print(json.dumps(decision.as_dict(), sort_keys=True))
        return 1 if decision.error else 0
    if decision.error:
        print("::error::%s" % decision.error)
        return 1
    if not decision.status and not decision.check_blocked:
        print("No status change for %s/%s" % (args.event_name, payload.get("action")))
        return 0

    repo = os.environ["GITHUB_REPOSITORY"]
    gh_token = os.environ.get("GITHUB_TOKEN", "")

    if decision.check_blocked:
        comments = _request("%s/repos/%s/issues/%s/comments?per_page=100" % (API, repo, decision.number), gh_token)
        if has_blocked_reason(comments):
            print("blocked: reason comment found")
            return 0
        _request("%s/repos/%s/issues/%s/comments" % (API, repo, decision.number), gh_token,
                 {"body": "The `blocked` label needs a comment that starts with `Blocked:` and explains the reason."})
        print("::error::blocked label without a 'Blocked:' reason comment")
        return 1

    if decision.needs_verify_full_check:
        run_id = payload["workflow_run"]["id"]
        if not verify_full_failed(repo, run_id, gh_token) or "ready-to-merge" not in pr_labels(repo, decision.number, gh_token):
            print("verify failed without a final verification in progress; no status change")
            return 0

    token = os.environ.get("PROJECT_TOKEN", "")
    owner = os.environ.get("PROJECT_OWNER", "")
    number = os.environ.get("PROJECT_NUMBER", "")
    if not token or not owner or not number:
        print("::error::PROJECT_TOKEN, PROJECT_OWNER and PROJECT_NUMBER are required")
        return 1
    project_id, field_id, options = project_field(token, owner, int(number))
    content_id, linked = content_node(token, repo, decision.kind, decision.number)
    targets = [content_id] + (linked if decision.linked else [])
    for target in targets:
        set_status(token, project_id, field_id, options[decision.status], target)
    print("Status -> %s for %s #%s (%d items)" % (decision.status, decision.kind, decision.number, len(targets)))
    return 0


if __name__ == "__main__":
    sys.exit(main())

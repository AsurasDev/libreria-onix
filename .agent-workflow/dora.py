#!/usr/bin/env python3
"""Record DORA metrics as fields of the GitHub user Project, for its Insights charts.

Python standard library only. Runs in .github/workflows/dora.yml, always from the
default branch, never with code from a pull request.

A deployment is a pull request merged into the default branch (Railway deploys it).
An incident is an issue with the `incident` label. Fields written on each item:

  DORA              Despliegue | Incidente
  Semana            ISO week of the merge or of the incident report, e.g. 2026-W45
  Lead time (h)     first commit of the PR -> merge
  Recuperación (h)  incident opened -> closed (cleared while it is open)

Change failure rate is incidents / deployments per Semana; Insights cannot divide,
so a stacked chart shows both counts.

Environment:
  PROJECT_TOKEN    token with access to the user Project and read access to the repo
  PROJECT_OWNER    user that owns the Project
  PROJECT_NUMBER   Project number
  GITHUB_REPOSITORY, GITHUB_EVENT_NAME, GITHUB_EVENT_PATH (set by Actions)

workflow_dispatch backfills every merged pull request and incident. Use --dry-run
to show which operation the event would trigger without calling any API.
"""

import argparse
import datetime
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from statistics import mean

from project_status import graphql

INCIDENT_LABEL = "incident"
DORA_FIELD, WEEK_FIELD = "DORA", "Semana"
LEAD_FIELD, RECOVERY_FIELD = "Lead time (h)", "Recuperación (h)"
DEPLOY, INCIDENT = "Despliegue", "Incidente"
WEEK_SUMMARY, MONTH_SUMMARY = "Resumen semanal", "Resumen mensual"
MERGES_FIELD, INCIDENTS_FIELD = "PR fusionados", "Incidentes registrados"


def parse_time(value):
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))


def week_label(value):
    year, week, _ = parse_time(value).isocalendar()
    return "%d-W%02d" % (year, week)


def hours_between(start, end):
    return round((parse_time(end) - parse_time(start)).total_seconds() / 3600, 1)


def deploy_record(pr):
    """pr: number, mergedAt, createdAt and the authoredDate of its first commit (or None)."""
    start = pr.get("firstCommitAt") or pr["createdAt"]
    return {"kind": "pr", "number": pr["number"], "dora": DEPLOY, "week": week_label(pr["mergedAt"]),
            "month": parse_time(pr["mergedAt"]).strftime("%Y-%m"),
            "lead": hours_between(start, pr["mergedAt"])}


def incident_record(issue):
    closed = issue.get("closedAt") if issue.get("state", "").upper() == "CLOSED" else None
    return {"kind": "issue", "number": issue["number"], "dora": INCIDENT, "week": week_label(issue["createdAt"]),
            "month": parse_time(issue["createdAt"]).strftime("%Y-%m"),
            "recovery": hours_between(issue["createdAt"], closed) if closed else None}


def period_summaries(records):
    periods = defaultdict(list)
    for row in records:
        periods[(WEEK_SUMMARY, row["week"])].append(row)
        periods[(MONTH_SUMMARY, row["month"])].append(row)
    for (kind, period), rows in sorted(periods.items()):
        merges = [row["lead"] for row in rows if row["dora"] == DEPLOY]
        incidents = [row["recovery"] for row in rows if row["dora"] == INCIDENT]
        recoveries = [hours for hours in incidents if hours is not None]
        yield f"DORA · {kind} · {period}", kind, {
            MERGES_FIELD: len(merges), INCIDENTS_FIELD: len(incidents),
            LEAD_FIELD: round(mean(merges), 1) if merges else None,
            RECOVERY_FIELD: round(mean(recoveries), 1) if recoveries else None,
        }


def decide(event_name, payload, default_branch="main"):
    """Map an event to what must be recorded. Pure function; no network.

    Returns a push range, an incident number, or an action without arguments."""
    action = payload.get("action")
    if event_name == "workflow_dispatch":
        number = (payload.get("inputs") or {}).get("incident_number")
        if number and int(number) > 0:
            return "issue", int(number)
        return "backfill", None
    if (event_name == "push" and payload.get("ref") == "refs/heads/" + default_branch
            and not (payload.get("created") or payload.get("deleted"))):
        return "push", (payload["before"], payload["after"])
    if event_name == "issues":
        issue = payload["issue"]
        labels = {l["name"] for l in issue.get("labels", [])}
        label = (payload.get("label") or {}).get("name")
        if action == "labeled" and label == INCIDENT_LABEL:
            return "issue", issue["number"]
        if action in ("opened", "closed", "reopened") and INCIDENT_LABEL in labels:
            return "issue", issue["number"]
    return "none", None


# ---- API --------------------------------------------------------------------

PR_FIELDS = "id number createdAt mergedAt commits(first: 1) { nodes { commit { authoredDate } } }"
ISSUE_FIELDS = "id number createdAt closedAt state"


def _pr_dict(node):
    commits = node["commits"]["nodes"]
    return dict(node, firstCommitAt=commits[0]["commit"]["authoredDate"] if commits else None)


def fetch_one(token, repo, kind, number):
    owner, name = repo.split("/")
    field, fields = ("pullRequest", PR_FIELDS) if kind == "pr" else (
        "issue", ISSUE_FIELDS + " labels(first: 100) { nodes { name } }")
    data = graphql(token, """
      query($owner: String!, $name: String!, $number: Int!) {
        repository(owner: $owner, name: $name) { %s(number: $number) { %s } }
      }""" % (field, fields), {"owner": owner, "name": name, "number": number})
    repository = data["repository"]
    if not repository or not repository.get(field):
        raise RuntimeError("%s #%s is not readable: PROJECT_TOKEN needs read access to %s" % (kind, number, repo))
    node = repository[field]
    if kind == "issue" and not any(label["name"] == INCIDENT_LABEL for label in node["labels"]["nodes"]):
        raise RuntimeError("Issue #%s must have the incident label" % number)
    return node["id"], (deploy_record(_pr_dict(node)) if kind == "pr" else incident_record(node))


def pushed_commits(before, after):
    if not all(re.fullmatch(r"[0-9a-f]{40}", sha) for sha in (before, after)):
        raise ValueError("The push must contain two Git commit SHAs")
    # Ignore parents from feature branches. The first-parent history contains the
    # commits that landed on the default branch, including squash and rebase tips.
    return subprocess.check_output(
        ["git", "rev-list", "--first-parent", "--reverse", before + ".." + after],
        text=True,
    ).splitlines()


def fetch_push(token, repo, default_branch, commits):
    owner, name = repo.split("/")
    found = {}
    for oid in commits:
        cursor = None
        while True:
            data = graphql(token, """
              query($owner: String!, $name: String!, $oid: GitObjectID!, $cursor: String) {
                repository(owner: $owner, name: $name) {
                  object(oid: $oid) { ... on Commit {
                    associatedPullRequests(first: 50, after: $cursor) {
                      pageInfo { hasNextPage endCursor }
                      nodes { baseRefName mergeCommit { oid } %s }
                    }
                  } }
                }
              }""" % PR_FIELDS, {"owner": owner, "name": name, "oid": oid, "cursor": cursor})
            commit = data["repository"]["object"]
            if not commit:
                raise RuntimeError("Cannot read pushed commit " + oid)
            page = commit["associatedPullRequests"]
            for node in page["nodes"]:
                if (node["mergedAt"] and node["baseRefName"] == default_branch
                        and (node["mergeCommit"] or {}).get("oid") == oid):
                    found[node["id"]] = deploy_record(_pr_dict(node))
            if not page["pageInfo"]["hasNextPage"]:
                break
            cursor = page["pageInfo"]["endCursor"]
    return list(found.items())


def fetch_all(token, repo, default_branch):
    owner, name = repo.split("/")
    found = []
    for connection, fields, extra in (
            ("pullRequests", PR_FIELDS, 'states: MERGED, baseRefName: "%s"' % default_branch),
            ("issues", ISSUE_FIELDS, 'labels: ["%s"]' % INCIDENT_LABEL)):
        cursor = None
        while True:
            data = graphql(token, """
              query($owner: String!, $name: String!, $cursor: String) {
                repository(owner: $owner, name: $name) {
                  %s(first: 50, after: $cursor, %s) { pageInfo { hasNextPage endCursor } nodes { %s } }
                }
              }""" % (connection, extra, fields), {"owner": owner, "name": name, "cursor": cursor})
            page = data["repository"][connection]
            for node in page["nodes"]:
                found.append((node["id"], deploy_record(_pr_dict(node)) if connection == "pullRequests"
                              else incident_record(node)))
            if not page["pageInfo"]["hasNextPage"]:
                break
            cursor = page["pageInfo"]["endCursor"]
    return found


class Project(object):
    """The Project fields this script writes, created on first use."""

    QUERY = """
      query($owner: String!, $number: Int!) {
        user(login: $owner) { projectV2(number: $number) { id fields(first: 50) { nodes {
          ... on ProjectV2Field { id name dataType }
          ... on ProjectV2SingleSelectField { id name dataType options { id name color description } }
        } } } }
      }"""

    def __init__(self, token, owner, number):
        self.token, self.owner, self.number = token, owner, number
        self._load()
        self.ensure_fields(((DORA_FIELD, "SINGLE_SELECT", [DEPLOY, INCIDENT]),
                            (WEEK_FIELD, "SINGLE_SELECT", []),
                            (LEAD_FIELD, "NUMBER", None), (RECOVERY_FIELD, "NUMBER", None)))

    def ensure_fields(self, fields):
        changed = False
        for name, data_type, options in fields:
            if name not in self.fields:
                self._create_field(name, data_type, options)
                changed = True
        if changed:
            self._load()

    def _load(self):
        project = graphql(self.token, self.QUERY, {"owner": self.owner, "number": self.number})["user"]["projectV2"]
        if not project:
            raise RuntimeError("Project %s/%s was not found" % (self.owner, self.number))
        self.id = project["id"]
        self.fields = {f["name"]: f for f in project["fields"]["nodes"] if f}

    def _create_field(self, name, data_type, options):
        field = {"projectId": self.id, "dataType": data_type, "name": name}
        if data_type == "SINGLE_SELECT":
            # GitHub needs at least one option; Semana gets each week as it appears.
            field["singleSelectOptions"] = [{"name": o, "color": "GRAY", "description": ""}
                                            for o in (options or ["(sin semana)"])]
        graphql(self.token, """
          mutation($input: CreateProjectV2FieldInput!) {
            createProjectV2Field(input: $input) { projectV2Field { ... on ProjectV2FieldCommon { id } } }
          }""", {"input": field})

    def option_id(self, field_name, option):
        field = self.fields[field_name]
        for existing in field["options"]:
            if existing["name"] == option:
                return existing["id"]
        # Keep every existing option id so items already set do not lose their value.
        options = [{"id": o["id"], "name": o["name"], "color": o["color"], "description": o["description"] or ""}
                   for o in field["options"]] + [{"name": option, "color": "BLUE", "description": ""}]
        options.sort(key=lambda o: o["name"])
        updated = graphql(self.token, """
          mutation($input: UpdateProjectV2FieldInput!) {
            updateProjectV2Field(input: $input) { projectV2Field {
              ... on ProjectV2SingleSelectField { options { id name color description } }
            } }
          }""", {"input": {"fieldId": field["id"], "singleSelectOptions": options}})
        field["options"] = updated["updateProjectV2Field"]["projectV2Field"]["options"]
        return next(o["id"] for o in field["options"] if o["name"] == option)

    def record(self, content_id, record):
        item = graphql(self.token, """
          mutation($project: ID!, $content: ID!) {
            addProjectV2ItemById(input: {projectId: $project, contentId: $content}) { item { id } }
          }""", {"project": self.id, "content": content_id})["addProjectV2ItemById"]["item"]["id"]
        values = [(DORA_FIELD, {"singleSelectOptionId": self.option_id(DORA_FIELD, record["dora"])}),
                  (WEEK_FIELD, {"singleSelectOptionId": self.option_id(WEEK_FIELD, record["week"])})]
        number_field = LEAD_FIELD if record["dora"] == DEPLOY else RECOVERY_FIELD
        number = record.get("lead") if record["dora"] == DEPLOY else record.get("recovery")
        values.append((number_field, {"number": number} if number is not None else None))
        self.set_values(item, values)

    def set_values(self, item, values):
        for name, value in values:
            variables = {"project": self.id, "item": item, "field": self.fields[name]["id"]}
            if value is None:
                graphql(self.token, """
                  mutation($project: ID!, $item: ID!, $field: ID!) {
                    clearProjectV2ItemFieldValue(input: {projectId: $project, itemId: $item, fieldId: $field}) {
                      projectV2Item { id }
                    }
                  }""", variables)
            else:
                graphql(self.token, """
                  mutation($project: ID!, $item: ID!, $field: ID!, $value: ProjectV2FieldValue!) {
                    updateProjectV2ItemFieldValue(input: {projectId: $project, itemId: $item, fieldId: $field,
                      value: $value}) { projectV2Item { id } }
                  }""", {**variables, "value": value})

    def record_summaries(self, summaries):
        self.ensure_fields(((MERGES_FIELD, "NUMBER", None), (INCIDENTS_FIELD, "NUMBER", None)))
        existing = {}
        cursor = None
        while True:
            data = graphql(self.token, """
              query($project: ID!, $cursor: String) {
                node(id: $project) { ... on ProjectV2 {
                  items(first: 100, after: $cursor) {
                    pageInfo { hasNextPage endCursor }
                    nodes { id content { ... on DraftIssue { title } } }
                  }
                } }
              }""", {"project": self.id, "cursor": cursor})["node"]["items"]
            for item in data["nodes"]:
                title = (item["content"] or {}).get("title")
                if title:
                    existing[title] = item["id"]
            if not data["pageInfo"]["hasNextPage"]:
                break
            cursor = data["pageInfo"]["endCursor"]

        for title, kind, numbers in summaries:
            item = existing.get(title)
            if item is None:
                item = graphql(self.token, """
                  mutation($input: AddProjectV2DraftIssueInput!) {
                    addProjectV2DraftIssue(input: $input) { projectItem { id } }
                  }""", {"input": {"projectId": self.id, "title": title}})["addProjectV2DraftIssue"]["projectItem"]["id"]
            values = [(DORA_FIELD, {"singleSelectOptionId": self.option_id(DORA_FIELD, kind)})]
            values.extend((field, {"number": number} if number is not None else None)
                          for field, number in numbers.items())
            self.set_values(item, values)
            print(f"Resumen DORA guardado: {title}")


def main(argv=None):
    parser = argparse.ArgumentParser(description="record DORA metrics in the Project")
    parser.add_argument("--summaries", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--event-name", default=os.environ.get("GITHUB_EVENT_NAME", ""))
    parser.add_argument("--event-path", default=os.environ.get("GITHUB_EVENT_PATH", ""))
    args = parser.parse_args(argv)

    with open(args.event_path, "r", encoding="utf-8") as fh:
        payload = json.load(fh)
    default_branch = (payload.get("repository") or {}).get("default_branch") or "main"
    action, argument = decide(args.event_name, payload, default_branch)
    if args.dry_run or action == "none":
        print(json.dumps({"action": action, ("range" if action == "push" else "number"): argument}))
        return 0

    token = os.environ.get("PROJECT_TOKEN", "")
    owner = os.environ.get("PROJECT_OWNER", "")
    project_number = os.environ.get("PROJECT_NUMBER", "")
    if not token or not owner or not project_number:
        print("::error::PROJECT_TOKEN, PROJECT_OWNER and PROJECT_NUMBER are required")
        return 1
    repo = os.environ["GITHUB_REPOSITORY"]
    if args.summaries:
        records = [record for _, record in fetch_all(token, repo, default_branch)]
        Project(token, owner, int(project_number)).record_summaries(period_summaries(records))
        return 0
    if action == "backfill":
        found = fetch_all(token, repo, default_branch)
    elif action == "push":
        found = fetch_push(token, repo, default_branch, pushed_commits(*argument))
    else:
        found = [fetch_one(token, repo, action, argument)]
    if not found:
        print("0 items recorded")
        return 0
    project = Project(token, owner, int(project_number))
    for content_id, record in found:
        project.record(content_id, record)
        print("DORA %s %s #%s %s %s" % (record["dora"], record["kind"], record["number"], record["week"],
                                         record.get("lead", record.get("recovery"))))
    print("%d items recorded" % len(found))
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a", encoding="utf-8") as fh:
            print("updated=true", file=fh)
    return 0


if __name__ == "__main__":
    sys.exit(main())

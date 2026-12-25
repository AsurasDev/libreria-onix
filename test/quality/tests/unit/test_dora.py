import importlib.util, sys
from pathlib import Path

import pytest

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
sys.path.insert(0,str(ROOT/'.agent-workflow'))
spec=importlib.util.spec_from_file_location('dora',ROOT/'.agent-workflow/dora.py')
dora=importlib.util.module_from_spec(spec);spec.loader.exec_module(dora)


def issue_event(action,labels=('incident',),label=None):
    payload={'action':action,'issue':{'number':7,'labels':[{'name':n} for n in labels]}}
    if label:payload['label']={'name':label}
    return payload


def test_only_updates_to_the_default_branch_are_processed():
    payload = {'ref': 'refs/heads/main', 'before': 'a' * 40, 'after': 'b' * 40}
    assert dora.decide('push', payload) == ('push', ('a' * 40, 'b' * 40))
    assert dora.decide('push', {**payload, 'ref': 'refs/heads/release'}) == ('none', None)
    assert dora.decide('push', {**payload, 'ref': 'refs/tags/main'}) == ('none', None)
    assert dora.decide('push', {**payload, 'created': True}) == ('none', None)
    assert dora.decide('push', {**payload, 'deleted': True}) == ('none', None)
    assert dora.decide('push', {**payload, 'ref': 'refs/heads/trunk'}, 'trunk')[0] == 'push'


def test_push_records_only_merges_landed_in_this_push(monkeypatch):
    def pull(number, oid, branch='main', merged_at='2026-11-06T22:00:00Z'):
        return {'id': f'p{number}', 'number': number, 'baseRefName': branch,
                'mergedAt': merged_at, 'mergeCommit': {'oid': oid},
                'createdAt': '2026-11-06T12:00:00Z', 'commits': {'nodes': []}}

    def page(nodes, cursor=None):
        return {'repository': {'object': {'associatedPullRequests': {
            'nodes': nodes, 'pageInfo': {'hasNextPage': cursor is not None, 'endCursor': cursor},
        }}}}

    pages = {
        ('first', None): page([pull(10, 'older'), pull(11, 'first', 'develop')], 'next'),
        ('first', 'next'): page([pull(12, 'first'), pull(13, 'first', merged_at=None)]),
        ('second', None): page([pull(12, 'first'), pull(14, 'second')]),
        ('direct-push', None): page([]),
    }
    monkeypatch.setattr(dora, 'graphql', lambda token, query, args: pages[args['oid'], args['cursor']])
    records = dora.fetch_push('token', 'owner/repo', 'main', ['first', 'second', 'direct-push'])
    assert [(item, record['number'], record['lead']) for item, record in records] == [
        ('p12', 12, 10.0), ('p14', 14, 10.0),
    ]


def test_only_issues_labeled_incident_are_incidents():
    assert dora.decide('issues',issue_event('labeled',label='incident'))==('issue',7)
    assert dora.decide('issues',issue_event('labeled',labels=('incident','bug'),label='bug'))==('none',None)
    for action in ('opened','closed','reopened'):
        assert dora.decide('issues',issue_event(action))==('issue',7)
        assert dora.decide('issues',issue_event(action,labels=('bug',)))==('none',None)
    assert dora.decide('workflow_dispatch',{})==('backfill',None)
    assert dora.decide('workflow_dispatch', {'inputs': {'incident_number': '7'}}) == ('issue', 7)
    assert dora.decide('workflow_dispatch', {'inputs': {'incident_number': '0'}}) == ('backfill', None)


def test_recording_a_single_issue_checks_its_incident_label(monkeypatch):
    issue = {'id': 'i', 'number': 7, 'createdAt': '2026-12-07T00:00:00Z',
             'state': 'OPEN', 'labels': {'nodes': []}}
    monkeypatch.setattr(dora, 'graphql', lambda *args: {'repository': {'issue': issue}})
    with pytest.raises(RuntimeError, match='must have the incident label'):
        dora.fetch_one('token', 'owner/repo', 'issue', 7)
    issue['labels']['nodes'].append({'name': 'incident'})
    assert dora.fetch_one('token', 'owner/repo', 'issue', 7)[1]['dora'] == 'Incidente'


def test_lead_time_starts_at_the_first_commit_and_week_is_the_iso_week_of_the_merge():
    record=dora.deploy_record({'number':18,'createdAt':'2026-11-06T12:00:00Z',
                               'firstCommitAt':'2026-11-05T22:00:00Z','mergedAt':'2026-11-06T22:21:14Z'})
    assert record=={'kind':'pr','number':18,'dora':'Despliegue','week':'2026-W45','month':'2026-11','lead':24.4}
    # Without commits the lead time falls back to the PR creation.
    assert dora.deploy_record({'number':1,'createdAt':'2026-11-06T12:00:00Z','firstCommitAt':None,
                               'mergedAt':'2026-11-06T13:30:00Z'})['lead']==1.5
    # ISO weeks cross the calendar year.
    assert dora.week_label('2027-01-01T10:00:00Z')=='2026-W53'


def test_recovery_is_measured_only_for_closed_incidents():
    closed=dora.incident_record({'number':7,'createdAt':'2026-11-02T10:00:00Z','closedAt':'2026-11-02T13:45:00Z','state':'CLOSED'})
    assert closed=={'kind':'issue','number':7,'dora':'Incidente','week':'2026-W45','month':'2026-11','recovery':3.8}
    reopened=dora.incident_record({'number':7,'createdAt':'2026-11-02T10:00:00Z','closedAt':'2026-11-02T13:45:00Z','state':'OPEN'})
    assert reopened['recovery'] is None


def test_periods_split_at_month_boundary_and_do_not_average_open_incidents():
    rows = [
        {'dora': dora.DEPLOY, 'week': '2026-W49', 'month': '2026-11', 'lead': 8},
        {'dora': dora.DEPLOY, 'week': '2026-W49', 'month': '2026-12', 'lead': 10},
        {'dora': dora.INCIDENT, 'week': '2026-W49', 'month': '2026-12', 'recovery': None},
        {'dora': dora.INCIDENT, 'week': '2026-W50', 'month': '2026-12', 'recovery': 2.5},
    ]
    fields = (dora.MERGES_FIELD, dora.INCIDENTS_FIELD, dora.LEAD_FIELD, dora.RECOVERY_FIELD)
    by_period = {title: values for title, _, values in dora.period_summaries(rows)}
    assert by_period == {
        'DORA · Resumen mensual · 2026-11': dict(zip(fields, (1, 0, 8, None))),
        'DORA · Resumen mensual · 2026-12': dict(zip(fields, (1, 2, 10, 2.5))),
        'DORA · Resumen semanal · 2026-W49': dict(zip(fields, (2, 1, 9, None))),
        'DORA · Resumen semanal · 2026-W50': dict(zip(fields, (0, 1, None, 2.5))),
    }


def test_summaries_reuse_existing_drafts_across_pages(monkeypatch):
    project = object.__new__(dora.Project)
    project.id, project.token = 'project', 'token'
    count_fields = []
    values = []
    draft_titles = []
    monkeypatch.setattr(project, 'ensure_fields', count_fields.extend)
    monkeypatch.setattr(project, 'option_id', lambda field, kind: kind)
    monkeypatch.setattr(project, 'set_values', lambda item, fields: values.append((item, dict(fields))))
    week_title = 'DORA · Resumen semanal · 2026-W49'
    month_title = 'DORA · Resumen mensual · 2026-12'

    def api(token, query, args):
        if 'addProjectV2DraftIssue' in query:
            title = args['input']['title']
            draft_titles.append(title)
            return {'addProjectV2DraftIssue': {'projectItem': {'id': 'new'}}}
        cursor = args['cursor']
        nodes = ([{'id': 'normal-pr', 'content': {}}, {'id': 'archived', 'content': None}] if cursor is None else
                 [{'id': 'existing', 'content': {'title': week_title}}])
        return {'node': {'items': {
            'nodes': nodes, 'pageInfo': {'hasNextPage': cursor is None, 'endCursor': 'page2'},
        }}}

    monkeypatch.setattr(dora, 'graphql', api)
    project.record_summaries([
        (week_title, dora.WEEK_SUMMARY, {dora.MERGES_FIELD: 3, dora.RECOVERY_FIELD: None}),
        (month_title, dora.MONTH_SUMMARY, {dora.MERGES_FIELD: 6}),
    ])
    assert {field for field, _, _ in count_fields} == {dora.MERGES_FIELD, dora.INCIDENTS_FIELD}
    assert draft_titles == [month_title]
    assert values == [
        ('existing', {dora.DORA_FIELD: {'singleSelectOptionId': dora.WEEK_SUMMARY},
                      dora.MERGES_FIELD: {'number': 3}, dora.RECOVERY_FIELD: None}),
        ('new', {dora.DORA_FIELD: {'singleSelectOptionId': dora.MONTH_SUMMARY},
                 dora.MERGES_FIELD: {'number': 6}}),
    ]

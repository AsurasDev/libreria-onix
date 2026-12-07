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
    assert record=={'kind':'pr','number':18,'dora':'Despliegue','week':'2026-W45','lead':24.4}
    # Without commits the lead time falls back to the PR creation.
    assert dora.deploy_record({'number':1,'createdAt':'2026-11-06T12:00:00Z','firstCommitAt':None,
                               'mergedAt':'2026-11-06T13:30:00Z'})['lead']==1.5
    # ISO weeks cross the calendar year.
    assert dora.week_label('2027-01-01T10:00:00Z')=='2026-W53'


def test_recovery_is_measured_only_for_closed_incidents():
    closed=dora.incident_record({'number':7,'createdAt':'2026-11-02T10:00:00Z','closedAt':'2026-11-02T13:45:00Z','state':'CLOSED'})
    assert closed=={'kind':'issue','number':7,'dora':'Incidente','week':'2026-W45','recovery':3.8}
    reopened=dora.incident_record({'number':7,'createdAt':'2026-11-02T10:00:00Z','closedAt':'2026-11-02T13:45:00Z','state':'OPEN'})
    assert reopened['recovery'] is None

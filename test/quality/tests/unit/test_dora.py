import importlib.util, sys
from pathlib import Path

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
sys.path.insert(0,str(ROOT/'.agent-workflow'))
spec=importlib.util.spec_from_file_location('dora',ROOT/'.agent-workflow/dora.py')
dora=importlib.util.module_from_spec(spec);spec.loader.exec_module(dora)


def pr_event(action='closed',merged=True,base='main'):
    return {'action':action,'pull_request':{'number':18,'merged':merged,'base':{'ref':base}}}


def issue_event(action,labels=('incident',),label=None):
    payload={'action':action,'issue':{'number':7,'labels':[{'name':n} for n in labels]}}
    if label:payload['label']={'name':label}
    return payload


def test_only_merges_into_the_default_branch_are_deployments():
    assert dora.decide('pull_request_target',pr_event())==('pr',18)
    assert dora.decide('pull_request_target',pr_event(merged=False))==('none',None)
    assert dora.decide('pull_request_target',pr_event(base='release'))==('none',None)
    assert dora.decide('pull_request_target',pr_event(base='trunk'),'trunk')==('pr',18)
    assert dora.decide('pull_request_target',pr_event(action='opened'))==('none',None)


def test_only_issues_labeled_incident_are_incidents():
    assert dora.decide('issues',issue_event('labeled',label='incident'))==('issue',7)
    assert dora.decide('issues',issue_event('labeled',labels=('incident','bug'),label='bug'))==('none',None)
    for action in ('opened','closed','reopened'):
        assert dora.decide('issues',issue_event(action))==('issue',7)
        assert dora.decide('issues',issue_event(action,labels=('bug',)))==('none',None)
    assert dora.decide('workflow_dispatch',{})==('backfill',None)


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

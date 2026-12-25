"""While main still carries the v1 policy, only its full verdict can certify a PR."""
import importlib
import json
import re
import shutil
import subprocess
import sys

import pytest
import yaml

from test_test_scope import RETIRED_WORKFLOWS, ROOT, SCRIPT, repo  # noqa: F401 (shared fixture)

V1_FULL = {'mode': 'full', 'components': [], 'pacts': [], 'integration_path': 'full',
           'reasons': ['Shared, configuration or unclassified path: .agent-workflow/project_status.py']}


def base_with_policy(root, git, plan):
    stub = 'import json\nprint(json.dumps(' + repr(plan) + '))\n'
    (root / '.agent-workflow/test_scope.py').write_text(stub)
    git('commit', '-qam', 'v1 base policy')
    base = git('rev-parse', 'HEAD').decode().strip()
    (root / 'app.py').write_text("print('branch change')\n")
    git('commit', '-qam', 'branch')
    return base


def trusted_plan(root, base):
    output = subprocess.check_output([sys.executable, str(SCRIPT), '--root', str(root), '--base', base,
                                      '--trusted-base', '--plan', '--head', 'HEAD'])
    return json.loads(output)


def test_v1_full_verdict_is_marked_as_bootstrap(repo):
    root, git, _ = repo
    base = base_with_policy(root, git, V1_FULL)
    assert trusted_plan(root, base) == {**V1_FULL, 'base_policy': 1, 'policy_revision': base}


@pytest.mark.parametrize('plan', [
    {'mode': 'component', 'components': ['test/quality'], 'reasons': []},
    {'mode': 'review-only', 'reasons': []},
    {'version': 2, 'mode': 'full', 'reasons': []},
    {'version': 3, 'mode': 'full', 'base_policy': 1, 'reasons': []},
])
def test_other_base_verdicts_stay_blocked(repo, plan):
    root, git, _ = repo
    result = trusted_plan(root, base_with_policy(root, git, plan))
    assert result['mode'] == 'blocked' and result['version'] == 2


def test_ci_accepts_bootstrap_only_when_it_matches_the_base_verdict():
    if not shutil.which('jq'):
        pytest.fail('jq is required to evaluate the CI plan check')
    steps = yaml.safe_load((RETIRED_WORKFLOWS / 'quality.yml').read_text())['jobs']['unit-coverage']['steps']
    script = next(step['run'] for step in steps if step.get('id') == 'plan')
    expression = re.search(r"base-plan\.json \\\s*'([^']+)'", script).group(1)

    def accepted(impact, base_plan):
        result = subprocess.run(['jq', '-e', '--arg', 'rev', 'r', '--argjson', 'base', json.dumps([base_plan]),
                                 expression], input=json.dumps(impact), text=True, capture_output=True)
        return result.returncode == 0

    bootstrap = {**V1_FULL, 'base_policy': 1, 'policy_revision': 'r'}
    assert accepted(bootstrap, V1_FULL)
    assert not accepted({**bootstrap, 'mode': 'component'}, {**V1_FULL, 'mode': 'component'})
    assert not accepted({**bootstrap, 'version': 1}, {**V1_FULL, 'version': 1})
    assert not accepted({**bootstrap, 'policy_revision': 'other'}, V1_FULL)
    assert not accepted(bootstrap, {**V1_FULL, 'reasons': []})
    v2 = {'version': 2, 'mode': 'component', 'reasons': []}
    assert accepted({**v2, 'policy_revision': 'r'}, v2)
    coverage = next(step['run'] for step in steps if step.get('name') == 'Measure selected coverage')
    assert 'if .base_policy == 1 then ""' in coverage


def test_bootstrap_runs_every_component_and_rejects_lookalikes(monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT / '.agent-workflow'))
    checks = importlib.import_module('selected_checks')
    from test_scope import COMPONENTS
    commands = []
    monkeypatch.setattr(checks.subprocess, 'run', lambda cmd, **kwargs: commands.append(cmd))
    checks.run_components({**V1_FULL, 'base_policy': 1})
    expected = {c + '/bookstore_imports' if c == 'apps/inventario' else c
                for c in COMPONENTS.values() if c != 'apps/pim'}
    assert {cmd[2] for cmd in commands} == expected
    assert all(cmd[3] == 'verify-quick' for cmd in commands)
    for plan in ({'mode': 'full'}, {'mode': 'full', 'base_policy': 1, 'version': 2}):
        with pytest.raises(RuntimeError, match='Unrecognized'):
            checks.run_components(plan)


def test_gate_certifies_a_bootstrap_plan_only_with_the_full_suite(monkeypatch):
    from quality import pr_gate
    plan = {**V1_FULL, 'base_policy': 1, 'policy_revision': 'base'}
    called = []
    monkeypatch.setattr(pr_gate, 'impact_plan', lambda base: plan)
    monkeypatch.setattr(pr_gate, 'validate_or_run', lambda *args: called.append(args))
    monkeypatch.setattr(sys, 'argv', ['pr_gate.py', 'check'])
    pr_gate.main()
    assert called == [('full', False, 'origin/main', plan)]
    monkeypatch.setattr(pr_gate, 'impact_plan', lambda base: {**plan, 'base_policy': 2})
    with pytest.raises(RuntimeError, match='Clasificación requerida'):
        pr_gate.main()


def test_bootstrap_receipt_runs_adapters_and_binds_the_plan(tmp_path, monkeypatch):
    from quality import pr_gate
    plan = {**V1_FULL, 'base_policy': 1, 'policy_revision': 'base'}
    commands = []
    monkeypatch.setattr(pr_gate, 'STATE', tmp_path)
    monkeypatch.setattr(pr_gate, 'RECEIPT', tmp_path / 'receipt.json')
    monkeypatch.setattr(pr_gate, 'fingerprint', lambda: 'source')
    monkeypatch.setattr(pr_gate, 'record_free_fingerprint', lambda: 'record-free')
    monkeypatch.setattr(pr_gate, 'git', lambda *args: 'head')
    monkeypatch.setattr(pr_gate, 'require_coverage', lambda expected=None: 'digest')
    monkeypatch.setattr(pr_gate.subprocess, 'run', lambda cmd, **kwargs: commands.append(cmd))
    pr_gate.validate_or_run('full', True, 'origin/main', plan)
    assert commands[0][1:] == ['.agent-workflow/selected_checks.py', '--base', 'origin/main']
    assert commands[1][2:] == ['all', '--path', 'full']
    receipt = json.loads((tmp_path / 'receipt.json').read_text())
    assert pr_gate.valid_receipt(receipt, 'source', 'full', plan=plan)
    assert not pr_gate.valid_receipt(receipt, 'source', 'full', plan={**plan, 'policy_revision': 'other'})
    with pytest.raises(RuntimeError, match='Invalid bootstrap plan'):
        pr_gate.validate_or_run('core', True, 'origin/main', plan)

"""Selection regressions: isolated apps, transitive dependencies and contracts."""
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location('impact_policy', ROOT/'.agent-workflow/test_scope.py')
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)


@pytest.mark.parametrize('store', policy.STORES)
def test_isolated_storefront_uses_its_own_checks_and_consumer_pact(store):
    plan = policy.plan_paths([
        f'apps/libreria/frontends/{store}/src/modules/common/components/button/index.tsx',
        'docs/runbooks/production.md',
    ])
    assert plan['mode'] == 'component'
    assert plan['components'] == [f'apps/libreria/frontends/{store}']
    assert plan['pacts'] == [store]
    assert plan['integration_path'] is None


def test_two_isolated_apps_do_not_trigger_full_stack():
    plan = policy.plan_paths([
        'apps/libreria/frontends/literaria/src/styles/globals.css',
        'apps/libreria/frontends/segundazo/src/styles/globals.css',
    ])
    assert plan['mode'] == 'component'
    assert plan['pacts'] == ['literaria', 'segundazo']


@pytest.mark.parametrize('path', [
    'src/lib/data/products.ts', 'src/modules/checkout/components/payment/index.tsx',
    'src/modules/cart/components/item/index.tsx', 'src/app/api/mercadopago/route.ts',
    'src/modules/literaria/lib/book-adapter.ts',
])
def test_behavioral_and_api_boundaries_retain_real_integration(path):
    plan = policy.plan_paths(['apps/libreria/frontends/literaria/'+path])
    assert plan['mode'] == 'integration'
    assert plan['integration_path'] in {'core', 'full'}


def test_backend_api_changes_include_all_consumers():
    plan = policy.plan_paths(['apps/libreria/backend/src/api/store/products/route.ts'])
    assert plan['mode'] == 'integration'
    assert plan['pacts'] == list(policy.STORES)
    assert set(plan['components']) == {
        'apps/libreria/backend',
        *(f'apps/libreria/frontends/{name}' for name in policy.STORES),
    }


def test_n8n_and_inventory_keep_full_business_flows():
    for path in ('apps/integraciones/n8n/workflows/01-onix-a-akeneo.json',
                 'apps/inventario/scripts/commerce_bridge.py'):
        plan = policy.plan_paths([path])
        assert plan['mode'] == 'integration'
        assert plan['integration_path'] == 'full'
        assert 'apps/libreria/backend' in plan['components']


def test_catalog_changes_include_workflow_consumer_and_catalog_integration():
    plan = policy.plan_paths(['apps/catalogo-libros/server.mjs'])
    assert plan['mode'] == 'integration' and plan['integration_path'] == 'catalog'
    assert 'n8n' in plan['pacts']
    assert 'apps/integraciones/n8n' in plan['components']


@pytest.mark.parametrize('path', [
    '.github/workflows/quality.yml', '.agent-workflow/test_scope.py',
    'apps/libreria/package-lock.json', 'apps/libreria/frontends/literaria/package.json',
    'apps/libreria/backend/unknown/runtime.bin', 'unknown.py',
])
def test_shared_configuration_and_unknown_root_paths_require_full(path):
    plan = policy.plan_paths([path])
    # Unclassified code inside a known app still exercises its real integration.
    assert plan['mode'] in {'full', 'integration'}
    assert plan['integration_path'] is not None


def test_review_only_has_no_test_commands_or_fake_success():
    plan = policy.plan_paths(['AGENTS.md', 'docs/adr/decision.md'])
    assert plan['mode'] == 'review-only'
    assert plan['components'] == [] and plan['pacts'] == []


def test_component_receipt_cannot_satisfy_integration():
    from quality.pr_gate import valid_receipt
    receipt = {'path': 'component', 'source_hash': 'abc', 'finished_at': 100,
               'passed': ['component-checks'], 'components': ['apps/libreria/frontends/literaria']}
    assert valid_receipt(receipt, 'abc', 'component', now=101)
    assert not valid_receipt(receipt, 'abc', 'core', now=101)
    assert not valid_receipt(receipt, 'abc', 'full', now=101)
    assert not valid_receipt({**receipt, 'components': []}, 'abc', 'component', now=101)


def test_worktree_git_directory_is_available_in_runner():
    import yaml
    compose = yaml.safe_load((ROOT/'test/quality/compose.yaml').read_text())
    assert any('QUALITY_GIT_COMMON_DIR' in volume for volume in compose['services']['runner']['volumes'])
    assert 'git-common-dir' in (ROOT/'test/quality/run.py').read_text()


def test_database_and_inventory_workflow_changes_keep_full_validation():
    for path in (
        'apps/libreria/backend/src/modules/inventory/migrations/Migration1.ts',
        'apps/libreria/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
        'apps/libreria/backend/src/api/admin/erpnext/local-snapshot/route.ts',
    ):
        assert policy.plan_paths([path])['integration_path'] == 'full'


def test_receipt_is_invalidated_when_the_trusted_plan_changes():
    from quality.pr_gate import valid_receipt, REQUIRED
    plan = {'mode': 'full', 'policy_revision': 'first-base'}
    receipt = {'source_hash': 'abc', 'path': 'full', 'finished_at': 100,
               'passed': REQUIRED, 'plan': plan, 'pacts_verified': ['literaria', 'filosofica', 'segundazo', 'n8n']}
    assert valid_receipt(receipt, 'abc', 'full', now=101, plan=plan)
    assert not valid_receipt(receipt, 'abc', 'full', now=101,
                             plan={**plan, 'policy_revision': 'new-base'})


def test_hook_installation_migrates_only_known_worktree_paths(monkeypatch):
    import subprocess
    import tempfile
    from quality import pr_gate
    state = ROOT / '.local-quality'
    state.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=state) as folder:
        repo = Path(folder)
        subprocess.run(['git', 'init', '-q', folder], check=True)
        subprocess.run(['git', '-C', folder, 'config', 'core.hooksPath',
                        str(repo/'.githooks')], check=True)
        monkeypatch.setattr(pr_gate, 'ROOT', repo)
        pr_gate.install_hooks()
        current = subprocess.check_output(
            ['git', '-C', folder, 'config', '--get', 'core.hooksPath'], text=True).strip()
        assert current == '.githooks'
        subprocess.run(['git', '-C', folder, 'config', 'core.hooksPath',
                        str(repo/'custom-hooks')], check=True)
        with pytest.raises(RuntimeError, match='hooks propios'):
            pr_gate.install_hooks()


HARNESS_TEST = 'test/quality/tests/unit/test_dora.py'
BUTTON = 'apps/libreria/frontends/literaria/src/modules/common/components/button/index.tsx'
QUERY = 'apps/libreria/backend/src/api/store/products/route.ts'


@pytest.mark.parametrize('paths, mode, integration, components', [
    ([HARNESS_TEST, 'PROGRESS.md'], 'harness', None, []),
    ([BUTTON], 'component', None, ['apps/libreria/frontends/literaria']),
    ([QUERY], 'integration', 'core', ['apps/libreria/backend']),
    ([HARNESS_TEST, BUTTON], 'component', None, ['apps/libreria/frontends/literaria', 'test/quality']),
    ([HARNESS_TEST, QUERY], 'integration', 'core', ['apps/libreria/backend']),
    ([HARNESS_TEST, 'test/quality/budgets.json'], 'full', 'full', []),
    ([HARNESS_TEST, 'test/quality/run.py'], 'full', 'full', []),
])
def test_harness_functionality_performance_and_mixed_paths(paths, mode, integration, components):
    plan = policy.plan_paths(paths)
    assert (plan['mode'], plan['integration_path']) == (mode, integration)
    if mode == 'integration':
        assert set(components) <= set(plan['components'])
    else:
        assert components == plan['components']
    if mode == 'harness':
        assert plan['components'] == [] and plan['pacts'] == []


def test_receipt_for_harness_unit_tests_only(monkeypatch, tmp_path):
    from quality import pr_gate
    import json
    receipt = tmp_path / 'receipt.json'
    monkeypatch.setattr(pr_gate, 'STATE', tmp_path)
    monkeypatch.setattr(pr_gate, 'RECEIPT', receipt)
    monkeypatch.setattr(pr_gate, 'fingerprint', lambda: 'exact')
    calls = []
    monkeypatch.setattr(pr_gate.subprocess, 'run', lambda command, **kwargs: calls.append(command))
    plan = policy.plan_paths([HARNESS_TEST])
    pr_gate.validate_or_run('harness', plan=plan)
    assert len(calls) == 1 and calls[0][1:] == [str(ROOT / 'test/quality/run.py'), 'unit']
    record = json.loads(receipt.read_text())
    assert record['passed'] == ['harness-unit']
    assert pr_gate.valid_receipt(record, 'exact', 'harness', plan=plan)
    for path in ('component', 'core', 'catalog', 'full'):
        assert not pr_gate.valid_receipt(record, 'exact', path)

def test_pact_execution_uses_the_affected_consumers_or_conservatively_expands():
    from quality.pr_gate import pact_participants
    store = policy.plan_paths(['apps/libreria/frontends/literaria/src/lib/data/products.ts'])
    assert pact_participants(store, 'core') == ['literaria']
    assert set(pact_participants(policy.plan_paths([QUERY]), 'core')) == set(policy.STORES)
    for plan, path in [(store, 'full'), (policy.full_plan('unknown'), 'full'), ({**store, 'pacts': []}, 'core')]:
        assert set(pact_participants(plan, path)) == {*policy.STORES, 'n8n'}


def test_harness_failure_stops_before_application_startup(monkeypatch):
    from quality import run
    calls = []
    monkeypatch.setattr(run, 'build_images', lambda path: calls.append(('images', path)))

    def fail_units(suite, path):
        calls.append((suite, path))
        raise RuntimeError('harness failure')

    monkeypatch.setattr(run, 'tests', fail_units)
    monkeypatch.setattr(run, 'start_services', lambda path: pytest.fail('Services started after harness failure'))
    with pytest.raises(RuntimeError, match='harness failure'):
        run.prepare('full', with_unit=True)
    assert calls == [('images', 'full'), ('unit', 'core')]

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
    'apps/libreria/backend/tests/unit/lib/wishlist.unit.spec.ts',
    'apps/libreria/frontends/literaria/tests/unit/catalog-client.test.mjs',
    'apps/catalogo-libros/tests/unit/akeneo-client.test.mjs',
    'apps/integraciones/n8n/tests/unit/safe-start.test.mjs',
    'apps/inventario/bookstore_imports/tests/unit/test_parser.py',
    'apps/enriquecimiento-editorial/tests/unit/test_directus.py',
    'apps/libreria/mercadopago/tests/unit/client.test.cjs',
    'apps/monitoring/tests/unit/preload.test.cjs',
])
def test_relocated_unit_suites_keep_the_isolated_app_plan(path):
    assert policy.plan_paths([path])['mode'] == 'component'


@pytest.mark.parametrize('path', [
    'apps/libreria/backend/tests/integration/http/mercadopago.spec.ts',
    'apps/catalogo-libros/tests/integration/sync-server.test.mjs',
    'apps/monitoring/tests/integration/agent.test.cjs',
])
def test_integration_suites_are_not_classified_as_isolated_unit_changes(path):
    assert policy.plan_paths([path])['mode'] != 'component'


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
               'passed': ['component-checks', 'coverage'],
               'components': ['apps/libreria/frontends/literaria']}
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
               'passed': REQUIRED, 'plan': plan}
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
        # Docker Desktop maps this disposable host directory to a different UID.
        # Scope the exception to this repository and this test process only.
        monkeypatch.setenv('GIT_CONFIG_COUNT', '1')
        monkeypatch.setenv('GIT_CONFIG_KEY_0', 'safe.directory')
        monkeypatch.setenv('GIT_CONFIG_VALUE_0', folder)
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

"""Selection regressions: isolated apps, transitive dependencies and contracts."""
import importlib.util
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location('impact_policy', ROOT/'.agent-workflow/test_scope.py')
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)

FILOSOFICA = 'apps/libreria/frontends/filosofica'
FILOSOFICA_HOME = f'{FILOSOFICA}/src/modules/filosofica/components/home/FilosoficaHome.tsx'


@pytest.mark.parametrize('store', policy.STORES)
def test_isolated_storefront_uses_its_own_checks_and_consumer_pact(store):
    plan = policy.plan_paths([
        f'apps/libreria/frontends/{store}/src/modules/common/components/button/index.tsx',
        'docs/runbooks/production.md',
    ])
    assert plan['mode'] == 'component'
    assert plan['components'] == [f'apps/libreria/frontends/{store}']
    assert plan['pacts'] == [store]
    assert plan['scenarios'] == []


def test_filosofica_home_presentation_only_uses_its_component_checks():
    plan = policy.plan_paths([
        FILOSOFICA_HOME,
        f'{FILOSOFICA}/tests/unit/filosofica-categories.test.mjs',
    ])
    assert plan['mode'] == 'component'
    assert plan['components'] == [FILOSOFICA]
    assert plan['coverage'] == ['filosofica']
    assert plan['pacts'] == ['filosofica']
    assert plan['services'] == plan['routes'] == plan['scenarios'] == []


@pytest.mark.parametrize('path', [
    'src/app/api/catalog-search/route.ts',
    'src/lib/data/catalog-client.mjs',
    'src/modules/filosofica/data/demand.ts',
    'src/modules/filosofica/lib/saved-data.ts',
])
def test_filosofica_home_with_an_api_boundary_retains_medusa_integration(path):
    plan = policy.plan_paths([FILOSOFICA_HOME, f'{FILOSOFICA}/{path}'])
    assert plan['mode'] == 'integration'
    assert plan['components'] == ['apps/libreria/backend', FILOSOFICA]
    assert plan['coverage'] == ['backend', 'filosofica']
    assert plan['pacts'] == ['filosofica']
    assert plan['services'] == ['directus', 'medusa']
    assert plan['routes'] == ['store-api']
    assert plan['scenarios'] == sorted(policy.CASES['store-api'])


@pytest.mark.parametrize('store', policy.STORES)
def test_storefront_catalog_pact_runs_against_its_provider(store):
    storefront = f'apps/libreria/frontends/{store}'
    plan = policy.plan_paths([f'{storefront}/tests/pact/consumer/catalog.test.mjs'])
    assert plan['mode'] == 'integration'
    assert plan['components'] == ['apps/libreria/backend', storefront]
    assert plan['pacts'] == [store]
    assert plan['services'] == ['directus', 'medusa']
    assert plan['routes'] == ['store-api']
    assert plan['scenarios'] == sorted(policy.CASES['store-api'])
    assert len(plan['scenarios']) == 2


@pytest.mark.parametrize('store', policy.STORES)
def test_unregistered_storefront_pact_is_blocked(store):
    path = f'apps/libreria/frontends/{store}/tests/pact/consumer/checkout.test.mjs'
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'blocked'
    assert plan['reasons'] == [f'Falta clasificar: {path}']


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
    'apps/inventario/scripts/tests/unit/test_commerce_bridge.py',
    'apps/monitoring/agent/preload.cjs',
    'apps/monitoring/prometheus/alerts.yml',
    'apps/monitoring/prometheus/alerts.test.yml',
])
def test_relocated_unit_suites_keep_the_isolated_app_plan(path):
    assert policy.plan_paths([path])['mode'] == 'component'


def test_pim_dockerfile_selects_only_the_pim_component():
    plan = policy.plan_paths(['apps/pim/Dockerfile'])
    assert plan['mode'] == 'component'
    assert plan['components'] == ['apps/pim']
    assert plan['services'] == [] and plan['scenarios'] == []


@pytest.mark.parametrize('path', [
    'apps/pim/docker/data-quality.sh',
    'apps/pim/docker/data-quality.php',
    'apps/pim/railway-data-quality.ts',
])
def test_akeneo_quality_cron_selects_pim_and_real_catalog(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    assert plan['components'] == ['apps/pim']
    assert plan['coverage'] == ['pim']
    assert plan['pacts'] == []
    assert plan['services'] == ['akeneo', 'directus', 'onix-sync']
    assert plan['routes'] == ['catalog']
    assert plan['scenarios'] == [
        'test/quality/tests/integration/test_catalog.py::test_directus_akeneo_pair_preserves_isbn_and_marketing',
    ]


@pytest.mark.parametrize('path,component', [
    ('apps/libreria/backend/railway.json', 'apps/libreria/backend'),
    ('apps/catalogo-libros/railway.json', 'apps/catalogo-libros'),
    ('apps/integraciones/n8n/railway.json', 'apps/integraciones/n8n'),
    ('apps/inventario/railway.json', 'apps/inventario'),
    ('apps/enriquecimiento-editorial/railway.json', 'apps/enriquecimiento-editorial'),
    ('apps/pim/railway.json', 'apps/pim'),
])
def test_railway_config_selects_only_its_owner(path, component):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'component' and plan['components'] == [component]
    assert plan['services'] == [] and plan['scenarios'] == [] and plan['pacts'] == []


def test_shared_store_railway_config_selects_the_three_stores():
    plan = policy.plan_paths(['apps/libreria/railway.json'])
    assert plan['mode'] == 'component'
    assert plan['components'] == sorted('apps/libreria/frontends/' + store for store in policy.STORES)
    assert plan['scenarios'] == [] and plan['pacts'] == []


@pytest.mark.parametrize('path', ['apps/libreria/frontends/literaria/railway.json',
                                  'apps/libreria/backend/src/railway.json', 'apps/railway.json'])
def test_railway_config_elsewhere_stays_unclassified(path):
    assert policy.plan_paths([path])['mode'] == 'blocked'


@pytest.mark.parametrize('path', [
    'apps/pim/docker/data-quality-debug.sh',
    'apps/pim/docker/entrypoint.sh',
    'apps/pim/railway-data-quality.json',
    'apps/pim/src/Onix/Mapper.php',
])
def test_other_pim_sources_stay_unclassified(path):
    assert policy.plan_paths([path])['reasons'] == [f'Falta clasificar: {path}']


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
    assert plan['services'] and 'medusa' in plan['services']


def test_backend_api_changes_include_all_consumers():
    plan = policy.plan_paths(['apps/libreria/backend/src/api/store/products/route.ts'])
    assert plan['mode'] == 'integration'
    assert plan['pacts'] == sorted(policy.STORES)
    assert set(plan['components']) == {
        'apps/libreria/backend',
        *(f'apps/libreria/frontends/{name}' for name in policy.STORES),
    }


@pytest.mark.parametrize('path', [
    'apps/enriquecimiento-editorial/enrichment/worker.py',
    'apps/enriquecimiento-editorial/enrichment/scrape.py',
    'apps/enriquecimiento-editorial/enrichment/directus.py',
    'apps/enriquecimiento-editorial/enrichment/trotta.py',
    'apps/enriquecimiento-editorial/enrichment/abada.py',
])
def test_enrichment_runtime_stays_inside_its_component(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'component'
    assert plan['components'] == ['apps/enriquecimiento-editorial']


@pytest.mark.parametrize('path,route', [
    ('apps/integraciones/n8n/workflows/01-onix-a-akeneo.json','onix-event'),
    ('apps/inventario/scripts/commerce_bridge.py','erp-channel'),
    ('apps/inventario/bookstore_imports/bookstore_imports/catalog.py','erp-channel'),
    ('apps/inventario/bookstore_imports/bookstore_imports/setup.py','erp-channel'),
    ('apps/catalogo-libros/server.mjs','onix-event'),
])
def test_boundaries_select_their_observable_effect(path, route):
    plan = policy.plan_paths([path], read=policy.working_tree_reader(ROOT))
    intake_boundary = path.endswith(('/setup.py', '/catalog.py', '/server.mjs', '/commerce_bridge.py'))
    routes = {route, 'celesa-intake'} if intake_boundary else {route}
    if path.endswith('/commerce_bridge.py'):
        routes.add('erp-inventory-event')
    routes = sorted(routes)
    assert plan['mode'] == 'integration' and plan['routes'] == routes
    assert plan['scenarios'] == sorted({case for name in routes for case in policy.CASES[name]})
    assert ('storefront' in plan['services']) == ('celesa-intake' in routes)


WORKFLOW = 'apps/integraciones/n8n/workflows/04-thema-clasificacion.json'
SCENARIO = policy.THEMA.split('::')[0]


def reader(files):
    return lambda path: files.get(path)


def flow(*hooks):
    import json
    return json.dumps({'nodes': [{'type': 'n8n-nodes-base.webhook', 'parameters': {'path': hook}} for hook in hooks]
                      + [{'type': 'n8n-nodes-base.code', 'parameters': {}}]})


def test_every_versioned_workflow_declares_the_route_that_runs_it():
    folder = ROOT/'apps/integraciones/n8n/workflows'
    # Flow 02 is retired: safe-start deactivates it and n8n's own tests assert it.
    declared = {'workflows/' + path.name for path in folder.glob('*.json')} - {'workflows/02-akeneo-a-medusa.json'}
    # New workflows receive their impact rule before their implementation PR.
    reserved = {'workflows/07-erpnext-book-inventory.json'} - declared
    assert declared == set(policy.WORKFLOW_ROUTES) - reserved


@pytest.mark.parametrize('rel', ['workflows/01-onix-a-akeneo.json', 'workflows/03-segundazo-inventory.json'])
def test_current_scenarios_trigger_their_own_workflow(rel):
    assert policy.unexercised_workflow(rel, policy.working_tree_reader(ROOT)) is None


def test_workflow_whose_route_never_calls_its_webhook_blocks():
    files = {WORKFLOW: flow('onix-thema-v1'), SCENARIO: "post(url + '/webhook/onix-directus-akeneo-v1')"}
    plan = policy.plan_paths([WORKFLOW], reader(files))
    assert plan['mode'] == 'blocked'
    assert 'thema-event dispara /webhook/onix-thema-v1' in plan['reasons'][0]
    missing = policy.plan_paths([WORKFLOW], reader({WORKFLOW: flow('onix-thema-v1')}))
    assert missing['mode'] == 'blocked' and 'Flujo sin prueba' in missing['reasons'][0]


def test_workflow_runs_only_when_its_scenario_triggers_every_webhook():
    files = {WORKFLOW: flow('onix-thema-v1'), SCENARIO: "post(url + '/webhook/onix-thema-v1')"}
    plan = policy.plan_paths([WORKFLOW], reader(files))
    assert plan['mode'] == 'integration'
    assert plan['routes'] == ['onix-event', 'thema-event']
    assert policy.THEMA in plan['scenarios'] and policy.WEBHOOK in plan['scenarios']
    files[WORKFLOW] = flow('onix-thema-v1', 'onix-thema-v2')
    assert '/webhook/onix-thema-v2' in policy.plan_paths([WORKFLOW], reader(files))['reasons'][0]


@pytest.mark.parametrize('text,reason', [
    (flow(), 'no tiene un webhook'),
    ('{no es json', 'no es un flujo JSON válido'),
    ('[]', 'no es un flujo JSON válido'),
])
def test_workflow_that_cannot_be_triggered_blocks(text, reason):
    plan = policy.plan_paths([WORKFLOW], reader({WORKFLOW: text}))
    assert plan['mode'] == 'blocked' and reason in plan['reasons'][0]


def test_deleted_workflow_is_not_required_to_run():
    plan = policy.plan_paths(['apps/integraciones/n8n/workflows/01-onix-a-akeneo.json'], reader({}))
    assert plan['mode'] == 'integration' and plan['routes'] == ['onix-event']


def test_unknown_paths_are_reported_before_unexercised_workflows():
    plan = policy.plan_paths([WORKFLOW, 'unknown.py'], reader({}))
    assert plan['reasons'] == ['Falta clasificar: unknown.py']


def test_working_tree_reader_defaults_to_the_repository_root_and_tolerates_missing_files(tmp_path, monkeypatch):
    subprocess.run(['git', 'init', '-q', str(tmp_path)], check=True)
    nested = tmp_path / 'nested'
    nested.mkdir()
    (tmp_path / 'workflow.json').write_text(flow('test'), encoding='utf-8')
    monkeypatch.chdir(nested)
    read = policy.working_tree_reader()
    assert read('workflow.json') == flow('test')
    assert read('no-existe.json') is None


@pytest.mark.parametrize('path', [
    'apps/integraciones/n8n/safe-start.mjs',
    'apps/integraciones/n8n/Dockerfile',
])
def test_n8n_boot_selects_every_workflow_it_activates(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    assert plan['routes'] == ['akeneo-medusa-event', 'celesa-intake', 'erp-inventory-event', 'onix-event', 'used-event']
    assert set(plan['pacts']) == {'n8n', *policy.STORES}
    assert set(plan['components']) == {
        policy.COMPONENTS[name] for name in ('n8n', 'catalog', 'medusa', 'erp', *policy.STORES)
    }


@pytest.mark.parametrize('path', ['apps/libreria/package-lock.json.bak', 'unknown.py',
    'apps/libreria/frontends/otra/package.json','apps/libreria/backend/src/scripts/prepare-other.ts',
    'apps/libreria/backend/vendor/other.tgz', 'apps/libreria/comprobar-plugin.py.old',
    'apps/libreria/backend/unknown/runtime.bin','apps/libreria/backend/src/modules/inventory/migrations/Migration1.ts'])
def test_unclassified_paths_block_without_running_anything(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'blocked' and path in str(plan['reasons'])


def test_known_harness_change_and_mixed_frontiers():
    assert policy.plan_paths(['Makefile'])['coverage'] == ['gate']
    # The agents' permission rules run the gate's policy tests; other .claude files do not.
    settings = policy.plan_paths(['.claude/settings.json'])
    assert settings['mode'] == 'component' and settings['components'] == ['test/quality']
    assert policy.plan_paths(['.claude/settings.local.json'])['mode'] == 'blocked'
    # The label check for visual references is harness, tested by the gate.
    approval = policy.plan_paths(['.github/workflows/baseline-approval.yml'])
    assert approval['mode'] == 'component' and approval['components'] == ['test/quality']
    assert policy.plan_paths(['.github/workflows/dora.yml'])['coverage'] == ['gate']
    assert policy.plan_paths(['.github/workflows/smoke.yml'])['coverage'] == ['gate']
    assert policy.plan_paths(['.github/workflows/other.yml'])['mode'] == 'blocked'
    ignore = policy.plan_paths(['.gitignore'])
    assert ignore['mode'] == 'component' and ignore['components'] == ['test/quality']
    assert policy.plan_paths(['apps/libreria/.gitignore'])['mode'] == 'blocked'
    paths = ['apps/inventario/scripts/commerce_bridge.py','apps/integraciones/n8n/workflows/01-onix-a-akeneo.json']
    plan = policy.plan_paths(paths+paths, read=policy.working_tree_reader(ROOT))
    assert plan['routes'] == ['celesa-intake','erp-channel','erp-inventory-event','onix-event']
    assert len(plan['scenarios']) == len(set(plan['scenarios'])) == 5
    assert 'storefront' in plan['services']


@pytest.mark.parametrize('path', ['.github/workflows/dora.yml', '.github/workflows/smoke.yml'])
def test_release_workflows_select_the_quality_gate(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'component'
    assert plan['components'] == ['test/quality']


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
        'apps/libreria/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
        'apps/libreria/backend/src/api/admin/erpnext/local-snapshot/route.ts',
    ):
        plan = policy.plan_paths([path])
        if path in policy.LITERARIA_LOCAL_SURFACES | policy.SHARED_CATALOG_NATIVE_SURFACES:
            routes = {'celesa-intake', 'erp-channel', 'inventory-events', 'literaria-local-native'}
            if path in policy.ERP_INVENTORY_DESTINATIONS:
                routes.add('erp-inventory-event')
            assert set(plan['routes']) == routes
            assert len(plan['scenarios']) == 25 + int(path in policy.ERP_INVENTORY_DESTINATIONS)
        else:
            assert plan['routes'] == ['erp-channel', 'local-inventory']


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


@pytest.mark.parametrize('path', ['test/quality/baselines/home-1280x900.png',
                                  'test/quality/baselines/product-390x844.png'])
def test_visual_baselines_run_every_visual_page_against_the_new_reference(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration' and plan['routes'] == ['visual']
    assert plan['scenarios'] == sorted(policy.CASES['visual']) and len(plan['scenarios']) == 10
    assert {'storefront', 'medusa'} <= set(plan['services'])
    assert plan['components'] == ['test/quality']


def test_visual_cases_match_the_parametrized_pages():
    source = (ROOT/'test/quality/tests/visual/test_pages.py').read_text()
    for page in policy.VISUAL_PAGES:
        name, _, path = page.partition('-')
        assert f"('{name}','{path}')" in source or (path == 'None' and f"('{name}',None)" in source)


def test_other_baseline_files_stay_unclassified():
    plan = policy.plan_paths(['test/quality/baselines/notes.txt'])
    assert plan['mode'] == 'blocked'


@pytest.mark.parametrize('owner', ['backend', *(f'frontends/{name}' for name in policy.STORES)])
def test_telemetry_copies_select_their_app_and_monitoring(owner):
    plan = policy.plan_paths([f'apps/libreria/{owner}/telemetry/preload.cjs'])
    assert plan['mode'] == 'component'
    assert plan['components'] == sorted([f'apps/libreria/{owner}', 'apps/monitoring'])


@pytest.mark.parametrize('path', [
    'src/api/store/ui-texts/route.ts', 'src/api/store/bookstore-auth/route.ts',
    'src/api/hooks/bookstore-auth/destination/route.ts', 'src/lib/book-origin.ts',
])
def test_store_facing_backend_changes_include_every_storefront(path):
    plan = policy.plan_paths(['apps/libreria/backend/' + path])
    assert plan['routes'] == ['store-api'] and plan['pacts'] == sorted(policy.STORES)


@pytest.mark.parametrize('path', ['src/jobs/reconcile-pending-books.ts', 'src/subscribers/import-stage-arrived.ts'])
def test_backend_inventory_reactions_select_the_erp_channel(path):
    plan = policy.plan_paths(['apps/libreria/backend/' + path])
    assert plan['routes'] == ['erp-channel'] and 'apps/inventario' in plan['components']


def test_payment_return_selects_checkout():
    plan = policy.plan_paths(['apps/libreria/backend/src/api/hooks/mercadopago/return/route.ts'])
    assert plan['routes'] == ['checkout'] and 'apps/libreria/mercadopago' in plan['components']


@pytest.mark.parametrize('path', ['src/lib/bookstore.ts', 'src/migration-scripts/segundazo-store.ts'])
def test_bookstore_identity_and_seeds_select_every_route_they_feed(path):
    plan = policy.plan_paths(['apps/libreria/backend/' + path])
    assert plan['routes'] == ['checkout', 'erp-channel', 'store-api', 'used-event']
    assert plan['pacts'] == sorted(policy.STORES)


def test_thema_gate_infrastructure_selects_the_thema_route():
    fake = policy.plan_paths(['test/quality/scripts/fake-anthropic.mjs'])
    assert fake['mode'] == 'integration' and fake['routes'] == ['thema-event']
    assert fake['scenarios'] == [policy.THEMA]
    assert 'thema-event' in policy.plan_paths(['test/quality/extras.py'])['routes']


@pytest.mark.parametrize('path', [
    'src/api/admin/akeneo/webhook/route.ts',
    'src/api/admin/akeneo/webhook/verify-signature.ts',
    'src/workflows/akeneo-sync/product-update-inbox.ts',
    'src/jobs/reconcile-akeneo-product-updates.ts',
    'src/subscribers/akeneo-product-update-queued.ts',
    'src/scripts/provision-akeneo-product-update-inbox.ts',
])
def test_akeneo_product_updates_require_the_native_medusa_handoff(path):
    plan = policy.plan_paths(['apps/libreria/backend/' + path])
    assert plan['mode'] == 'integration'
    assert plan['routes'] == ['akeneo-medusa-event', 'onix-event']
    assert plan['scenarios'] == [policy.WEBHOOK]
    assert set(plan['services']) == {'directus', 'akeneo', 'onix-sync', 'n8n', 'medusa', 'storefront'}
    assert set(plan['components']) == {policy.COMPONENTS[name] for name in ('catalog', 'n8n', 'medusa', *policy.STORES)}
    assert set(plan['pacts']) == {'n8n', *policy.STORES}


def test_native_orchestration_changes_also_run_the_medusa_handoff():
    plan = policy.plan_paths([policy.WEBHOOK.split('::')[0]])
    assert plan['routes'] == ['akeneo-medusa-event', 'onix-event']
    assert plan['scenarios'] == [policy.WEBHOOK]
    assert {'medusa', 'storefront'} <= set(plan['services'])
    assert 'test/quality' in plan['components']
    assert set(plan['pacts']) == {'n8n', *policy.STORES}


def test_akeneo_relay_requires_its_exact_webhook_and_selects_the_medusa_handoff():
    workflow = 'apps/integraciones/n8n/workflows/06-akeneo-medusa-events.json'
    scenario = policy.WEBHOOK.split('::')[0]
    hook = 'akeneo-medusa-events-v1'
    files = {workflow: flow(hook), scenario: "post('/webhook/onix-directus-akeneo-v1')"}
    blocked = policy.plan_paths([workflow], reader(files))
    assert blocked['mode'] == 'blocked'
    assert f'akeneo-medusa-event dispara /webhook/{hook}' in blocked['reasons'][0]

    files[scenario] += f"\npost('/webhook/{hook}')"
    plan = policy.plan_paths([workflow], reader(files))
    assert plan['mode'] == 'integration'
    assert plan['routes'] == ['akeneo-medusa-event', 'onix-event']
    assert plan['scenarios'] == [policy.WEBHOOK]
    assert set(plan['services']) == {'directus', 'akeneo', 'onix-sync', 'n8n', 'medusa', 'storefront'}
    assert set(plan['components']) == {policy.COMPONENTS[name] for name in ('n8n', 'catalog', 'medusa', *policy.STORES)}
    assert set(plan['pacts']) == {'n8n', *policy.STORES}
    assert 'akeneo-medusa-event' in policy.plan_paths(['test/quality/extras.py'])['routes']


def test_akeneo_middleware_keeps_checkout_and_wishlist_protections():
    plan = policy.plan_paths(['apps/libreria/backend/src/api/middlewares.ts'])
    assert plan['routes'] == ['akeneo-medusa-event', 'checkout', 'onix-event', 'wishlist-schema']
    assert set(plan['scenarios']) == {policy.WEBHOOK, *policy.CASES['checkout'], *policy.CASES['wishlist-schema']}
    assert 'apps/libreria/mercadopago' in plan['components']
    assert set(plan['pacts']) == {'n8n', *policy.STORES}


@pytest.mark.parametrize('path', [
    'src/api/admin/akeneo/webhook/unclassified.ts',
    'src/jobs/reconcile-akeneo-product-updates-extra.ts',
    'src/modules/akeneo-sync/migrations/Unclassified.ts',
])
def test_akeneo_handoff_classification_does_not_admit_unreviewed_surfaces(path):
    assert policy.plan_paths(['apps/libreria/backend/' + path])['mode'] == 'blocked'


@pytest.mark.parametrize('path', [
    'test/quality/multirepo.py', 'test/quality/multirepo.json',
    'apps/libreria/package-lock.json', 'apps/libreria/package.json',
    *(f'apps/libreria/frontends/{name}/package.json' for name in ('literaria', 'filosofica', 'segundazo')),
    'apps/libreria/mercadopago/package.json', 'apps/libreria/mercadopago/package-lock.json',
    'apps/libreria/edge/Dockerfile', 'apps/libreria/edge/server.mjs',
    'apps/libreria/edge/routes.mjs', 'apps/libreria/edge/routes.test.mjs',
    'apps/libreria/frontends.mk', 'docs/railway-componentes.json',
    'apps/libreria/comprobar-plugin.py',
    *(f'apps/libreria/backend/{rel}' for rel in (
        'package.json', 'package-lock.json', 'medusa-server-package.json', 'pnpm-lock.yaml',
        'src/lib/catalog-preparation.ts', 'src/scripts/prepare-bookstore.ts',
        'vendor/literaria-medusa-payment-mercadopago-0.1.4.tgz')),
])
def test_multirepo_sources_exercise_the_entire_assembled_system(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    assert plan['components'] == sorted(policy.COMPONENTS.values())
    assert set(plan['coverage']) == {
        'gate', 'literaria', 'filosofica', 'segundazo', 'backend', 'mercadopago',
        'catalogo', 'inventario', 'n8n', 'monitoring', 'enriquecimiento', 'pim',
    }
    assert plan['pacts'] == sorted((*policy.STORES, 'n8n'))
    assert set(policy.CASES) == set(policy.SERVICES)
    assert plan['routes'] == sorted(set(policy.CASES) - {'local-inventory'})
    assert plan['services'] == ['akeneo', 'directus', 'erpnext', 'medusa', 'n8n', 'onix-sync', 'storefront']
    assert set(policy.LITERARIA_LOCAL_CASES) <= set(plan['scenarios'])
    assert len(plan['scenarios']) == 60
    declared = {node for nodes in policy.CASES.values() for node in nodes}
    assert plan['scenarios'] == sorted(declared - PENDING_TWO_STORE_CASES)


PENDING_TWO_STORE_CASES = {
    policy.INTEGRATION + 'test_local_inventory.py::test_local_csv_scopes_same_isbn_to_its_bookstore',
    policy.INTEGRATION + 'test_local_supply.py::test_filosofica_local_stock_concurrency_and_isolation',
    policy.INTEGRATION + 'test_local_journey.py::test_filosofica_local_inventory_end_to_end[chromium]',
}


def test_multirepo_requires_registration_when_a_pending_case_lands():
    import ast
    # Inspect test definitions independently of the selection. The runner still
    # checks the exact parametrized IDs, including browser and viewport variants.
    declared = {node for nodes in policy.CASES.values() for node in nodes}
    local = {p.relative_to(ROOT).as_posix() for p in (ROOT / policy.INTEGRATION).glob('test_local_*.py')}
    defined = set()
    for path in local | {node.split('::')[0] for node in declared}:
        for function in ast.parse((ROOT / path).read_text()).body:
            if isinstance(function, (ast.FunctionDef, ast.AsyncFunctionDef)) and function.name.startswith('test_'):
                defined.add(path + '::' + function.name)
    missing = {node for node in declared if node.split('[')[0] not in defined}
    assert missing == PENDING_TWO_STORE_CASES
    assert set(policy.CASES['local-inventory']) == missing | {
        policy.INTEGRATION + 'test_local_journey.py::test_mixed_local_celesa_order_reserves_only_local_with_destination_business_dates',
    }
    active = policy.plan_paths(['test/quality/multirepo.py'])['scenarios']
    assert {node for node in defined if node.split('::')[0] in local} <= {node.split('[')[0] for node in active}


@pytest.mark.parametrize('path', [
    'apps/inventario/bookstore_imports/bookstore_imports/local_inventory.py',
    'apps/libreria/backend/src/workflows/inventory-book/local-availability.ts',
    'test/quality/compose.yaml',
])
def test_multirepo_preserves_the_strict_two_store_contract_for_mixed_changes(path):
    plan = policy.plan_paths(['test/quality/multirepo.py', path])
    assert plan['mode'] == 'integration'
    assert plan['routes'] == sorted(policy.CASES)
    assert plan['services'] == sorted({s for route in policy.CASES for s in policy.SERVICES[route]})
    assert 'filosofica-storefront' in plan['services']
    assert plan['scenarios'] == sorted({node for nodes in policy.CASES.values() for node in nodes})
    assert len(plan['scenarios']) == 63


@pytest.mark.parametrize('unknown', [
    'apps/libreria/edge/unknown.mjs', 'apps/libreria/frontends.mk.bak', 'docs/railway-componentes.json.bak',
    'test/quality/multirepo.yaml', 'test/quality/multirepo/local.py',
    'test/quality/scripts/multirepo.py', 'test/quality/multirepo.json.bak',
])
def test_multirepo_paths_do_not_hide_unclassified_inputs(unknown):
    plan = policy.plan_paths(['test/quality/multirepo.py', unknown])
    assert plan['mode'] == 'blocked'
    assert plan['reasons'] == ['Falta clasificar: ' + unknown]


def test_compose_change_reruns_every_route():
    plan = policy.plan_paths(['test/quality/compose.yaml'])
    assert plan['mode'] == 'integration'
    assert plan['routes'] == sorted(policy.CASES)
    assert set(plan['scenarios']) == {node for nodes in policy.CASES.values() for node in nodes}


def test_integration_manifest_is_checked_by_the_gate_unit_tests():
    plan = policy.plan_paths(['test/quality/integration-scenarios.json'])
    assert plan['mode'] == 'component' and plan['components'] == ['test/quality']


@pytest.mark.parametrize('path', [
    'apps/inventario/bookstore_imports/bookstore_imports/celesa_intake.py',
    'apps/inventario/bookstore_imports/bookstore_imports/celesa_receipt_form.js',
    'apps/inventario/bookstore_imports/bookstore_imports/catalog.py',
    'apps/inventario/bookstore_imports/bookstore_imports/bookstores.py',
    'apps/inventario/scripts/commerce_bridge.py',
    'apps/inventario/scripts/commerce_policy.py',
    'apps/catalogo-libros/src/celesa-status.mjs',
    'apps/catalogo-libros/server.mjs',
    'apps/catalogo-libros/src/directus-client.mjs',
    'apps/catalogo-libros/src/akeneo-client.mjs',
    'apps/integraciones/n8n/workflows/05-celesa-intake.json',
    policy.CELESA_INTAKE.split('::')[0],
])
def test_celesa_intake_requires_real_erp_and_n8n(path):
    plan = policy.plan_paths([path], reader({}))
    assert plan['mode'] == 'integration'
    assert 'celesa-intake' in plan['routes']
    assert {'erpnext', 'n8n', 'medusa', 'storefront'} <= set(plan['services'])
    assert 'apps/libreria/frontends/literaria' in plan['components']
    assert 'literaria' in plan['pacts']
    assert policy.CELESA_INTAKE in plan['scenarios']

def test_celesa_intake_workflow_without_its_webhook_test_is_blocked():
    path = 'apps/integraciones/n8n/workflows/05-celesa-intake.json'
    plan = policy.plan_paths([path], reader({path: flow('celesa-intake-v1')}))
    assert plan['mode'] == 'blocked'
    files = {path: flow('celesa-intake-v1'), policy.CELESA_INTAKE.split('::')[0]: "post('/webhook/celesa-intake-v1')"}
    assert policy.plan_paths([path], reader(files))['mode'] == 'integration'


@pytest.mark.parametrize('path', sorted(policy.LOCAL_INVENTORY_PATHS))
def test_local_inventory_selects_its_declared_native_contract(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    if path in policy.LITERARIA_LOCAL_SURFACES | policy.SHARED_CATALOG_NATIVE_SURFACES:
        assert set(policy.LITERARIA_LOCAL_CASES) <= set(plan['scenarios'])
        assert len(plan['scenarios']) == 25 + int(path in policy.ERP_INVENTORY_DESTINATIONS)
        storefronts = {'literaria'}
        if path in policy.SHARED_CATALOG_NATIVE_SURFACES | policy.ERP_INVENTORY_DESTINATIONS:
            storefronts.add('filosofica')
        assert set(plan['pacts']) == storefronts
        assert {'directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext', 'n8n', 'storefront'} == set(plan['services'])
    else:
        assert 'local-inventory' in plan['routes']
        assert {'apps/inventario', 'apps/libreria/backend', FILOSOFICA,
                'apps/libreria/frontends/literaria'} <= set(plan['components'])
        assert {'literaria', 'filosofica'} <= set(plan['pacts'])
        assert {'directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext',
                'storefront', 'filosofica-storefront'} <= set(plan['services'])
        assert set(policy.CASES['local-inventory']) <= set(plan['scenarios'])
        assert policy.LOCAL_JOURNEY in plan['scenarios']


def test_local_inventory_classification_does_not_admit_an_unknown_erp_file():
    plan = policy.plan_paths(['apps/inventario/scripts/unclassified_local_shortcut.py'])
    assert plan['mode'] == 'blocked'


def test_local_guard_keeps_existing_cross_store_payment_and_used_stock_checks():
    plan = policy.plan_paths(['apps/libreria/backend/src/migration-scripts/local-inventory-guard.ts'])
    assert {'local-inventory', 'checkout', 'store-api', 'erp-channel', 'used-event'} <= set(plan['routes'])
    assert {'literaria', 'filosofica', 'segundazo'} <= set(plan['pacts'])


@pytest.mark.parametrize('path', ['test/quality/paths.json', 'test/quality/scripts/seed-medusa.cjs'])
def test_quality_store_configuration_exercises_every_existing_route(path):
    plan = policy.plan_paths([path])
    assert set(plan['routes']) == set(policy.CASES)
    assert set(plan['scenarios']) == {node for nodes in policy.CASES.values() for node in nodes}


def test_test_tls_proxy_covers_both_stores_and_checkout():
    plan = policy.plan_paths(['test/quality/scripts/tls-proxy.cjs'])
    assert {'local-inventory', 'checkout'} <= set(plan['routes'])
    assert {'storefront', 'filosofica-storefront'} <= set(plan['services'])


def test_commerce_http_client_keeps_native_erp_and_celesa_verification():
    plan = policy.plan_paths(['apps/inventario/scripts/commerce_api.py'])
    assert plan['mode'] == 'integration'
    assert {'erp-channel', 'celesa-intake'} <= set(plan['routes'])
    assert {'apps/inventario', 'apps/libreria/backend', 'apps/integraciones/n8n'} <= set(plan['components'])
    assert {policy.ERP_VISIBILITY, policy.ERP_NATIVE, policy.CELESA_INTAKE} <= set(plan['scenarios'])
    assert {'erpnext', 'directus', 'medusa', 'akeneo', 'onix-sync', 'n8n', 'storefront'} <= set(plan['services'])


@pytest.mark.parametrize('path', [
    'apps/libreria/backend/src/subscribers/reconcile-inventory-book.ts',
    'test/quality/scripts/test-inventory-source-recovery.cjs',
])
def test_inventory_event_handler_keeps_native_producers_local_reservations_and_contract(path):
    import ast
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    components = {'apps/inventario', 'apps/integraciones/n8n',
        'apps/libreria/backend', 'apps/libreria/frontends/literaria'}
    if path.startswith('test/'):
        components.add('test/quality')
    assert set(plan['components']) == components
    assert set(plan['routes']) == {'erp-channel', 'celesa-intake', 'inventory-events'}
    assert plan['pacts'] == ['literaria']
    assert set(plan['services']) == {'directus', 'akeneo', 'onix-sync', 'medusa',
        'erpnext', 'n8n', 'storefront'}
    expected = {case for route in plan['routes'] for case in policy.CASES[route]}
    assert set(plan['scenarios']) == expected and len(expected) == 6
    # Do not register a gate that depends on a future, absent scenario.
    for node in expected:
        path, name = node.split('::')
        tree = ast.parse((ROOT / path).read_text())
        assert any(isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name == name
                   for item in tree.body), node


@pytest.mark.parametrize('path', [
    'apps/libreria/backend/src/subscribers/unregistered-inventory.ts',
    'test/quality/scripts/unregistered-inventory-proof.cjs',
])
def test_inventory_event_registration_does_not_admit_an_unknown_subscriber(path):
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'blocked'


def test_native_erp_test_keeps_the_existing_channel_and_copy_checks():
    plan = policy.plan_paths(['test/quality/tests/integration/test_erp.py'])
    assert plan['mode'] == 'integration'
    assert 'erp-channel' in plan['routes']
    assert {policy.ERP_NATIVE, policy.ERP_VISIBILITY, policy.ERP_INVENTORY_EVENT} <= set(plan['scenarios'])
    assert {'erpnext', 'directus', 'medusa'} <= set(plan['services'])


def test_erp_relay_requires_its_webhook_and_selects_both_body_destinations():
    workflow = 'apps/integraciones/n8n/workflows/07-erpnext-book-inventory.json'
    scenario = policy.ERP_INVENTORY_EVENT.split('::')[0]
    hook = 'erpnext-book-inventory-v1'
    files = {workflow: flow(hook), scenario: "post('/webhook/segundazo-inventory-v1')"}
    blocked = policy.plan_paths([workflow], reader(files))
    assert blocked['mode'] == 'blocked'
    assert f'erp-inventory-event dispara /webhook/{hook}' in blocked['reasons'][0]

    files[scenario] += f"\npost('/webhook/{hook}')"
    plan = policy.plan_paths([workflow], reader(files))
    assert plan['routes'] == ['erp-inventory-event']
    assert plan['scenarios'] == [policy.ERP_INVENTORY_EVENT]
    assert set(plan['services']) == {'directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext', 'n8n'}
    assert set(plan['components']) == {policy.COMPONENTS[name] for name in ('erp', 'n8n', 'medusa', 'literaria', 'filosofica')}
    assert plan['pacts'] == ['filosofica', 'literaria']


@pytest.mark.parametrize('path', [
    'apps/inventario/scripts/commerce_bridge.py',
    'apps/inventario/scripts/commerce_api.py',
    'apps/libreria/backend/src/api/admin/erpnext/snapshot/route.ts',
    'apps/libreria/backend/src/api/admin/erpnext/local-snapshot/route.ts',
    'test/quality/extras.py',
    'test/quality/docker/erpnext-entrypoint.sh',
])
def test_erp_inventory_boundary_keeps_the_native_and_n8n_paths(path):
    plan = policy.plan_paths([path])
    assert {'erp-channel', 'erp-inventory-event'} <= set(plan['routes'])
    assert {policy.ERP_NATIVE, policy.ERP_INVENTORY_EVENT} <= set(plan['scenarios'])


def test_integrations_agent_is_classified_as_project_harness():
    plan = policy.plan_paths(['.codex/agents/integraciones.toml'])
    assert plan['mode'] == 'component' and plan['coverage'] == ['gate']
    assert policy.plan_paths(['.codex/agents/desconocido.toml'])['mode'] == 'blocked'


def test_wishlist_schema_recovery_exercises_native_auth_origins_interest_and_tenant_boundaries():
    plan = policy.plan_paths(['apps/libreria/backend/src/modules/wishlist/migrations/Migration20261211010000.ts'])
    assert plan['mode'] == 'integration'
    assert set(plan['components']) == {'apps/libreria/backend', *[policy.COMPONENTS[store] for store in policy.STORES]}
    assert set(plan['pacts']) == set(policy.STORES)
    assert set(plan['coverage']) == {'backend', *policy.STORES}
    assert plan['routes'] == ['wishlist-schema']
    assert set(plan['services']) == {'directus', 'medusa'}
    assert set(plan['scenarios']) == set(policy.CASES['wishlist-schema'])
    assert len(plan['scenarios']) == 5
    assert all(node.startswith('test/quality/tests/contracts/test_wishlist.py::') for node in plan['scenarios'])


def test_wishlist_schema_contract_changes_retain_the_same_native_checks():
    plan = policy.plan_paths(['test/quality/tests/contracts/test_wishlist.py'])
    assert plan['mode'] == 'integration'
    assert plan['routes'] == ['wishlist-schema']
    assert set(plan['scenarios']) == set(policy.CASES['wishlist-schema'])
    assert set(plan['components']) == {'test/quality', 'apps/libreria/backend', *[policy.COMPONENTS[store] for store in policy.STORES]}
    assert set(plan['pacts']) == set(policy.STORES)


@pytest.mark.parametrize('path', [
    'apps/libreria/backend/src/modules/wishlist/migrations/Migration20261211020000.ts',
    'apps/libreria/backend/src/modules/currency-equivalence/migrations/Migration20261211010000.ts',
])
def test_neighboring_migrations_still_require_their_own_classification(path):
    assert policy.plan_paths([path])['mode'] == 'blocked'


@pytest.mark.parametrize('path', sorted(policy.LITERARIA_LOCAL_SURFACES | policy.SHARED_CATALOG_NATIVE_SURFACES))
def test_current_local_endpoint_and_tests_cover_every_existing_local_case(path):
    import ast
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    assert len(policy.LITERARIA_LOCAL_CASES) == 22
    assert len(plan['scenarios']) == 25 + int(path in policy.ERP_INVENTORY_DESTINATIONS)
    actual = set()
    for file in ('test_local_inventory.py', 'test_local_supply.py', 'test_local_journey.py'):
        rel = 'test/quality/tests/integration/' + file
        functions = {node.name for node in ast.parse((ROOT/rel).read_text()).body
                     if isinstance(node, ast.FunctionDef) and node.name.startswith('test_')}
        actual.update(rel + '::' + name for name in functions)
    declared = {node.split('[')[0] for node in policy.LITERARIA_LOCAL_CASES}
    assert actual == declared, 'New local journeys must be registered before approval'
    assert set(policy.LITERARIA_LOCAL_CASES) <= set(plan['scenarios'])
    assert set(policy.CASES['inventory-events']) <= set(plan['scenarios'])
    assert policy.ERP_NATIVE in plan['scenarios'] and policy.ERP_VISIBILITY in plan['scenarios']
    assert policy.CELESA_INTAKE in plan['scenarios']


def test_literaria_local_mapping_preserves_the_two_store_feature_boundaries():
    for path in ('apps/inventario/bookstore_imports/bookstore_imports/local_inventory.py',
                 'apps/libreria/backend/src/workflows/inventory-book/local-availability.ts',
                 'apps/libreria/backend/src/workflows/inventory-book/reconcile-local-supply.ts'):
        plan = policy.plan_paths([path])
        assert 'local-inventory' in plan['routes']
        assert set(policy.CASES['local-inventory']) <= set(plan['scenarios'])
        assert {'literaria', 'filosofica'} <= set(plan['pacts'])
        assert {'storefront', 'filosofica-storefront'} <= set(plan['services'])


def test_shared_catalog_workflow_retains_both_stores_and_all_current_native_journeys():
    path = 'apps/libreria/backend/src/workflows/inventory-book/reconcile-inventory-book.ts'
    plan = policy.plan_paths([path])
    assert plan['mode'] == 'integration'
    assert set(plan['pacts']) == {'literaria', 'filosofica'}
    assert set(plan['coverage']) == {'backend', 'filosofica', 'inventario', 'literaria', 'n8n'}
    assert {'apps/libreria/frontends/filosofica', 'apps/libreria/frontends/literaria',
            'apps/libreria/backend', 'apps/inventario', 'apps/integraciones/n8n'} <= set(plan['components'])
    assert set(plan['services']) == {'akeneo', 'directus', 'erpnext', 'medusa', 'n8n', 'onix-sync', 'storefront'}
    assert set(plan['scenarios']) == (set(policy.LITERARIA_LOCAL_CASES)
        | set(policy.CASES['inventory-events']) | {policy.ERP_NATIVE, policy.ERP_VISIBILITY, policy.CELESA_INTAKE})
    assert len(plan['scenarios']) == 25


def test_commerce_schema_covers_the_three_stores_and_native_order_lifecycle():
    plan = policy.plan_paths(['apps/inventario/scripts/setup_commerce.py'])
    assert plan['mode'] == 'integration'
    routes = {'erp-channel', 'local-inventory', 'used-event', 'celesa-intake', 'erp-inventory-event'}
    assert routes <= set(plan['routes'])
    assert {case for route in routes for case in policy.CASES[route]} <= set(plan['scenarios'])
    assert set(policy.STORES) <= set(plan['pacts'])
    assert {policy.COMPONENTS[key] for key in ('erp', 'medusa', 'n8n', *policy.STORES)} <= set(plan['components'])
    assert policy.plan_paths(['apps/inventario/scripts/setup_commerce_other.py'])['mode'] == 'blocked'


@pytest.mark.parametrize('suite', ['test_wishlist_browser', 'test_issue_priority_regressions'])
def test_wishlist_browser_changes_require_all_journeys_and_native_contracts(suite):
    import json
    plan = policy.plan_paths([f'test/quality/tests/e2e/{suite}.py'])
    assert plan['mode'] == 'integration'
    assert plan['routes'] == ['wishlist-browser', 'wishlist-schema']
    assert plan['services'] == ['directus', 'medusa', 'storefront']
    assert plan['pacts'] == sorted(policy.STORES)
    assert set(plan['coverage']) == {'gate', 'backend', *policy.STORES}
    matrix = json.loads((ROOT / 'test/quality/e2e-journeys.json').read_text())
    journeys = {
        'test/quality/' + variant['classname'].replace('.', '/') + '.py::' + variant['name']
        for journey in matrix['journeys'] for variant in journey['variants']
        if variant['classname'] in {'tests.e2e.test_wishlist_browser', 'tests.e2e.test_issue_priority_regressions'}
    }
    assert len(journeys) == 10
    assert set(plan['scenarios']) == journeys | set(policy.CASES['wishlist-schema'])
    assert journeys <= set(policy.plan_paths(['test/quality/multirepo.json'])['scenarios'])


def test_unclassified_wishlist_browser_suite_still_blocks():
    assert policy.plan_paths(['test/quality/tests/e2e/test_wishlist_browser_new.py'])['mode'] == 'blocked'


@pytest.mark.parametrize('path', [
    'tests/support/shared/unit/account.test.mjs',
    'tests/support/shared/support/load.mjs',
    'tests/support/shared/filosofica/checkout.test.mjs',
    'tests/support/shared/segundazo/catalog.test.mjs',
])
def test_relocated_unit_contracts_select_their_store_and_pact(path):
    store = 'filosofica'
    plan = policy.plan_paths([f'apps/libreria/frontends/{store}/{path}'])
    assert plan['mode'] == 'component'
    assert plan['components'] == [f'apps/libreria/frontends/{store}']
    assert plan['pacts'] == [store]
    assert plan['scenarios'] == []


@pytest.mark.parametrize('store,route', [
    ('literaria', 'checkout'), ('filosofica', 'store-api'), ('segundazo', 'store-api'),
])
def test_dedicated_store_dockerfile_selects_deployed_contract(store, route):
    plan = policy.plan_paths([f'apps/libreria/frontends/{store}/Dockerfile'])
    assert plan['mode'] == 'integration'
    assert set(plan['components']) == {f'apps/libreria/frontends/{store}', 'apps/libreria/backend'}
    assert plan['routes'] == [route]
    assert plan['pacts'] == [store]

#!/usr/bin/env python3
"""Select application tests or documentation-only verification from explicit paths."""
import argparse
import fnmatch
import json
import os
import stat
from pathlib import PurePosixPath
import subprocess
import sys

SCRIPT = ".agent-workflow/test_scope.py"
ROOT_DOCUMENTS = {
    "README.md", "PROGRESS.md", "AGENTS.md", "CLAUDE.md", "REVIEW.md",
    "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "LICENSE", "LICENSE.md",
}
APP_DOCUMENTS = {
    "README.md", "AGENTS.md", "CLAUDE.md", "REVIEW.md", "CHANGELOG.md",
    "CONTRIBUTING.md", "DEPLOYMENT.md", "VALIDATION.md", "INTEGRACION.md",
}
DOCUMENT_EXTENSIONS = {".md", ".markdown", ".rst", ".adoc"}


def review_document(path):
    parts = PurePosixPath(path).parts
    if not parts or ".." in parts or path.startswith("/") or "\\" in path:
        return False
    if len(parts) == 1:
        return path in ROOT_DOCUMENTS
    if any(part in {"src", "public", "static", "fixtures", "__fixtures__", "templates"}
           for part in parts):
        return False
    suffix = PurePosixPath(path).suffix.lower()
    if parts[0] == "docs":
        return suffix in DOCUMENT_EXTENSIONS
    if parts[0] in {".claude", ".agents"}:
        return suffix == ".md" and len(parts) > 2 and parts[1] in {"agents", "skills"}
    if parts[0] == "apps" and "specs" in parts:
        return suffix in DOCUMENT_EXTENSIONS
    return parts[-1] in APP_DOCUMENTS and parts[0] in {"apps", "test"}


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.PIPE)


def scope(root, base, head=None):
    ancestor = git(root, "merge-base", base, head or "HEAD").decode().strip()
    # Raw diffs retain file modes. Renames appear as deletion + addition so moving
    # application code into a document path cannot hide the original path.
    changes = [git(root, "diff", "--raw", "--no-abbrev", "--no-renames", "-z",
                   ancestor, head or "HEAD")]
    if head is None:
        changes.append(git(root, "diff", "--raw", "--no-abbrev", "--no-renames", "-z", "HEAD"))
        untracked = git(root, "ls-files", "--others", "--exclude-standard", "-z")
        for value in filter(None, untracked.split(b"\0")):
            path = os.fsdecode(value)
            mode = os.lstat(os.path.join(root, path)).st_mode
            if not review_document(path) or not stat.S_ISREG(mode) or mode & 0o111:
                return "tests"
    paths = []
    for change in changes:
        tokens = change.split(b"\0")
        for index in range(0, len(tokens) - 1, 2):
            header, path = tokens[index].decode(), os.fsdecode(tokens[index + 1])
            old_mode, new_mode = header.split()[:2]
            if old_mode not in {":000000", ":100644"} or new_mode not in {"000000", "100644"}:
                return "tests"
            paths.append(path)
    if head is None:
        paths.extend(os.fsdecode(value) for value in filter(None, untracked.split(b"\0")))
    return "review-only" if paths and all(map(review_document, paths)) else "tests"



STORES = ('literaria', 'filosofica', 'segundazo')
COMPONENTS = {
    **{name: 'apps/libreria/frontends/' + name for name in STORES},
    'medusa': 'apps/libreria/backend',
    'catalog': 'apps/catalogo-libros',
    'n8n': 'apps/integraciones/n8n',
    'erp': 'apps/inventario',
    'enrichment': 'apps/enriquecimiento-editorial',
    'payments': 'apps/libreria/mercadopago',
    'monitoring': 'apps/monitoring',
}
INTERNAL = {
    **{name: ('src/modules/common/components/**', 'src/lib/hooks/use-toggle-state.tsx', 'src/styles/**',
              'tests/unit/*.test.mjs', 'tests/support/shared/unit/*.test.mjs',
              'tests/support/shared/support/load.mjs', 'tests/support/shared/filosofica/*.test.mjs',
              'tests/support/shared/segundazo/*.test.mjs') for name in STORES},
    # railway.json is the service's Railway config (watch paths, healthcheck); the
    # gate's images do not read it, so it reruns only the owner's own checks.
    'medusa': ('src/admin/**', 'tests/unit/**/*.unit.spec.ts', 'railway.json'),
    'catalog': ('tests/unit/*.test.mjs', 'railway.json'),
    'n8n': ('tests/unit/*.test.mjs', 'tests/workflows/*.test.mjs', 'railway.json'),
    'erp': ('bookstore_imports/tests/unit/test_*.py', 'scripts/tests/unit/test_*.py', 'railway.json'),
    'enrichment': ('tests/unit/test_*.py', 'railway.json'),
    'payments': ('tests/unit/*.test.cjs',),
    # promtool checks and tests the rules in verify-full; sync-check compares the
    # agent with its copies, and tests/integration runs it against a real process.
    'monitoring': ('tests/unit/*.test.cjs', 'tests/unit/*.test.mjs', 'agent/*.cjs',
                   'prometheus/alerts.yml', 'prometheus/alerts.test.yml'),
    # Railway deploys apps/pim/Dockerfile and PHP coverage builds its unit-test
    # stage; the gate's Akeneo comes from test/integracion/docker/akeneo-api.Dockerfile.
    'pim': ('tests/unit/**Test.php', 'Dockerfile', 'railway.json'),
}
# The home receives its catalog from the page and only controls presentation.
INTERNAL['filosofica'] += ('src/modules/filosofica/components/home/FilosoficaHome.tsx',)
# This module is also executed from the base Git object via stdin. Keep the
# inventory here so a PR cannot edit the policy used to classify itself.
COMPONENTS.update(gate='test/quality', pim='apps/pim')
COVERAGE = dict(medusa='backend', catalog='catalogo', erp='inventario',
                enrichment='enriquecimiento', payments='mercadopago')
INTEGRATION = 'test/quality/tests/integration/'
EDITORIAL = INTEGRATION + 'test_editorial.py::'
ERP_VISIBILITY = INTEGRATION + 'test_secondhand.py::test_erp_accepts_two_copies_with_shared_isbn_and_owns_uploaded_photos'
ERP_NATIVE = INTEGRATION + 'test_erp.py::test_erp_native_item_creates_one_pending_book_and_inventory_without_inventing_bibliography'
CATALOG_TEST = INTEGRATION + 'test_catalog.py::test_directus_akeneo_pair_preserves_isbn_and_marketing'
WEBHOOK = INTEGRATION + 'test_orchestration.py::test_directus_hook_reaches_n8n_and_akeneo_without_manual_destination_sync'
THEMA = INTEGRATION + 'test_thema.py::test_synopsis_change_is_classified_through_n8n_with_fake_claude'
CHECKOUT = 'test/quality/tests/e2e/test_storefront.py::test_checkout_address_survives_abandoned_payment_and_retry[chromium]'
LOCAL_JOURNEY = INTEGRATION + 'test_local_journey.py::test_filosofica_local_inventory_end_to_end[chromium]'
LOCAL_INVENTORY_PATHS = {
    'apps/inventario/bookstore_imports/bookstore_imports/' + name for name in (
        'local_inventory.py', 'local_inventory_parser.py', 'local_inventory_policy.py',
        'local_inventory_form.js', 'local_stock_ledger.py', 'local_inventory_integration_tests.py')
} | {
    'apps/inventario/scripts/local_order_policy.py', 'apps/inventario/scripts/commerce_orders.py',
    'apps/libreria/backend/src/api/admin/erpnext/local-snapshot/route.ts',
    'apps/libreria/backend/src/migration-scripts/local-inventory-guard.ts',
    'apps/libreria/backend/src/workflows/inventory-book/local-supply-policy.ts',
    'apps/libreria/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
    'apps/libreria/backend/src/workflows/inventory-book/local-availability.ts',
    'apps/libreria/backend/src/workflows/inventory-book/reconcile-local-supply.ts',
    INTEGRATION + 'test_local_inventory.py', INTEGRATION + 'test_local_supply.py',
    INTEGRATION + 'test_local_journey.py',
} | {
    'apps/libreria/frontends/' + store + '/' + rel
    for store in ('literaria', 'filosofica') for rel in (
        'src/modules/literaria/data/books.ts', 'src/modules/literaria/lib/book-adapter.ts',
        'src/modules/literaria/lib/delivery.ts', 'src/modules/literaria/lib/line-delivery.ts',
        'src/modules/literaria/lib/account-lists.ts', 'src/modules/literaria/templates/pdp/AddToCart.tsx')
}

# These four current surfaces implement the Literaria contract. Other local
# inventory paths retain the pending two-store contract. Unit tests inventory all
# public tests in these files, so adding a store journey requires registration.
LITERARIA_LOCAL_SURFACES = {
    'apps/libreria/backend/src/api/admin/erpnext/local-snapshot/route.ts',
    'test/quality/tests/integration/test_local_inventory.py',
    'test/quality/tests/integration/test_local_supply.py',
    'test/quality/tests/integration/test_local_journey.py',
}
# This shared workflow already reconciles supplier books for both stores, while
# the two-store local-stock feature and its three tests are not merged yet.
# Exercise every current local-stock case and both existing consumer contracts;
# keep the pending two-store feature paths on their stricter future boundary.
SHARED_CATALOG_NATIVE_SURFACES = {
    'apps/libreria/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
}
LITERARIA_LOCAL_CASES = (
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_rejects_users_without_inventory_role_without_side_effects',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_changed_after_review_requires_new_review_and_applies_nothing[file]',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_changed_after_review_requires_new_review_and_applies_nothing[warehouse]',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_changed_after_review_requires_new_review_and_applies_nothing[stock]',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_concurrent_and_repeated_apply_create_one_reconciliation',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_reconciliation_failure_on_second_row_applies_nothing',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_absent_books_keep_stock_and_price_and_zero_is_explicit',
    'test/quality/tests/integration/test_local_inventory.py::test_local_csv_cop_prices_are_exact_and_malformed_amounts_block_the_whole_file',
    'test/quality/tests/integration/test_local_supply.py::test_snapshot_boundary_rejects_incomplete_foreign_or_uncatalogued_input',
    'test/quality/tests/integration/test_local_supply.py::test_concurrent_first_snapshots_create_one_inventory_level_and_variant',
    'test/quality/tests/integration/test_local_supply.py::test_last_unit_concurrent_checkouts_sell_once_and_cancellation_releases',
    'test/quality/tests/integration/test_local_supply.py::test_snapshot_reduction_racing_last_unit_reservation_never_overcommits',
    'test/quality/tests/integration/test_local_supply.py::test_stale_snapshot_after_partial_fulfillments_never_restocks_delivered_units',
    'test/quality/tests/integration/test_local_supply.py::test_exhaustion_keeps_cart_choice_and_restock_restores_same_variant',
    'test/quality/tests/integration/test_local_supply.py::test_mixed_purchase_keeps_two_lines_prices_and_separate_reservations',
    'test/quality/tests/integration/test_local_supply.py::test_first_local_offer_publishes_without_supplier_price_and_exhaustion_withdraws',
    'test/quality/tests/integration/test_local_supply.py::test_local_stock_never_bypasses_incomplete_editorial_sources',
    'test/quality/tests/integration/test_local_journey.py::test_mixed_local_celesa_order_reserves_only_local_with_destination_business_dates',
    'test/quality/tests/integration/test_local_journey.py::test_supply_selector_is_accessible_and_price_follows_variant_without_zero_quantity[chromium-desktop]',
    'test/quality/tests/integration/test_local_journey.py::test_supply_selector_is_accessible_and_price_follows_variant_without_zero_quantity[chromium-mobile]',
    'test/quality/tests/integration/test_local_journey.py::test_bag_keeps_local_and_supplier_lines_with_own_price_and_destination_lead_time[chromium-desktop]',
    'test/quality/tests/integration/test_local_journey.py::test_bag_keeps_local_and_supplier_lines_with_own_price_and_destination_lead_time[chromium-mobile]',
)

CELESA_INTAKE = INTEGRATION + 'test_celesa_intake.py::test_csv_intake_routes_and_retries_through_real_n8n_and_erp'
ERP_INVENTORY_EVENT = (
    INTEGRATION + 'test_erp.py::test_erp_prices_and_inventory_reach_both_bookstores_through_n8n'
)
ERP_INVENTORY_DESTINATIONS = {
    'apps/libreria/backend/src/api/admin/erpnext/snapshot/route.ts',
    'apps/libreria/backend/src/api/admin/erpnext/local-snapshot/route.ts',
}
AKENEO_MEDUSA_EVENT_SURFACES = {
    'src/api/admin/akeneo/webhook/route.ts',
    'src/api/admin/akeneo/webhook/verify-signature.ts',
    'src/api/middlewares.ts',
    'src/workflows/akeneo-sync/product-update-inbox.ts',
    'src/jobs/reconcile-akeneo-product-updates.ts',
    'src/subscribers/akeneo-product-update-queued.ts',
    'src/scripts/provision-akeneo-product-update-inbox.ts',
}
SERVICES = {
    'literaria-local-native': ('directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext', 'storefront'),
    'inventory-events': ('directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext'),
    'wishlist-schema': ('directus', 'medusa'),
    'wishlist-browser': ('directus', 'medusa', 'storefront'),
    'local-inventory': ('directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext', 'storefront', 'filosofica-storefront'),
    'celesa-intake': ('directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext', 'n8n', 'storefront'),
    'checkout': ('directus', 'medusa', 'storefront'),
    'store-api': ('directus', 'medusa'),
    'erp-channel': ('directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext'),
    'erp-inventory-event': ('directus', 'akeneo', 'onix-sync', 'medusa', 'erpnext', 'n8n'),
    'catalog': ('directus', 'akeneo', 'onix-sync'),
    'onix-event': ('directus', 'akeneo', 'onix-sync', 'n8n'),
    'akeneo-medusa-event': ('directus', 'akeneo', 'onix-sync', 'n8n', 'medusa', 'storefront'),
    'used-event': ('directus', 'akeneo', 'onix-sync', 'medusa', 'n8n'),
    'thema-event': ('directus', 'akeneo', 'onix-sync', 'n8n'),
    'visual': ('directus', 'medusa', 'storefront'),
}
VISUAL_BASELINES = 'test/quality/baselines/'
VISUAL_PAGE = 'test/quality/tests/visual/test_pages.py::test_visual_page'
VISUAL_PAGES = ('home-/', 'catalog-/coleccion/todos', 'search-/busqueda?q=Atlas', 'cart-/bolsa', 'product-None')
# Literaria keeps its original references at the root of the folder; every other
# store keeps its own references in a subfolder named after it.
VISUAL_STORE_FOLDERS = {'literaria': '', 'filosofica': 'filosofica/'}
VISUAL_REFERENCES = {
    VISUAL_BASELINES + folder + page.split('-', 1)[0] + '-' + dimensions + '.png'
    for folder in VISUAL_STORE_FOLDERS.values()
    for page in VISUAL_PAGES for dimensions in ('1280x900', '390x844')
}
VISUAL_MANIFEST = 'test/quality/visual-requirements.json'
VISUAL_GATE_SOURCES = {'test/quality/visual.py', 'test/quality/visual_coverage.py'}


def baseline_store(path):
    """Store whose storefront a versioned visual reference captures, or None."""
    relative = path[len(VISUAL_BASELINES):]
    folder = relative.rsplit('/', 1)[0] + '/' if '/' in relative else ''
    return next((store for store, value in VISUAL_STORE_FOLDERS.items() if value == folder), None)
CASES = {
    'literaria-local-native': LITERARIA_LOCAL_CASES,
    'inventory-events': (
        INTEGRATION + 'test_local_supply.py::test_concurrent_first_snapshots_create_one_inventory_level_and_variant',
        INTEGRATION + 'test_local_supply.py::test_last_unit_concurrent_checkouts_sell_once_and_cancellation_releases',
        INTEGRATION + 'test_local_journey.py::test_mixed_local_celesa_order_reserves_only_local_with_destination_business_dates',
    ),
    'wishlist-browser': (
        'test/quality/tests/e2e/test_issue_priority_regressions.py::test_issue4_nested_search_and_save_dialogs_keep_one_keyboard_owner[chromium-1280-900]',
        'test/quality/tests/e2e/test_issue_priority_regressions.py::test_issue4_nested_search_and_save_dialogs_keep_one_keyboard_owner[chromium-390-844]',
        'test/quality/tests/e2e/test_issue_priority_regressions.py::test_issue10_expired_session_never_serves_cached_profile_or_addresses[chromium]',
    ) + tuple('test/quality/tests/e2e/test_wishlist_browser.py::' + name + '[chromium]' for name in (
        'test_guest_reaches_sign_in_dialog', 'test_guest_heart_on_a_card_does_not_open_the_book',
        'test_saving_imported_book_asks_for_interest', 'test_saving_local_book_shows_toast_and_no_interest',
        'test_account_lists_update_without_reload', 'test_return_from_sign_in_shows_the_replayed_choice',
        'test_admin_reads_import_interest_and_confirms_arrival')),
    'wishlist-schema': tuple('test/quality/tests/contracts/test_wishlist.py::' + name for name in (
        'test_wishlist_requires_authentication', 'test_wishlist_input_boundaries',
        'test_saved_is_idempotent_private_and_per_store',
        'test_interest_only_for_imported_books_with_public_counts',
        'test_arrival_notice_goes_once_to_readers_who_asked')),
    'local-inventory': (LOCAL_JOURNEY,
        INTEGRATION + 'test_local_inventory.py::test_local_csv_scopes_same_isbn_to_its_bookstore',
        INTEGRATION + 'test_local_supply.py::test_filosofica_local_stock_concurrency_and_isolation',
        INTEGRATION + 'test_local_journey.py::test_mixed_local_celesa_order_reserves_only_local_with_destination_business_dates'),
    'celesa-intake': (CELESA_INTAKE,),
    'checkout': (
        CHECKOUT, 'test/quality/tests/contracts/test_apis.py::test_cart_rejects_fractional_quantity_and_foreign_customer',
        'test/quality/tests/visual/test_pages.py::test_visual_page[chromium-cart-/bolsa-desktop]',
        'test/quality/tests/visual/test_pages.py::test_visual_page[chromium-cart-/bolsa-mobile]',
        'test/quality/tests/performance/test_budgets.py::test_payload_and_warm_http_latency',
    ),
    'store-api': (EDITORIAL + 'test_real_price_and_stock_survive_a_native_cart_roundtrip',
                  'test/quality/tests/contracts/test_apis.py::test_store_prices_availability_and_catalog_visibility'),
    'erp-channel': (ERP_VISIBILITY, ERP_NATIVE),
    'erp-inventory-event': (ERP_INVENTORY_EVENT,),
    'catalog': (CATALOG_TEST,),
    'onix-event': (WEBHOOK,),
    'akeneo-medusa-event': (WEBHOOK,),
    'used-event': (INTEGRATION + 'test_secondhand.py::test_two_used_copies_do_not_replace_literaria',),
    'thema-event': (THEMA,),
    # An approved reference only counts once every visual page is compared against it.
    'visual': tuple(f'{VISUAL_PAGE}[chromium-{page}-{size}]'
                    for page in VISUAL_PAGES for size in ('desktop', 'mobile')),
}
# The assembler exercises every implemented route. literaria-local-native
# includes the mixed order shared with the pending two-store local-inventory
# contract. Changes to that boundary still add its strict route independently.
MULTIREPO_ROUTES = {
    'literaria-local-native', 'inventory-events', 'wishlist-schema', 'wishlist-browser', 'celesa-intake',
    'checkout', 'store-api', 'erp-channel', 'erp-inventory-event', 'catalog',
    'onix-event', 'akeneo-medusa-event', 'used-event', 'thema-event', 'visual',
}
# A commercial release changes shared dependencies, the assembled payment
# provider or the path delivering inventory to all storefronts. Check the
# same integrations as the assembler, including the strict routes whenever
# the corresponding native boundary changes in the same revision.
RELEASE_INPUTS = {
    'apps/libreria/package.json', 'apps/libreria/package-lock.json',
    *(f'apps/libreria/frontends/{store}/package.json' for store in STORES),
    'apps/libreria/backend/package.json', 'apps/libreria/backend/package-lock.json',
    'apps/libreria/backend/medusa-server-package.json', 'apps/libreria/backend/pnpm-lock.yaml',
    'apps/libreria/backend/src/lib/catalog-preparation.ts',
    'apps/libreria/backend/src/scripts/prepare-bookstore.ts',
    'apps/libreria/backend/vendor/literaria-medusa-payment-mercadopago-0.1.4.tgz',
    'apps/libreria/mercadopago/package.json', 'apps/libreria/mercadopago/package-lock.json',
    'apps/libreria/edge/Dockerfile', 'apps/libreria/edge/server.mjs',
    'apps/libreria/edge/routes.mjs', 'apps/libreria/edge/routes.test.mjs',
    'apps/libreria/frontends.mk', 'docs/railway-componentes.json',
    'apps/libreria/comprobar-plugin.py',
}
# .claude/settings.json holds the agents' deny rules; test_harness_policy.py checks them.
# .gitignore decides which untracked files the receipt fingerprint and the hooks see.
# baseline-approval.yml requires a human label for regenerated visual references.
HARNESS = {'Makefile', 'agent-risk.yml', '.githooks/pre-push', '.claude/settings.json', '.gitignore',
           '.codex/agents/integraciones.toml',
           '.github/workflows/quality.yml', '.github/workflows/verify.yml',
           '.github/workflows/verify-full.yml', '.github/workflows/project-status.yml',
           '.github/workflows/baseline-approval.yml', '.github/workflows/dora.yml',
           '.github/workflows/smoke.yml'}


def blocked(reason):
    return {'version': 2, 'mode': 'blocked', 'reasons': [reason]}


# Every versioned n8n workflow has a route whose scenarios run it in a real n8n.
# A route that exercises a different workflow of the same service does not count:
# its scenario file must call this workflow's own webhook.
WORKFLOW_ROUTES = {
    'workflows/01-onix-a-akeneo.json': 'onix-event',
    'workflows/03-segundazo-inventory.json': 'used-event',
    'workflows/04-thema-clasificacion.json': 'thema-event',
    'workflows/05-celesa-intake.json': 'celesa-intake',
    'workflows/06-akeneo-medusa-events.json': 'akeneo-medusa-event',
    'workflows/07-erpnext-book-inventory.json': 'erp-inventory-event',
}


def working_tree_reader(root=None):
    base = root or git('.', 'rev-parse', '--show-toplevel').decode().strip()
    def read(path):
        try:
            with open(os.path.join(base, path), encoding='utf-8') as source:
                return source.read()
        except OSError:
            return None
    return read


def unexercised_workflow(rel, read):
    """Why the workflow `rel` has no scenario that triggers it, or None."""
    path = COMPONENTS['n8n'] + '/' + rel
    text = read(path)
    if text is None:
        return None  # Deleted: nothing left to run.
    try:
        nodes = json.loads(text).get('nodes', [])
    except (ValueError, AttributeError):
        return path + ' no es un flujo JSON válido'
    hooks = sorted({node.get('parameters', {}).get('path') for node in nodes
                    if node.get('type') == 'n8n-nodes-base.webhook'} - {None})
    if not hooks:
        return path + ' no tiene un webhook que una prueba pueda disparar'
    route = WORKFLOW_ROUTES[rel]
    sources = [read(name) for name in sorted({node.split('::')[0] for node in CASES[route]})]
    missing = [hook for hook in hooks
               if not any(source and '/webhook/' + hook in source for source in sources)]
    if missing:
        return path + ': ningún escenario de ' + route + ' dispara ' + ', '.join(
            '/webhook/' + hook for hook in missing)
    return None


def plan_paths(paths, read=None):
    if not paths:
        return blocked('No se pudo identificar ningún cambio')
    apps, routes, pacts, unknown, unexercised = set(), set(), set(), [], []
    for path in sorted(set(paths)):
        if review_document(path):
            continue
        if path in ERP_INVENTORY_DESTINATIONS:
            routes.add('erp-inventory-event')
        if path in LITERARIA_LOCAL_SURFACES | SHARED_CATALOG_NATIVE_SURFACES:
            apps.update(('erp', 'medusa', 'literaria'))
            if path in SHARED_CATALOG_NATIVE_SURFACES:
                apps.add('filosofica')
                pacts.update(('literaria', 'filosofica'))
            if path.startswith('test/'):
                apps.add('gate')
            routes.update(('erp-channel', 'celesa-intake', 'inventory-events', 'literaria-local-native'))
            continue
        if path in LOCAL_INVENTORY_PATHS:
            routes.add('local-inventory')
        if path in HARNESS or path.startswith(('.agent-workflow/', 'test/quality/tests/unit/', 'test/unit-coverage/')):
            apps.add('gate')
            continue
        if path == 'test/quality/docker/storefront.Dockerfile':
            apps.update(('gate', *STORES))
            routes.add('checkout')
            continue
        if path.startswith('test/quality/docker/erpnext-'):
            apps.add('gate')
            routes.add('erp-channel')
            if path == 'test/quality/docker/erpnext-entrypoint.sh':
                routes.add('erp-inventory-event')
            continue
        if path in {node.split('::')[0] for nodes in CASES.values() for node in nodes}:
            apps.add('gate')
            routes.update(route for route, nodes in CASES.items() if any(node.startswith(path+'::') for node in nodes))
            continue
        if path in {'test/pact/run.mjs', 'apps/libreria/backend/tests/pact/provider/catalog.test.mjs'}:
            apps.update(('gate', 'medusa', *STORES))
            routes.add('store-api')
            pacts.update(STORES)
            if path.startswith('test/pact/'):
                apps.update(('n8n', 'catalog'))
                pacts.add('n8n')
            continue
        if path.startswith(VISUAL_BASELINES) and path.endswith('.png'):
            apps.add('gate')
            routes.add('visual')
            continue
        if path in VISUAL_GATE_SOURCES:
            # The pixel comparison and the coverage checker serve only the visual suite.
            apps.add('gate')
            routes.add('visual')
            continue
        if path == VISUAL_MANIFEST:
            # visual_coverage.py rejects rows removed or redefined against the base.
            apps.add('gate')
            routes.add('visual')
            continue
        if path == 'test/quality/extras.py':
            apps.add('gate')
            routes.update(('erp-channel', 'onix-event', 'used-event', 'thema-event',
                           'akeneo-medusa-event', 'erp-inventory-event'))
            continue
        if path == 'test/quality/scripts/fake-anthropic.mjs':
            # Stands in for Claude in the gate's n8n; only flow 04 talks to it.
            apps.add('gate')
            routes.add('thema-event')
            continue
        if path == 'apps/libreria/railway.json':
            # Shared Railway config of the three store services; no component owns it.
            apps.update(STORES)
            continue
        if path in {'test/quality/paths.json', 'test/quality/scripts/seed-medusa.cjs'}:
            apps.add('gate')
            routes.update(CASES)
            continue
        if path == 'test/quality/scripts/tls-proxy.cjs':
            apps.add('gate')
            routes.update(('checkout', 'local-inventory'))
            continue
        if path == 'test/quality/scripts/test-inventory-source-recovery.cjs':
            # Register the native fault proof before its implementation lands.
            apps.update(('gate', 'erp', 'medusa'))
            routes.update(('erp-channel', 'celesa-intake', 'inventory-events'))
            continue
        if path in RELEASE_INPUTS or path in {'test/quality/multirepo.py', 'test/quality/multirepo.json'}:
            # Both the assembler and its manifest can change every input to QA,
            # including the payment plugin and the copies of the telemetry agent.
            apps.update(COMPONENTS)
            routes.update(MULTIREPO_ROUTES)
            pacts.update((*STORES, 'n8n'))
            continue
        if path == 'test/quality/compose.yaml':
            # Defines every service of every route, so any edit reruns all of them.
            apps.add('gate')
            routes.update(CASES)
            continue
        owner = next((k for k,v in COMPONENTS.items() if path.startswith(v+'/')), None)
        if not owner:
            unknown.append(path)
            continue
        rel = path[len(COMPONENTS[owner])+1:]
        apps.add(owner)
        if owner == 'n8n' and rel in WORKFLOW_ROUTES:
            reason = unexercised_workflow(rel, read or working_tree_reader())
            if reason:
                unexercised.append(reason)
        if owner in {'medusa', *STORES} and rel == 'telemetry/preload.cjs':
            # Copy of apps/monitoring/agent; the gate's images do not load it.
            apps.add('monitoring')
            continue
        if owner == 'erp' and path in LOCAL_INVENTORY_PATHS:
            continue
        # integration-scenarios.json is checked against pytest's collection by the gate's unit tests.
        if owner == 'gate' and rel in {'pr_gate.py','run.py','results.py','impact_run.py','Makefile','tests/conftest.py',
                                       'integration-scenarios.json'}:
            continue
        if any(fnmatch.fnmatchcase(rel, pattern) for pattern in INTERNAL.get(owner, ())):
            if owner in STORES:
                pacts.add(owner)
            continue
        if owner in STORES and rel == 'Dockerfile':
            apps.add('medusa')
            routes.add('checkout' if owner == 'literaria' else 'store-api')
            pacts.add(owner)
            continue
        # The Pact runner executes this exact consumer file for each storefront.
        if owner in STORES and (rel.startswith(('src/', 'tests/integration/'))
                                or rel == 'tests/pact/consumer/catalog.test.mjs'):
            apps.add('medusa')
            routes.add('checkout' if owner == 'literaria' and ('checkout' in rel or 'cart' in rel) else 'store-api')
            pacts.add(owner)
        elif owner == 'medusa' and rel in AKENEO_MEDUSA_EVENT_SURFACES:
            routes.add('akeneo-medusa-event')
            if rel == 'src/api/middlewares.ts':
                # Raw webhook handling shares registration with checkout and wishlist.
                apps.add('payments')
                routes.update(('checkout', 'wishlist-schema'))
        elif owner == 'medusa' and rel.startswith(('src/api/admin/erpnext/', 'src/workflows/inventory-book/')):
            apps.add('erp')
            routes.add('erp-channel')
        elif owner == 'medusa' and rel.startswith(('src/api/store/products/', 'src/api/store/featured-books/',
                                                    'src/api/store/ui-texts/', 'src/api/store/bookstore-auth/',
                                                    'src/api/hooks/bookstore-auth/', 'src/lib/book-origin.ts')):
            apps.update(STORES)
            pacts.update(STORES)
            routes.add('store-api')
        elif owner == 'medusa' and rel == 'src/modules/wishlist/migrations/Migration20261211010000.ts':
            # Recover the missing import-stage table without rerunning the applied
            # Wishlist migration or altering existing saved/interest records.
            routes.add('wishlist-schema')
        elif owner == 'medusa' and rel.startswith(('src/jobs/reconcile-pending-books.ts',
                                                    'src/subscribers/import-stage-arrived.ts')):
            apps.add('erp')
            routes.add('erp-channel')
        elif owner == 'medusa' and rel == 'src/subscribers/reconcile-inventory-book.ts':
            # Inventory item/level events serve native ERP, Celesa and local
            # reservations. Keep all three consumers' real producer journeys.
            apps.add('erp')
            routes.update(('erp-channel', 'celesa-intake', 'inventory-events'))
        elif owner == 'medusa' and rel.startswith('src/api/hooks/mercadopago/'):
            apps.update(('payments', *STORES))
            routes.add('checkout')
        elif owner == 'medusa' and (rel == 'src/lib/bookstore.ts' or rel.startswith('src/migration-scripts/')):
            # Every store's channel, auth, payment return and ERP snapshot depend on
            # them, and the gate's Medusa runs the migration scripts on boot.
            apps.update(('erp', 'payments', *STORES))
            pacts.update(STORES)
            routes.update(('checkout', 'store-api', 'erp-channel', 'used-event'))
        elif owner == 'erp' and rel in {'bookstore_imports/bookstore_imports/celesa_intake.py',
                                         'bookstore_imports/bookstore_imports/celesa_receipt_form.js',
                                         'bookstore_imports/bookstore_imports/hooks.py',
                                         'bookstore_imports/bookstore_imports/publishers.py',
                                         'bookstore_imports/bookstore_imports/parser.py',
                                         'bookstore_imports/bookstore_imports/api.py'}:
            apps.update(('n8n', 'medusa'))
            routes.add('celesa-intake')
        elif owner == 'erp' and rel == 'scripts/setup_commerce.py':
            # Fields used by orders, reservations, deliveries and price publication.
            apps.update(('erp', 'medusa', 'n8n', *STORES))
            pacts.update(STORES)
            routes.update(('erp-channel', 'local-inventory', 'used-event',
                           'celesa-intake', 'erp-inventory-event'))
        elif owner == 'erp' and rel in {'scripts/commerce_bridge.py', 'scripts/commerce_policy.py', 'scripts/commerce_api.py',
                                          'bookstore_imports/bookstore_imports/secondhand.py',
                                          'bookstore_imports/bookstore_imports/bookstores.py',
                                          # Celesa imports decide each item's bookstore before Medusa sees it.
                                          'bookstore_imports/bookstore_imports/catalog.py',
                                          'bookstore_imports/bookstore_imports/setup.py'}:
            apps.add('medusa')
            routes.add('erp-channel')
            if rel in {'scripts/commerce_bridge.py', 'scripts/commerce_policy.py', 'scripts/commerce_api.py'}:
                routes.add('erp-inventory-event')
            if rel in {'scripts/commerce_bridge.py', 'scripts/commerce_policy.py', 'scripts/commerce_api.py',
                       'bookstore_imports/bookstore_imports/bookstores.py',
                       'bookstore_imports/bookstore_imports/setup.py',
                       'bookstore_imports/bookstore_imports/catalog.py'}:
                apps.add('n8n')
                routes.add('celesa-intake')
        elif owner == 'n8n' and rel == 'workflows/05-celesa-intake.json':
            apps.update(('erp', 'medusa'))
            routes.add('celesa-intake')
        elif owner == 'n8n' and rel == 'workflows/01-onix-a-akeneo.json':
            apps.add('catalog')
            pacts.add('n8n')
            routes.add('onix-event')
        elif owner == 'n8n' and rel == 'workflows/03-segundazo-inventory.json':
            apps.add('medusa')
            routes.add('used-event')
        elif owner == 'n8n' and rel == 'workflows/04-thema-clasificacion.json':
            # Writes subjects through onix-sync; flow 01 then carries them to Akeneo.
            apps.add('catalog')
            routes.update(('thema-event', 'onix-event'))
        elif owner == 'n8n' and rel == 'workflows/06-akeneo-medusa-events.json':
            routes.add('akeneo-medusa-event')
        elif owner == 'n8n' and rel == 'workflows/07-erpnext-book-inventory.json':
            routes.add('erp-inventory-event')
        elif owner == 'n8n' and rel in {'safe-start.mjs', 'Dockerfile'}:
            # Decide which versioned workflows are imported and active on every boot.
            apps.update(('catalog', 'medusa'))
            pacts.add('n8n')
            apps.add('erp')
            routes.update(('onix-event', 'used-event', 'celesa-intake', 'akeneo-medusa-event',
                           'erp-inventory-event'))
        elif owner == 'catalog' and rel == 'schema/migrations/register-abada-extractor.sql':
            # The mapping enables Abada in the worker and feeds Directus → Akeneo.
            apps.add('enrichment')
            routes.add('catalog')
        elif owner == 'catalog' and (rel == 'server.mjs' or rel.startswith(('src/', 'scripts/'))):
            apps.add('n8n')
            routes.add('onix-event')
            pacts.add('n8n')
            if rel in {'server.mjs', 'src/celesa-status.mjs',
                       'src/directus-client.mjs', 'src/akeneo-client.mjs'}:
                routes.add('celesa-intake')
        elif owner == 'pim' and rel in {'docker/data-quality.sh', 'docker/data-quality.php',
                                         'railway-data-quality.ts'}:
            # The scheduled evaluator works on the real catalog persisted in Akeneo.
            routes.add('catalog')
        elif owner == 'enrichment' and rel in {'enrichment/onix.py', 'enrichment/media_urls.py',
                                                 'enrichment/worker.py', 'enrichment/scrape.py',
                                                 'enrichment/directus.py', 'enrichment/trotta.py',
                                                 'enrichment/abada.py'}:
            continue
        else:
            unknown.append(path)
    if unknown:
        return blocked('Falta clasificar: ' + ', '.join(unknown))
    if unexercised:
        return blocked('Flujo sin prueba que lo ejecute: ' + '; '.join(unexercised))
    if 'akeneo-medusa-event' in routes:
        routes.add('onix-event')
        apps.update(('catalog', 'n8n', 'medusa', *STORES))
        pacts.update(('n8n', *STORES))
    if 'wishlist-browser' in routes:
        routes.add('wishlist-schema')
    if 'wishlist-schema' in routes:
        apps.update(('medusa', *STORES))
        pacts.update(STORES)
    if 'celesa-intake' in routes:
        apps.update(('erp', 'n8n', 'medusa', 'literaria'))
        pacts.add('literaria')
    if 'erp-inventory-event' in routes:
        apps.update(('erp', 'n8n', 'medusa', 'literaria', 'filosofica'))
        pacts.update(('literaria', 'filosofica'))
    if 'local-inventory' in routes:
        apps.update(('erp', 'medusa', 'literaria', 'filosofica'))
        pacts.update(('literaria', 'filosofica'))
    services = {s for r in routes for s in SERVICES[r]}
    scenarios = {n for r in routes for n in CASES[r]}
    return {'version': 2, 'mode': 'integration' if routes else 'component' if apps else 'review-only',
            'components': sorted(COMPONENTS[a] for a in apps), 'pacts': sorted(pacts),
            'coverage': sorted(COVERAGE.get(a,a) for a in apps), 'services': sorted(services),
            'scenarios': sorted(scenarios), 'routes': sorted(routes),
            'reasons': sorted(set(paths))}



# Only the complete, previously audited trees may move. The gate must also
# verify the pinned replacements and all three commits before issuing a receipt.
PIN_FILE = 'test/quality/multirepo.json'
TRANSFER = {
    'apps/libreria/backend': '53355cebb53b4605c74db1f4edcfe2b85a846cca',
    'apps/libreria/mercadopago': 'cb6f1f184f42abbbc7632c39b1d0f1ce95fad55c',
    'apps/libreria/frontends': '11d533489bdf9573c23d5a1c381446572224643b',
    'apps/libreria/package.json': '22c2f0de8922cadd0bc79255d8d043c93467807a',
    'apps/libreria/package-lock.json': '0f22edba573de53752a3617c89a311df42e0250f',
    'apps/libreria/test/e2e': '48434147620e6bbd190402bac0eceb55038960b5',
}
REPLACEMENTS = {'backend': '8b386bcc32b8959921cc9412650eae50c0ebd5a0',
                'frontends': '3d40e47b5d3ac118fdd5728793d2dd6e0c07bd24'}


def transferred_paths(root, ancestor, head, names):
    if PIN_FILE not in names:
        return set()
    roots = list(TRANSFER)
    previous = git(root, 'ls-tree', '-z', ancestor, '--', *roots)
    if not previous or git(root, 'ls-tree', '-z', head, '--', *roots):
        return set()
    entries = [v.decode().split('\t', 1) for v in previous.split(b'\0') if v]
    if {name: meta.split()[2] for meta, name in entries} != TRANSFER:
        return set()
    pins = json.loads(git(root, 'show', head + ':' + PIN_FILE))
    if not isinstance(pins, dict) or set(pins) != set(REPLACEMENTS):
        return set()
    for key, tree in REPLACEMENTS.items():
        pin = pins[key]
        if not isinstance(pin, dict) or pin.get('tree') != tree or set(pin) != {'sha', 'tree'}:
            return set()
        if not isinstance(pin['sha'], str) or len(pin['sha']) != 40 or set(pin['sha']) - set('0123456789abcdef'):
            return set()
    moved = {os.fsdecode(p) for p in git(root, 'ls-tree', '-rz', '--name-only', ancestor,
                                         '--', *roots).split(b'\0') if p}
    return moved if moved <= set(names) else set()


def impact_plan(root, base, head=None):
    document_only = scope(root, base, head) == 'review-only'
    ancestor = git(root, 'merge-base', base, head or 'HEAD').decode().strip()
    paths = git(root, 'diff', '--name-only', '--no-renames', '-z',
                ancestor, head or 'HEAD').split(b'\0')
    if head is None:
        paths += git(root, 'diff', '--name-only', '--no-renames', '-z', 'HEAD').split(b'\0')
        paths += git(root, 'ls-files', '--others', '--exclude-standard', '-z').split(b'\0')
    names = sorted({os.fsdecode(path) for path in paths if path})
    if head:
        def read(path):
            try:
                return git(root, 'show', head + ':' + path).decode()
            except subprocess.CalledProcessError:
                return None
    else:
        read = working_tree_reader(root)
    moved = transferred_paths(root, ancestor, head or 'HEAD', names)
    if moved and (any(name.startswith(VISUAL_BASELINES) for name in names) or
                  (head is None and git(root, 'status', '--porcelain', '--untracked-files=all'))):
        return blocked('El traslado requiere un commit limpio sin cambios de referencias')
    result = plan_paths(sorted(set(names) - moved), read)
    if moved and result['mode'] == 'integration':
        result['reasons'] = names
        result['transfer'] = sorted(moved)
    if document_only or result['mode'] == 'blocked':
        return result
    if result['mode'] == 'review-only':
        return blocked('Modo de archivo documental no permitido: ' + ', '.join(names))

    baselines = {name for name in names if name.startswith(VISUAL_BASELINES)}
    ranges = [(ancestor, head or 'HEAD')]
    if head is None:
        ranges.append(('HEAD',))
    for revision in ranges:
        raw = git(root, 'diff', '--raw', '--no-renames', '-z', *revision).split(b'\0')
        for header, name in zip(raw[::2], raw[1::2]):
            old_mode, new_mode = header.lstrip(b':').split()[:2]
            path = os.fsdecode(name)
            if path in baselines and (old_mode not in {b'000000', b'100644'} or new_mode != b'100644'):
                return blocked('Solo se pueden crear o reemplazar referencias visuales: ' + path)
            if any(mode not in {b'000000', b'100644', b'100755'} for mode in (old_mode, new_mode)):
                return blocked('Enlace o submódulo: ' + os.fsdecode(name))
            if old_mode != new_mode and b'100755' in (old_mode, new_mode):
                return blocked('Cambio de permiso ejecutable: ' + os.fsdecode(name))
    if head is None:
        for value in filter(None, git(root, 'ls-files', '--others', '--exclude-standard', '-z').split(b'\0')):
            mode = os.lstat(os.path.join(root, os.fsdecode(value))).st_mode
            if not stat.S_ISREG(mode) or mode & 0o111:
                return blocked('Modo de archivo no clasificado: ' + os.fsdecode(value))
    approval = False
    if baselines:
        if not baselines <= VISUAL_REFERENCES:
            return blocked('Referencia visual no inventariada: ' + ', '.join(sorted(baselines - VISUAL_REFERENCES)))
        def at_base(path):
            return subprocess.run(['git', '-C', str(root), 'cat-file', '-e', ancestor + ':' + path],
                                  capture_output=True).returncode == 0
        created = {name for name in baselines if not at_base(name)}
        covered = {baseline_store(ref) for ref in VISUAL_REFERENCES if at_base(ref)}
        # A store's references follow its own frontend: replacing them in the PR that
        # changes that frontend's code is the intended effect, reviewed against the
        # design. The first references of a store have nothing to regress against and
        # must be declared in the manifest. Anything else is an unexpected change.
        changed = {store for store in STORES for name in names
                   if name.startswith(COMPONENTS[store] + '/') and not review_document(name)}
        def follows_its_frontend(name):
            store = baseline_store(name)
            return store in changed or (name in created and store not in covered and VISUAL_MANIFEST in names)
        if not all(map(follows_its_frontend, baselines)):
            if created or any(name not in baselines and not review_document(name) for name in names):
                return blocked('Las referencias visuales de una tienda sin cambios en su frontend requieren '
                               'un PR separado de solo PNG existentes y documentación')
            approval = True
    command = [sys.executable, '-', '--root', str(root), '--base', ancestor, '--output', 'json']
    if head:
        command += ['--head', head]
    guard = git(root, 'show', ancestor + ':.agent-workflow/diff_guard.py')
    findings = json.loads(subprocess.check_output(command, input=guard))
    if baselines:
        findings = [item for item in findings
                    if item['rule'] != 'check-config' or item['path'] not in baselines]
    if moved:
        # Only pre-attested relocations are represented by the new repository.
        findings = [item for item in findings if item['path'] not in moved or
                    item['rule'] not in {'deleted-test', 'check-config'}]
    if findings:
        return blocked('Protección de la base: ' + ', '.join(
            finding['path'] + ' (' + finding['rule'] + ')' for finding in findings))
    if approval:
        result['baseline_approval'] = True
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head")
    parser.add_argument("--trusted-base", action="store_true")
    parser.add_argument("--plan", action="store_true")
    args = parser.parse_args()
    try:
        if args.trusted_base:
            ancestor = git(args.root, "merge-base", args.base, args.head or "HEAD").decode().strip()
            source = git(args.root, "show", ancestor + ":" + SCRIPT)
            command = [sys.executable, "-", "--root", args.root, "--base", ancestor]
            if args.head:
                command += ["--head", args.head]
            if args.plan:
                command.append("--plan")
            result = subprocess.run(command, input=source, stdout=subprocess.PIPE, check=True)
            selected = result.stdout.decode().strip()
            if args.plan:
                plan = json.loads(selected)
                if 'version' not in plan and plan.get('mode') == 'full':
                    # Bootstrap: a v1 base can only demand its strictest
                    # path. The manual full suite certifies it, never impact.
                    plan['base_policy'] = 1
                elif plan.get('version') != 2 or plan.get('mode') not in {'review-only', 'component', 'integration', 'blocked'}:
                    raise ValueError('Invalid base plan')
                plan['policy_revision'] = ancestor
                print(json.dumps(plan))
            else:
                print(selected if selected in {"tests", "review-only"} else "tests")
        else:
            if args.plan:
                print(json.dumps(impact_plan(args.root, args.base, args.head)))
            else:
                print(scope(args.root, args.base, args.head))
    except (OSError, subprocess.CalledProcessError, ValueError):
        # Missing base policy/history never grants the documentation exception.
        print(json.dumps(blocked('Política de impacto v2 o historial de la base no disponible: ' + args.base)) if args.plan else 'tests')


if __name__ == "__main__":
    main()

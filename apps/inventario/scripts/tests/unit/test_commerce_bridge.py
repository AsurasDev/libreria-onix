import importlib
import io
import json
import os
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, MagicMock, patch
from urllib.error import HTTPError


ISBN = "9788433980830"
RELAY_PATH = "/webhook/erp-inventory"
RELAY_ENV = {
    "N8N_ERP_INVENTORY_WEBHOOK_URL": "https://relay.test"+RELAY_PATH,
    "N8N_ERP_INVENTORY_WEBHOOK_TOKEN": "fixture-token",
}
SOURCE_ENV = {
    "DIRECTUS_URL": "https://directus", "DIRECTUS_EMAIL": "admin", "DIRECTUS_PASSWORD": "password",
    "MEDUSA_BASE_URL": "https://medusa", "MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "password",
}


class Document(dict):
    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value


class Response:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return json.dumps(self.body).encode()


class CommerceBridgeTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items()
                         if name in {"frappe", "frappe.utils", "commerce_bridge", "commerce_orders", "daily_fx"}}
        self.frappe = ModuleType("frappe")
        utils = ModuleType("frappe.utils")
        utils.nowdate = Mock(return_value="2026-11-19")
        utils.date_diff = Mock(return_value=0)
        self.frappe.utils = utils
        self.frappe.get_all = Mock(return_value=[])
        self.frappe.get_doc = Mock()
        self.frappe.new_doc = Mock()
        self.frappe._dict = lambda **values: Document(values)
        self.frappe.db = Mock(); self.frappe.db.get_value.return_value = None
        self.frappe.db.get_global.return_value = None
        self.context = patch.dict(sys.modules, {"frappe": self.frappe, "frappe.utils": utils})
        self.context.start()
        sys.modules.pop("commerce_bridge", None)
        self.module = importlib.import_module("commerce_bridge")

    def tearDown(self):
        self.context.stop()
        for name in ["commerce_bridge", "commerce_orders", "daily_fx"]:
            if name not in self.previous:
                sys.modules.pop(name, None)

    def item(self, **values):
        defaults = dict(name="ITEM", custom_daily_import_price=0, custom_pvp_eur=10, custom_import_cop=0,
                        custom_import_eur=0, custom_commerce_supplier="Celesa", custom_commerce_safety=0,
                        custom_commerce_isbn=ISBN, custom_commerce_mode="stock", custom_commerce_lead_days=5,
                        custom_bookstore_id="literaria", custom_local_inventory_import=None)
        defaults.update(values)
        return Document(defaults)

    def test_api_transport_login_and_bounded_http_errors(self):
        api = self.module.API("https://service.test/")
        with patch("commerce_api.urlopen", return_value=Response({"data": {"access_token": "token"}})) as open_call:
            api.login("/login", "user@test", "password")
        self.assertEqual(api.token, "token")
        request = open_call.call_args.args[0]
        self.assertEqual(request.method, "POST")
        with patch("commerce_api.urlopen", return_value=Response({"ok": True})):
            self.assertEqual(api.call("/resource"), {"ok": True})
        api = self.module.API("https://service.test/")
        api.token = "static-token"
        error = HTTPError("https://service.test/private?secret=x", 401, "Unauthorized", {}, io.BytesIO())
        with patch("commerce_api.urlopen", side_effect=error):
            with self.assertRaisesRegex(RuntimeError, r"GET /private HTTP 401"):
                api.call("/private?secret=x")

    def test_run_cycle_keeps_one_owned_lease_for_every_http_operation(self):
        lease = Mock()
        context = MagicMock(); context.__enter__.return_value = lease
        self.frappe.cache = Mock(); self.frappe.cache.lock.return_value = context
        with patch.object(self.module, "cycle", return_value=0) as cycle:
            self.assertEqual(self.module.run_cycle(), 0)
        self.frappe.cache.lock.assert_called_once_with("bookstore-commerce-worker", timeout=900, blocking_timeout=1)
        cycle.assert_called_once_with(heartbeat=lease.reacquire)
        context.__exit__.assert_called_once()

    def test_ensure_book_is_idempotent_across_existing_create_and_race(self):
        api = Mock()
        api.call.return_value = {"data": [{"id": "book"}]}
        self.assertEqual(self.module.ensure_book(api, ISBN), {"id": "book"})
        api.call.side_effect = [{"data": []}, {"data": {"id": "created"}}]
        self.assertEqual(self.module.ensure_book(api, ISBN), {"id": "created"})
        api.call.side_effect = [{"data": []}, RuntimeError("unique"), {"data": [{"id": "winner"}]}]
        self.assertEqual(self.module.ensure_book(api, ISBN), {"id": "winner"})
        api.call.side_effect = [{"data": [{"id": "a"}, {"id": "b"}]}]
        with self.assertRaisesRegex(ValueError, "duplicado"):
            self.module.ensure_book(api, ISBN)
        api.call.side_effect = [{"data": []}, RuntimeError("unique"), {"data": []}]
        with self.assertRaisesRegex(RuntimeError, "unique"):
            self.module.ensure_book(api, ISBN)

    def test_price_for_persists_daily_price_and_reads_fixed_approval(self):
        item = self.item(custom_daily_import_price=1)
        rate = Document(name="FX", run_date="2026-11-19", eur_cop=4500)
        self.frappe.get_all.return_value = [rate]
        price = Document(price_list_rate=1); price.update = Mock(side_effect=lambda values: dict.update(price, values)); price.save = Mock()
        self.frappe.new_doc.return_value = price
        with patch.object(self.module, "suggested_price", return_value=(45000, 45000)):
            self.assertEqual(self.module.price_for(item), (45000, "daily:FX"))
        price.save.assert_called_once()
        self.frappe.utils.date_diff.return_value = 2
        self.assertEqual(self.module.price_for(item), (None, None))
        item.custom_daily_import_price = 0
        self.frappe.get_all.return_value = [Document(name="APPROVAL", suggested_price="52000")]
        self.assertEqual(self.module.price_for(item), (52000.0, "APPROVAL"))

    def test_price_reuses_equal_daily_row_and_supplier_outcomes(self):
        item = self.item(custom_daily_import_price=1)
        rate = Document(name="FX", run_date="2026-11-19", eur_cop=4500)
        price = Document(price_list_rate=45000); price.update = Mock(); price.save = Mock()
        self.frappe.get_all.return_value = [rate]
        self.frappe.db.get_value.return_value = "PRICE"
        self.frappe.get_doc.return_value = price
        with patch.object(self.module, "suggested_price", return_value=(45000, 45000)):
            self.assertEqual(self.module.price_for(item), (45000, "daily:FX"))
        price.save.assert_not_called()
        item.custom_commerce_supplier = None
        self.assertFalse(self.module.supplier_available(item))
        item.custom_commerce_supplier = "Manual"
        self.frappe.get_all.return_value = [Document(availability="Agotado")]
        self.assertFalse(self.module.supplier_available(item))

    def test_supplier_and_stock_projection_use_current_offers_and_exclude_web_reservations(self):
        item = self.item()
        self.frappe.get_all.return_value = [Document(availability="Disponible")]
        self.assertTrue(self.module.supplier_available(item))
        self.frappe.get_all.return_value = []
        self.assertFalse(self.module.supplier_available(item))
        item.custom_commerce_supplier = "Manual"
        self.assertTrue(self.module.supplier_available(item))
        self.frappe.db.get_value.return_value = Document(actual_qty=10, reserved_stock=4, reserved_qty=3)
        self.frappe.db.sql.side_effect = [[(2,)], [(1,)]]
        with patch.object(self.module, "projected_stock", return_value=8) as projection:
            self.assertEqual(self.module.stock_projection(item, "Warehouse"), 8)
        projection.assert_called_with(10, 2.0, 0)

    def test_snapshot_projects_store_identity_origin_price_reference_and_supplier_policy(self):
        item = self.item(custom_daily_import_price=1, custom_pvp_eur=10, custom_import_eur=1,
                         custom_local_inventory_import="LOCAL")
        self.frappe.db.get_value.side_effect = ["Spain", "Books", "Colombia"]
        self.frappe.db.exists.return_value = True
        self.frappe.get_doc.return_value = Document(eur_cop=4500, run_date="2026-11-19")
        secondhand = ModuleType("bookstore_imports.secondhand"); secondhand.STORE = "segundazo-libros"; secondhand.images = Mock(return_value=[])
        with patch.dict(sys.modules, {"bookstore_imports.secondhand": secondhand}), \
             patch.object(self.module, "stock_projection", return_value=3), patch.object(self.module, "price_for", return_value=(50000, "daily:FX")), \
             patch.object(self.module, "supplier_available", return_value=True):
            result = self.module.snapshot(item, "location")
        self.assertEqual(result["isbn"], ISBN)
        self.assertEqual(result["stocked_quantity"], 0)
        self.assertEqual(result["mode"], "on_demand")
        self.assertEqual(result["supply_origin"], "import")
        self.assertEqual(result["original_price_reference"]["cop_per_unit"], 4500)
        self.assertEqual(result["metadata_workflow"], "publisher")

    def test_snapshot_covers_used_filosofica_domestic_and_unknown_origins(self):
        secondhand = ModuleType("bookstore_imports.secondhand"); secondhand.STORE = "segundazo-libros"
        secondhand.images = Mock(return_value=["photo"])
        common = [patch.object(self.module, "stock_projection", return_value=2),
                  patch.object(self.module, "price_for", return_value=(None, None)),
                  patch.object(self.module, "supplier_available", return_value=False),
                  patch.dict(sys.modules, {"bookstore_imports.secondhand": secondhand})]
        for context in common: context.start()
        try:
            used = self.item(custom_bookstore_id="segundazo-libros", custom_copy_isbn=ISBN,
                             custom_copy_sku="USED", custom_condition_description="Good")
            self.frappe.db.get_value.side_effect = ["Colombia", "Books", "Colombia"]
            result = self.module.snapshot(used, "location")
            self.assertEqual(result["book_condition"], "used")
            self.assertEqual(result["supply_origin"], "domestic")
            philosophical = self.item(custom_bookstore_id="filosofica", custom_store_isbn=ISBN,
                                      custom_store_sku="PHIL")
            self.frappe.db.get_value.side_effect = [None, "Books", None]
            result = self.module.snapshot(philosophical, "location")
            self.assertEqual(result["sku"], "PHIL")
            self.assertEqual(result["supply_origin"], "unknown")
            self.assertIsNone(result["original_price_reference"])
        finally:
            for context in reversed(common): context.stop()

    def test_local_snapshot_requires_approval_unique_location_price_baseline_and_stable_integer_stock(self):
        item = self.item(custom_local_inventory_import="LOCAL", custom_local_inventory_warehouse="Local",
                         custom_local_price_cop="45000.00", custom_local_delivery_baseline_set=1,
                         custom_local_delivery_baseline=2)
        approval = Document(name="LOCAL", status="Importado", warehouse="Local")
        self.frappe.get_doc.return_value = approval
        locations = [{"id": "location", "metadata": {"supply_type": "local", "erpnext_warehouse": "Local"}}]
        with patch("bookstore_imports.local_stock_ledger.delivered_total", side_effect=[4, 4]), \
             patch("bookstore_imports.local_inventory_policy.acknowledged_deliveries", return_value=2), \
             patch.object(self.module, "stock_projection", return_value=3):
            result = self.module.local_snapshot(item, locations)
        self.assertEqual(result["stocked_quantity"], 3)
        self.assertEqual(result["acknowledged_fulfilled_quantity"], 2)
        self.assertIsNone(self.module.local_snapshot(self.item(), locations))
        item.custom_local_price_cop = "NaN"
        with self.assertRaisesRegex(ValueError, "Precio local"):
            self.module.local_snapshot(item, locations)

    def test_local_snapshot_rejects_each_ownership_and_consistency_boundary(self):
        locations = [{"id": "location", "metadata": {"supply_type": "local", "erpnext_warehouse": "Local"}}]
        base = dict(custom_local_inventory_import="LOCAL", custom_local_inventory_warehouse="Local",
                    custom_local_price_cop="45000.00", custom_local_delivery_baseline_set=1,
                    custom_local_delivery_baseline=0)
        for values, message in [
            ({"custom_bookstore_id": "filosofica"}, "reservado"),
            ({"custom_book_condition": "used"}, "reservado"),
        ]:
            with self.assertRaisesRegex(ValueError, message):
                self.module.local_snapshot(self.item(**base, **values), locations)
        item = self.item(**base)
        self.frappe.get_doc.return_value = Document(name="LOCAL", status="Pendiente", warehouse="Local")
        with self.assertRaisesRegex(ValueError, "aprobación"): self.module.local_snapshot(item, locations)
        self.frappe.get_doc.return_value = Document(name="LOCAL", status="Importado", warehouse="Otra")
        with self.assertRaisesRegex(ValueError, "aprobación"): self.module.local_snapshot(item, locations)
        self.frappe.get_doc.return_value = Document(name="LOCAL", status="Importado", warehouse="Local")
        with self.assertRaisesRegex(ValueError, "ubicación"):
            self.module.local_snapshot(item, [])
        item.custom_local_delivery_baseline_set = 0
        with self.assertRaisesRegex(ValueError, "base explícita"):
            self.module.local_snapshot(item, locations)
        item.custom_local_delivery_baseline_set = 1
        with patch("bookstore_imports.local_stock_ledger.delivered_total", side_effect=[1, 2]), \
             patch.object(self.module, "stock_projection", return_value=3):
            with self.assertRaisesRegex(ValueError, "entregas cambiaron"):
                self.module.local_snapshot(item, locations)
        with patch("bookstore_imports.local_stock_ledger.delivered_total", side_effect=[1, 1]), \
             patch.object(self.module, "stock_projection", return_value=2.5):
            with self.assertRaisesRegex(ValueError, "enteras"):
                self.module.local_snapshot(item, locations)

    def test_cycle_handles_fx_pending_progress_and_item_failures(self):
        directus = Mock(); medusa = Mock()
        medusa.call.side_effect = [
            {"stock_locations": [{"id": "main", "name": "warehouse-co"}]},
            {"result": {"status": "ok"}},
        ]
        self.frappe.get_all.return_value = [self.item()]
        item = self.item()
        self.frappe.get_doc.return_value = item
        moment = SimpleNamespace(hour=13, minute=0)
        fake_datetime = Mock(); fake_datetime.now.return_value = moment
        self.module._next_fx_attempt = 0
        env = {"DIRECTUS_URL":"https://directus", "DIRECTUS_EMAIL":"admin", "DIRECTUS_PASSWORD":"password",
               "MEDUSA_BASE_URL":"https://medusa", "MEDUSA_ADMIN_EMAIL":"admin", "MEDUSA_ADMIN_PASSWORD":"password"}
        with patch.dict(os.environ, env), patch.object(self.module, "datetime", fake_datetime), patch.object(self.module.time, "monotonic", return_value=100), \
             patch.object(self.module, "daily_fx", side_effect=RuntimeError("fx")), \
             patch.object(self.module, "API", side_effect=[directus, medusa]), \
             patch.object(self.module, "sync_pending", side_effect=RuntimeError("pending")), \
             patch.object(self.module, "sync_orders", return_value=2), \
             patch.object(self.module, "snapshot", return_value={"isbn": ISBN}), \
             patch.object(self.module, "local_snapshot", return_value=None), patch.object(self.module, "ensure_book"), \
             patch("builtins.print") as output:
            heartbeat = Mock()
            self.assertEqual(self.module.cycle(heartbeat=heartbeat), 2)
        heartbeat.assert_called_once()
        self.assertIs(directus.heartbeat, heartbeat)
        self.assertIs(medusa.heartbeat, heartbeat)
        self.assertGreaterEqual(self.frappe.db.commit.call_count, 2)
        self.assertTrue(any("commerce_progress" in str(call) for call in output.call_args_list))

        directus = Mock(); medusa = Mock()
        medusa.call.side_effect = [{"stock_locations": [{"id": "main", "name": "warehouse-co"}]},
                                   {"result": {"status": "error"}}]
        self.module._next_fx_attempt = 1000
        with patch.dict(os.environ, env), patch.object(self.module, "datetime", fake_datetime), patch.object(self.module.time, "monotonic", return_value=100), \
             patch.object(self.module, "API", side_effect=[directus, medusa]), patch.object(self.module, "sync_pending", return_value=1), \
             patch.object(self.module, "sync_orders", return_value=0), patch.object(self.module, "snapshot", return_value={"isbn": ISBN}), \
             patch.object(self.module, "ensure_book"), patch("builtins.print"):
            with self.assertRaisesRegex(RuntimeError, "reconciliación"):
                self.module.cycle()

    def test_cycle_reconciles_multiple_local_variants(self):
        directus = Mock(); medusa = Mock()
        medusa.call.side_effect = [
            {"stock_locations": [{"id": "main", "name": "warehouse-co"}]},
            {"result": {"status": "ok"}}, {"result": {"status": "ok"}},
            {"result": {"status": "ok"}}, {"result": {"status": "ok"}},
        ]
        self.frappe.get_all.return_value = [self.item(name=code) for code in ["ONE", "TWO"]]
        self.module._next_fx_attempt = 1000
        moment = SimpleNamespace(hour=10, minute=0)
        fake_datetime = Mock(); fake_datetime.now.return_value = moment
        env = {"DIRECTUS_URL":"https://directus", "DIRECTUS_EMAIL":"admin", "DIRECTUS_PASSWORD":"password",
               "MEDUSA_BASE_URL":"https://medusa", "MEDUSA_ADMIN_EMAIL":"admin", "MEDUSA_ADMIN_PASSWORD":"password"}
        with patch.dict(os.environ, env), patch.object(self.module, "datetime", fake_datetime), \
             patch.object(self.module, "API", side_effect=[directus, medusa]), patch.object(self.module, "sync_pending", return_value=0), \
             patch.object(self.module, "sync_orders", return_value=0), patch.object(self.module, "snapshot", return_value={"isbn": ISBN}), \
             patch.object(self.module, "local_snapshot", return_value={"isbn": ISBN}), patch.object(self.module, "ensure_book"), \
             patch("builtins.print"):
            self.assertEqual(self.module.cycle(), 0)
        self.assertEqual(medusa.call.call_count, 5)


    def test_medusa_targets_fall_back_to_the_shared_backend(self):
        shared = {"MEDUSA_BASE_URL": "https://medusa/", "MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "secret"}
        targets = self.module.medusa_targets(shared)
        self.assertEqual(targets, {store: ("https://medusa", "admin", "secret")
                                   for store in ("literaria", "filosofica", "segundazo-libros")})
        with patch.object(self.module, "API") as api:
            sessions = self.module.medusa_sessions(targets)
        self.assertEqual(len(sessions), 1)
        self.assertEqual(sessions[0]["stores"], ["literaria", "filosofica", "segundazo-libros"])
        api.return_value.login.assert_called_once_with("/auth/user/emailpass", "admin", "secret")
        with self.assertRaisesRegex(KeyError, "MEDUSA_BASE_URL_LITERARIA"):
            self.module.medusa_targets({"MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "secret"})

    def test_medusa_targets_use_each_bookstore_backend_and_account(self):
        env = {"MEDUSA_BASE_URL": "https://medusa", "MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "secret",
               "MEDUSA_BASE_URL_FILOSOFICA": "https://filosofica-api/", "MEDUSA_ADMIN_EMAIL_FILOSOFICA": "fil",
               "MEDUSA_ADMIN_PASSWORD_FILOSOFICA": "fil-secret",
               # Its own URL without its own account keeps the shared account.
               "MEDUSA_BASE_URL_SEGUNDAZO": "https://segundazo-api"}
        targets = self.module.medusa_targets(env)
        self.assertEqual(targets["literaria"], ("https://medusa", "admin", "secret"))
        self.assertEqual(targets["filosofica"], ("https://filosofica-api", "fil", "fil-secret"))
        self.assertEqual(targets["segundazo-libros"], ("https://segundazo-api", "admin", "secret"))
        # Credentials of a store without its own URL are ignored: they would log into the shared backend.
        env = {"MEDUSA_BASE_URL": "https://medusa", "MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "secret",
               "MEDUSA_ADMIN_EMAIL_LITERARIA": "other", "MEDUSA_ADMIN_PASSWORD_LITERARIA": "other-secret"}
        self.assertEqual(self.module.medusa_targets(env)["literaria"], ("https://medusa", "admin", "secret"))

    def test_cycle_routes_each_item_to_its_bookstore_backend(self):
        directus = Mock(); literaria = Mock(); filosofica = Mock()
        literaria.call.side_effect = [{"stock_locations": [{"id": "lit-loc", "name": "warehouse-co"}]},
                                      {"result": {"status": "ok"}}, {"result": {"status": "ok"}}]
        filosofica.call.side_effect = [{"stock_locations": [{"id": "fil-loc", "name": "warehouse-co"}]},
                                       {"result": {"status": "ok"}}]
        items = {"LIT": self.item(name="LIT"), "BLANK": self.item(name="BLANK", custom_bookstore_id=None),
                 "FIL": self.item(name="FIL", custom_bookstore_id="filosofica")}
        self.frappe.get_all.return_value = [items[code] for code in ["LIT", "FIL", "BLANK"]]
        self.frappe.get_doc.side_effect = lambda _doctype, code: items[code]
        self.module._next_fx_attempt = 1000
        fake_datetime = Mock(); fake_datetime.now.return_value = SimpleNamespace(hour=10, minute=0)
        env = {"DIRECTUS_URL": "https://directus", "DIRECTUS_EMAIL": "admin", "DIRECTUS_PASSWORD": "password",
               "MEDUSA_BASE_URL": "https://medusa", "MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "password",
               "MEDUSA_BASE_URL_FILOSOFICA": "https://filosofica-api"}
        snapshot = Mock(side_effect=lambda item, location: {"isbn": ISBN, "item": item.name, "location": location})
        with patch.dict(os.environ, env), patch.object(self.module, "datetime", fake_datetime), \
             patch.object(self.module, "API", side_effect=[directus, literaria, filosofica]) as api, \
             patch.object(self.module, "sync_pending", return_value=0), \
             patch.object(self.module, "sync_orders", side_effect=[1, 2]) as orders, \
             patch.object(self.module, "snapshot", snapshot), patch.object(self.module, "local_snapshot", return_value=None), \
             patch.object(self.module, "ensure_book"), patch("builtins.print"):
            self.assertEqual(self.module.cycle(), 3)
        self.assertEqual([call.args[0] for call in api.call_args_list[1:]], ["https://medusa", "https://filosofica-api"])
        self.assertEqual([call.args[0] for call in orders.call_args_list], [literaria, filosofica])
        sent = lambda backend: [call.args[2] for call in backend.call.call_args_list if call.args[0] == "/admin/erpnext/snapshot"]
        self.assertEqual(sent(literaria), [{"isbn": ISBN, "item": "BLANK", "location": "lit-loc"},
                                           {"isbn": ISBN, "item": "LIT", "location": "lit-loc"}])
        self.assertEqual(sent(filosofica), [{"isbn": ISBN, "item": "FIL", "location": "fil-loc"}])

    def test_inventory_relay_configuration_is_strict_and_validates_only_when_enabled(self):
        heartbeat = Mock()
        self.assertEqual(self.module.inventory_relays(heartbeat, {}), {})
        self.assertEqual(self.module.inventory_relays(heartbeat, {
            "ERP_INVENTORY_RELAY_STORES": " ", "N8N_ERP_INVENTORY_WEBHOOK_URL": "unused",
        }), {})
        configured = {"ERP_INVENTORY_RELAY_STORES": " literaria, filosofica ", **RELAY_ENV}
        routes = self.module.inventory_relays(heartbeat, configured)
        self.assertEqual(set(routes), {"literaria", "filosofica"})
        api, path = routes["literaria"]
        self.assertEqual(routes["filosofica"], (api, path))
        self.assertEqual((api.url, path), ("https://relay.test", RELAY_PATH))
        self.assertIs(api.heartbeat, heartbeat)
        self.assertEqual(api.token, RELAY_ENV["N8N_ERP_INVENTORY_WEBHOOK_TOKEN"])

        for replace, expected in (
                ({"ERP_INVENTORY_RELAY_STORES": "segundazo-libros"}, "ERP_INVENTORY_RELAY_STORES"),
                ({"ERP_INVENTORY_RELAY_STORES": "literaria,"}, "ERP_INVENTORY_RELAY_STORES"),
                ({"ERP_INVENTORY_RELAY_STORES": "Filosofica"}, "ERP_INVENTORY_RELAY_STORES"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_URL": ""}, "N8N_ERP_INVENTORY_WEBHOOK_URL"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_URL": "https://relay.test"}, "N8N_ERP_INVENTORY_WEBHOOK_URL"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_URL": "https://user:secret@relay.test/data"},
                 "N8N_ERP_INVENTORY_WEBHOOK_URL"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_URL": "https://relay.test/data?secret=x"},
                 "N8N_ERP_INVENTORY_WEBHOOK_URL"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_URL": "https://relay.test:bad/data"}, "N8N_ERP_INVENTORY_WEBHOOK_URL"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_TOKEN": ""}, "N8N_ERP_INVENTORY_WEBHOOK_TOKEN"),
                ({"N8N_ERP_INVENTORY_WEBHOOK_TOKEN": "secret value"}, "N8N_ERP_INVENTORY_WEBHOOK_TOKEN")):
            with self.subTest(expected=expected):
                with self.assertRaisesRegex(ValueError, expected) as error:
                    self.module.inventory_relays(heartbeat, {**configured, **replace})
                self.assertNotIn("secret", str(error.exception))

    def test_cycle_rollout_routes_selected_store_only_and_preserves_order_and_snapshot_content(self):
        items = {"FIL": self.item(name="FIL", custom_bookstore_id="filosofica"), "LIT": self.item(name="LIT")}
        self.frappe.get_all.return_value = list(items.values())
        self.frappe.get_doc.side_effect = lambda _doctype, code: items[code]
        self.module._next_fx_attempt = float("inf")
        lit = {"isbn": ISBN, "price_approval": "ERP", "stocked_quantity": 0}
        fil = {"isbn": ISBN, "sku": f"filosofica-{ISBN}", "approved_price": 42000, "stocked_quantity": 3}
        local = {"isbn": ISBN, "stocked_quantity": 4, "acknowledged_fulfilled_quantity": 2}
        for enabled_store in ("literaria", "filosofica"):
            with self.subTest(enabled_store=enabled_store):
                calls = []
                directus, medusa, relay, heartbeat = Mock(), Mock(), Mock(), Mock()
                def direct_call(path, method='GET', payload=None):
                    calls.append(("medusa", path, payload))
                    if method == "GET":
                        return {"stock_locations": [{"id": "main", "name": "warehouse-co"}]}
                    return {"result": {"status": "ready"}}
                def relay_post(path, envelope):
                    calls.append(("n8n", path, envelope))
                    return {"result": {"status": "ready", "inventoryItemId": "iitem-book"}}
                medusa.call.side_effect = direct_call
                relay.post_confirmed_snapshot.side_effect = relay_post
                env = {**SOURCE_ENV, **RELAY_ENV, "ERP_INVENTORY_RELAY_STORES": enabled_store}
                with patch.dict(os.environ, env, clear=True), \
                     patch.object(self.module, "API", side_effect=[directus, medusa, relay]), \
                     patch.object(self.module, "sync_pending", return_value=0), \
                     patch.object(self.module, "sync_orders", side_effect=lambda api: calls.append(("orders", api)) or 0), \
                     patch.object(self.module, "snapshot", side_effect=lambda item, _: fil if item.name == "FIL" else lit), \
                     patch.object(self.module, "local_snapshot", side_effect=lambda item, _: local if item.name == "LIT" else None), \
                     patch.object(self.module, "ensure_book"), patch("builtins.print"):
                    self.assertEqual(self.module.cycle(heartbeat=heartbeat), 0)
                self.assertIs(relay.heartbeat, heartbeat)
                self.assertEqual(calls[:2], [("orders", medusa), ("medusa", "/admin/stock-locations", None)])
                if enabled_store == "literaria":
                    self.assertEqual(calls[2:], [
                        ("medusa", "/admin/erpnext/snapshot", fil),
                        ("n8n", RELAY_PATH, {"bookstore_id": "literaria", "snapshot_kind": "standard", "snapshot": lit}),
                        ("n8n", RELAY_PATH, {"bookstore_id": "literaria", "snapshot_kind": "local", "snapshot": local}),
                    ])
                else:
                    self.assertEqual(calls[2:], [
                        ("n8n", RELAY_PATH, {"bookstore_id": "filosofica", "snapshot_kind": "standard", "snapshot": fil}),
                        ("medusa", "/admin/erpnext/snapshot", lit),
                        ("medusa", "/admin/erpnext/local-snapshot", local),
                    ])

    def test_cycle_relay_failure_resumes_without_a_direct_fallback_or_an_early_checkpoint(self):
        items = {code: self.item(name=code) for code in ("A", "B")}
        self.frappe.get_all.return_value = list(items.values())
        self.frappe.get_doc.side_effect = lambda _doctype, code: items[code]
        self.module._next_fx_attempt = float("inf")
        stored = {}
        self.frappe.db.get_global.side_effect = stored.get
        self.frappe.db.set_global.side_effect = lambda key, value: stored.update({key: value})
        env = {**SOURCE_ENV, **RELAY_ENV, "ERP_INVENTORY_RELAY_STORES": "literaria"}
        success = {"result": {"status": "awaiting_sources", "inventoryItemId": "iitem-book"}}
        def run(outcomes, *, failure=False):
            medusa, relay = Mock(), Mock()
            medusa.call.return_value = {"stock_locations": [{"id": "main", "name": "warehouse-co"}]}
            relay.post_confirmed_snapshot.side_effect = outcomes
            with patch.dict(os.environ, env, clear=True), \
                 patch.object(self.module, "API", side_effect=[Mock(), medusa, relay]), \
                 patch.object(self.module, "sync_pending", return_value=0), \
                 patch.object(self.module, "sync_orders", return_value=0), \
                 patch.object(self.module, "snapshot", side_effect=lambda item, _: {"isbn": ISBN, "item": item.name}), \
                 patch.object(self.module, "local_snapshot", side_effect=lambda item, _: {"isbn": ISBN, "item": item.name}), \
                 patch.object(self.module, "ensure_book"), patch("builtins.print"):
                if failure:
                    with self.assertRaisesRegex(RuntimeError, "no devolvió el resultado"):
                        self.module.cycle()
                else:
                    self.assertEqual(self.module.cycle(), 0)
            medusa.call.assert_called_once_with("/admin/stock-locations")
            return [(call.args[1]["snapshot"]["item"], call.args[1]["snapshot_kind"])
                    for call in relay.post_confirmed_snapshot.call_args_list]
        self.assertEqual(run([success, success, success, {"accepted": 1}], failure=True),
                         [("A", "standard"), ("A", "local"), ("B", "standard"), ("B", "local")])
        self.assertEqual(json.loads(stored[self.module.CHECKPOINT_KEY])["last_item"], "A")
        self.assertEqual(run([success, success]), [("B", "standard"), ("B", "local")])
        self.assertIsNone(stored[self.module.CHECKPOINT_KEY])

    def test_item_bookstore_order_is_stable_without_numeric_skus_preempting_other_stores(self):
        rows=[self.item(name='9788433980830'),self.item(name='filosofica-9791387521493',custom_bookstore_id='filosofica'),
              self.item(name='BLANK',custom_bookstore_id=None),self.item(name='EMPTY',custom_bookstore_id=''),
              self.item(name='WRONG-TYPE',custom_bookstore_id=0)]
        self.assertEqual(sorted((self.module.item_bookstore(row),row.name) for row in rows),[
            ('filosofica','filosofica-9791387521493'),('literaria','9788433980830'),
            ('literaria','BLANK'),('literaria','EMPTY'),('literaria','WRONG-TYPE')])

    def test_checkpoint_scope_tracks_data_targets_but_not_credentials(self):
        targets={"literaria":("https://medusa","admin","secret")}
        with patch.dict(os.environ,{"DIRECTUS_URL":"https://directus","ERP_WAREHOUSE":"Main"}):
            scope=self.module.checkpoint_scope(targets)
            self.assertEqual(scope,self.module.checkpoint_scope({"literaria":("https://medusa","new","new-secret")}))
            self.assertNotEqual(scope,self.module.checkpoint_scope({"filosofica":targets['literaria']}))
            self.assertNotEqual(scope,self.module.checkpoint_scope({"literaria":("https://other","admin","secret")}))
            with patch.dict(os.environ,{"ERP_WAREHOUSE":"Other"}):
                self.assertNotEqual(scope,self.module.checkpoint_scope(targets))
            with patch.dict(os.environ,{"DIRECTUS_URL":"https://other"}):
                self.assertNotEqual(scope,self.module.checkpoint_scope(targets))

    def test_checkpoint_is_committed_and_invalid_state_never_skips_items(self):
        self.assertIsNone(self.module.resume_after('scope'))
        self.module.acknowledge_item('scope','A')
        key,raw=self.frappe.db.set_global.call_args.args
        self.assertEqual(key,self.module.CHECKPOINT_KEY)
        self.assertEqual(json.loads(raw),{'version':1,'scope':'scope','last_bookstore':'literaria','last_item':'A'})
        self.frappe.db.commit.assert_called_once()
        self.frappe.db.get_global.return_value=raw
        self.assertEqual(self.module.resume_after('scope'),('literaria','A'))
        with patch('builtins.print') as output:
            self.assertIsNone(self.module.resume_after('other'))
        self.assertIn('target_scope_changed',str(output.call_args))
        for invalid in ['not-json','[]','null','{}','{"version":2}',
                        json.dumps({'version':1,'scope':'scope','last_item':''}),
                        json.dumps({'version':1,'scope':None,'last_item':'A'})]:
            with self.subTest(invalid=invalid):
                self.frappe.db.get_global.return_value=invalid
                with self.assertRaisesRegex(ValueError,'no se omitieron'):
                    self.module.resume_after('scope')

    def test_cycle_resumes_after_acknowledged_prefix_and_never_acknowledges_uncertain_item(self):
        env={"DIRECTUS_URL":"https://directus","DIRECTUS_EMAIL":"admin","DIRECTUS_PASSWORD":"password",
             "MEDUSA_BASE_URL":"https://medusa","MEDUSA_ADMIN_EMAIL":"admin","MEDUSA_ADMIN_PASSWORD":"password"}
        stored={};sent=[]
        self.frappe.db.get_global.side_effect=lambda key:stored.get(key)
        self.frappe.db.set_global.side_effect=lambda key,value:stored.update({key:value})
        self.frappe.get_all.return_value=[self.item(name=code) for code in ['C','A','B']]
        self.frappe.get_doc.side_effect=lambda _doctype,code:self.item(name=code)
        self.module._next_fx_attempt=float('inf')
        def backend(failure=None):
            api=Mock()
            def call(path,method='GET',payload=None):
                if path=='/admin/stock-locations':return {'stock_locations':[{'name':'warehouse-co','id':'main'}]}
                sent.append((path,payload['item']))
                if payload['item']==failure:raise TimeoutError('uncertain response')
                return {'result':{'status':'ok'}}
            api.call.side_effect=call
            return api
        def run(failure=None,local=None):
            with patch.dict(os.environ,env),patch.object(self.module,'API',side_effect=[Mock(),backend(failure)]), \
                 patch.object(self.module,'sync_pending',return_value=0),patch.object(self.module,'sync_orders',return_value=0), \
                 patch.object(self.module,'snapshot',side_effect=lambda item,_location:{'isbn':ISBN,'item':item.name}), \
                 patch.object(self.module,'local_snapshot',return_value=local),patch.object(self.module,'ensure_book'),patch('builtins.print'):
                return self.module.cycle()
        with self.assertRaises(TimeoutError):run('B')
        self.assertEqual(sent,[('/admin/erpnext/snapshot','A'),('/admin/erpnext/snapshot','B')])
        self.assertEqual(json.loads(stored[self.module.CHECKPOINT_KEY])['last_item'],'A')
        # A new cycle/process may finish B; already acknowledged A is not replayed.
        sent.clear()
        self.assertEqual(run(),0)
        self.assertEqual(sent,[('/admin/erpnext/snapshot','B'),('/admin/erpnext/snapshot','C')])
        self.assertIsNone(stored[self.module.CHECKPOINT_KEY])
        sent.clear();run()
        self.assertEqual([code for _,code in sent],['A','B','C'])

    def test_local_snapshot_must_also_be_acknowledged_before_checkpoint(self):
        env={"DIRECTUS_URL":"https://directus","DIRECTUS_EMAIL":"admin","DIRECTUS_PASSWORD":"password",
             "MEDUSA_BASE_URL":"https://medusa","MEDUSA_ADMIN_EMAIL":"admin","MEDUSA_ADMIN_PASSWORD":"password"}
        self.frappe.get_all.return_value=[self.item(name='A')]
        self.frappe.get_doc.return_value=self.item(name='A')
        medusa=Mock();medusa.call.side_effect=[{'stock_locations':[{'name':'warehouse-co','id':'main'}]},
                                             {'result':{'status':'ok'}},TimeoutError('local response lost')]
        self.module._next_fx_attempt=float('inf')
        with patch.dict(os.environ,env),patch.object(self.module,'API',side_effect=[Mock(),medusa]), \
             patch.object(self.module,'sync_pending',return_value=0),patch.object(self.module,'sync_orders',return_value=0), \
             patch.object(self.module,'snapshot',return_value={'isbn':ISBN}), \
             patch.object(self.module,'local_snapshot',return_value={'isbn':ISBN}),patch.object(self.module,'ensure_book'),patch('builtins.print'):
            with self.assertRaises(TimeoutError):self.module.cycle()
        self.frappe.db.set_global.assert_not_called()

    def test_checkpoint_commit_failure_is_not_treated_as_an_acknowledgment(self):
        self.frappe.db.commit.side_effect=RuntimeError('database unavailable')
        with self.assertRaisesRegex(RuntimeError,'database unavailable'):
            self.module.acknowledge_item('scope','A')
        self.frappe.db.commit.assert_called_once()

    def test_cursor_for_removed_last_item_and_finished_pass_does_not_erase_stock(self):
        env={"DIRECTUS_URL":"https://directus","DIRECTUS_EMAIL":"admin","DIRECTUS_PASSWORD":"password",
             "MEDUSA_BASE_URL":"https://medusa","MEDUSA_ADMIN_EMAIL":"admin","MEDUSA_ADMIN_PASSWORD":"password"}
        with patch.dict(os.environ,env):scope=self.module.checkpoint_scope(self.module.medusa_targets())
        self.frappe.db.get_global.return_value=json.dumps({'version':1,'scope':scope,'last_bookstore':'literaria','last_item':'Z-removed'})
        self.frappe.get_all.return_value=[self.item(name='A')]
        medusa=Mock();medusa.call.return_value={'stock_locations':[{'name':'warehouse-co','id':'main'}]}
        self.module._next_fx_attempt=float('inf')
        with patch.dict(os.environ,env),patch.object(self.module,'API',side_effect=[Mock(),medusa]), \
             patch.object(self.module,'sync_pending',return_value=0),patch.object(self.module,'sync_orders',return_value=0), \
             patch.object(self.module,'snapshot') as snapshot,patch('builtins.print'):
            self.assertEqual(self.module.cycle(),0)
        snapshot.assert_not_called()
        self.frappe.db.set_global.assert_called_once_with(self.module.CHECKPOINT_KEY,None)
        self.frappe.get_doc.assert_not_called()

    def test_cycle_rejects_an_unknown_bookstore(self):
        directus = Mock(); medusa = Mock()
        medusa.call.side_effect = [{"stock_locations": [{"id": "main", "name": "warehouse-co"}]}]
        self.frappe.get_all.return_value = [self.item(name="ODD", custom_bookstore_id="otra")]
        self.frappe.get_doc.return_value = self.item(name="ODD", custom_bookstore_id="otra")
        self.module._next_fx_attempt = 1000
        fake_datetime = Mock(); fake_datetime.now.return_value = SimpleNamespace(hour=10, minute=0)
        env = {"DIRECTUS_URL": "https://directus", "DIRECTUS_EMAIL": "admin", "DIRECTUS_PASSWORD": "password",
               "MEDUSA_BASE_URL": "https://medusa", "MEDUSA_ADMIN_EMAIL": "admin", "MEDUSA_ADMIN_PASSWORD": "password"}
        with patch.dict(os.environ, env), patch.object(self.module, "datetime", fake_datetime), \
             patch.object(self.module, "API", side_effect=[directus, medusa]), patch.object(self.module, "sync_pending", return_value=0), \
             patch.object(self.module, "sync_orders", return_value=0), patch.object(self.module, "snapshot") as snapshot, \
             patch.object(self.module, "ensure_book"), patch("builtins.print"):
            with self.assertRaisesRegex(ValueError, "Librería desconocida: otra"):
                self.module.cycle()
        snapshot.assert_not_called()
        self.assertEqual(medusa.call.call_count, 1)


    def split_env(self):
        return {
            **SOURCE_ENV, **RELAY_ENV, "MEDUSA_SPLIT_STORES": "literaria,filosofica,segundazo-libros",
            "MEDUSA_BASE_URL_LITERARIA": "https://lit.test", "MEDUSA_BASE_URL_FILOSOFICA": "https://fil.test",
            "MEDUSA_BASE_URL_SEGUNDAZO": "https://used.test", "N8N_COMMERCE_WEBHOOK_URL": "https://relay.test/webhook/used",
            "N8N_COMMERCE_WEBHOOK_TOKEN": "fixture-secondhand",
        }

    def test_separate_origins_require_explicit_destinations_and_keep_legacy_orders_once(self):
        env = self.split_env()
        for changes in [
            {"MEDUSA_SPLIT_STORES": "other"}, {"MEDUSA_SPLIT_STORES": "literaria,literaria"},
            {"MEDUSA_SPLIT_STORES": "literaria", "MEDUSA_LEGACY_ORDERS_RETIRED": "true"},
            {"MEDUSA_BASE_URL": ""}, {"MEDUSA_BASE_URL_LITERARIA": "https://medusa"},
            {"MEDUSA_BASE_URL_SEGUNDAZO": "http://used.test"}, {"MEDUSA_BASE_URL_FILOSOFICA": "https://lit.test"},
        ]:
            with self.assertRaises(ValueError):
                self.module.medusa_targets({**env, **changes})
        partial = {**env, "MEDUSA_SPLIT_STORES": "filosofica"}
        targets = self.module.medusa_targets(partial)
        self.assertEqual(targets["literaria"], ("https://medusa", None, None))
        sessions, relays = self.module.split_sessions(targets, None, partial)
        self.assertEqual([session["source"] for session in sessions if session["source"]], ["filosofica", "shared"])
        with self.assertRaises(ValueError):
            self.module.send_inventory_snapshot(sessions[0]["api"], relays["filosofica"], "filosofica", "standard", {})
        with self.assertRaises(ValueError):
            self.module.split_sessions(targets, None, {**partial, "N8N_COMMERCE_WEBHOOK_URL": RELAY_ENV["N8N_ERP_INVENTORY_WEBHOOK_URL"]})
        retired = {**env, "MEDUSA_LEGACY_ORDERS_RETIRED": "true", "MEDUSA_BASE_URL": ""}
        sessions, _ = self.module.split_sessions(self.module.medusa_targets(retired), None, retired)
        self.assertEqual(len(sessions), 3)
        with patch.dict(os.environ, env):
            self.assertNotEqual(self.module.checkpoint_scope(targets), self.module.checkpoint_scope(self.module.medusa_targets()))

    def test_routed_cycle_uses_one_order_reader_per_origin_and_consistent_location_and_snapshot(self):
        env = self.split_env()
        stores = env["MEDUSA_SPLIT_STORES"].split(",")
        items = {store: self.item(name=store, custom_bookstore_id=store) for store in stores}
        self.frappe.get_all.return_value = list(items.values())
        self.frappe.get_doc.side_effect = lambda _doctype, code: items[code]
        self.module._next_fx_attempt = float("inf")
        destinations = {store: origin for store, (origin, _, _) in self.module.medusa_targets(env).items()}
        destinations["shared"] = env["MEDUSA_BASE_URL"]
        orders, locations, writes = [], [], []
        def relay(path, body):
            store = body["bookstore_id"]
            self.assertEqual(body["expected_origin"], destinations[store])
            self.assertEqual(body["split_stores"], env["MEDUSA_SPLIT_STORES"])
            if body.get("operation") == "orders":
                orders.append(store)
                return {"orders": []}
            if body.get("operation") == "locations":
                locations.append(store)
                return {"stock_locations": [{"name": "warehouse-co", "id": "loc-" + store}]}
            self.assertEqual(body["snapshot"]["location_id"], "loc-" + store)
            self.assertEqual(path, "/webhook/used" if store == "segundazo-libros" else RELAY_PATH)
            writes.append(store)
            return {"result": {"status": "ready", "inventoryItemId": store}}
        with patch.dict(os.environ, env), patch.object(self.module.API, "login") as login, \
             patch.object(self.module.API, "post_confirmed_snapshot", side_effect=relay), \
             patch.object(self.module, "sync_pending", return_value=0), patch.object(self.module, "ensure_book"), \
             patch.object(self.module, "local_snapshot", return_value=None), \
             patch.object(self.module, "snapshot", side_effect=lambda item, loc: {"isbn": ISBN, "location_id": loc}):
            self.assertEqual(self.module.cycle(), 0)
            login.assert_called_once()
            self.assertEqual(orders, [*stores, "shared"])
            self.assertEqual(locations, stores)
            self.assertEqual(writes, sorted(stores))
            with patch.object(self.module, "sync_routed_orders", return_value=1), self.assertRaises(RuntimeError):
                self.module.cycle()
            self.assertEqual(writes, sorted(stores))

    def test_legacy_reservations_and_deliveries_are_not_credited_to_new_literaria(self):
        item = self.item(custom_local_inventory_import="LOCAL", custom_local_inventory_warehouse="Local",
                         custom_local_price_cop="45000.00", custom_local_delivery_baseline_set=1,
                         custom_local_delivery_baseline=12)
        self.frappe.get_doc.return_value = Document(name="LOCAL", status="Importado", warehouse="Local")
        self.frappe.db.get_value.return_value = Document(actual_qty=10, reserved_stock=4, reserved_qty=3)
        self.frappe.db.sql.side_effect = [[(1,)], [(2,)], [(1,)], [(1,)]]
        with patch.dict(os.environ, self.split_env()):
            result = self.module.local_snapshot(item, [{"id": "loc", "metadata": {"supply_type": "local", "erpnext_warehouse": "Local"}}])
        self.assertEqual(result["acknowledged_fulfilled_quantity"], 1)
        self.assertEqual(result["stocked_quantity"], 8)
        for call in self.frappe.db.sql.call_args_list:
            self.assertEqual(call.args[1][-1], "literaria:%")


    def test_relay_scopes_native_order_and_merges_only_payment_ids_on_retry(self):
        order = {"id": "order_1", "items": [{"variant_sku": ISBN}], "status": "pending",
                 "payment_collections": [{"payment_sessions": [{"id": "ps_1", "data": "private"}]}]}
        item = self.item()
        existing = Document(name="SO-1", custom_medusa_bookstore="literaria", custom_medusa_payment_sessions='["ps_0"]')
        with patch("commerce_orders.sync_order") as consume:
            self.frappe.db.get_value.side_effect = [item, None, "SO-1", item, existing, item]
            self.module.sync_routed_order(order, "literaria")
            self.assertEqual(consume.call_args.args[0]["id"], "literaria:order_1")
            self.assertEqual(self.frappe.db.set_value.call_args.args[2], {
                "custom_medusa_bookstore": "literaria", "custom_medusa_payment_sessions": '["ps_1"]'})
            self.module.sync_routed_order(order, "shared")
            self.assertEqual(consume.call_args.args[0]["id"], "order_1")
            self.assertEqual(self.frappe.db.set_value.call_args.args[2]["custom_medusa_payment_sessions"], '["ps_0", "ps_1"]')
            with self.assertRaisesRegex(ValueError, "corresponde"):
                self.module.sync_routed_order(order, "filosofica")
            existing.custom_medusa_bookstore = "segundazo-libros"
            self.frappe.db.get_value.side_effect = [item, existing, None, None, item, item, None, None]
            with self.assertRaisesRegex(ValueError, "cambió"):
                self.module.sync_routed_order(order, "shared")
            self.assertIsNone(self.module.sync_routed_order(order, "shared"))
            with self.assertRaisesRegex(ValueError, "desconocidas"):
                self.module.sync_routed_order(order, "literaria")
            with self.assertRaisesRegex(ValueError, "inválido"):
                self.module.sync_routed_order({**order, "id": "bad:id"}, "literaria")
            with self.assertRaisesRegex(RuntimeError, "Falta"):
                self.module.sync_routed_order(order, "literaria")
            self.assertEqual(consume.call_count, 3)

    def test_relay_rejects_incomplete_orders_and_uses_fixed_pages(self):
        api = Mock()
        api.read.side_effect = [{"orders": [{}] * 100}, {"orders": []}, {}]
        with patch.object(self.module, "sync_routed_order", side_effect=[ValueError()] + [None] * 99) as consume:
            self.assertEqual(self.module.sync_routed_orders(api, "literaria"), 1)
            self.assertEqual(consume.call_count, 100)
            self.frappe.db.rollback.assert_called_once()
            api.read.assert_called_with("orders", offset=100)
            with self.assertRaisesRegex(RuntimeError, "incompleta"):
                self.module.sync_routed_orders(api, "shared")
            api.call.assert_not_called()


if __name__ == "__main__":
    unittest.main()

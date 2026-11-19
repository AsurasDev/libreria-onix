import importlib
import io
import json
import os
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError


ISBN = "9788433980830"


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
        with patch.object(self.module, "urlopen", return_value=Response({"data": {"access_token": "token"}})) as open_call:
            api.login("/login", "user@test", "password")
        self.assertEqual(api.token, "token")
        request = open_call.call_args.args[0]
        self.assertEqual(request.method, "POST")
        with patch.object(self.module, "urlopen", return_value=Response({"ok": True})):
            self.assertEqual(api.call("/resource"), {"ok": True})
        error = HTTPError("https://service.test/private?secret=x", 401, "Unauthorized", {}, io.BytesIO())
        with patch.object(self.module, "urlopen", side_effect=error):
            with self.assertRaisesRegex(RuntimeError, r"GET /private HTTP 401"):
                api.call("/private?secret=x")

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


if __name__ == "__main__":
    unittest.main()

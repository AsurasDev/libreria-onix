import importlib
import sys
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


class Document(dict):
    def __getattribute__(self, name):
        if name not in {"__class__", "__dict__"} and dict.__contains__(self, name):
            return dict.__getitem__(self, name)
        return dict.__getattribute__(self, name)

    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value

    def set(self, key, value):
        self[key] = value


class CommerceOrderTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items()
                         if name.startswith("frappe") or name.startswith("erpnext") or name == "commerce_orders"}
        self.frappe = ModuleType("frappe")
        utils = ModuleType("frappe.utils"); utils.nowdate = Mock(return_value="2026-11-19")
        self.frappe.utils = utils
        self.frappe.db = Mock(); self.frappe.get_all = Mock(return_value=[]); self.frappe.get_doc = Mock()
        self.context = patch.dict(sys.modules, {"frappe": self.frappe, "frappe.utils": utils})
        self.context.start(); sys.modules.pop("commerce_orders", None)
        self.module = importlib.import_module("commerce_orders")

    def tearDown(self):
        self.context.stop()
        for name in list(sys.modules):
            if (name.startswith("erpnext") or name == "commerce_orders") and name not in self.previous:
                del sys.modules[name]

    def order(self, **values):
        order = {"id": "order", "status": "pending", "currency_code": "cop",
                 "shipping_address": {"city": "Bogotá"}, "items": [{"id": "line", "variant_sku": "9788433980830",
                 "quantity": 2, "unit_price": 45000, "fulfilled_quantity": 0}]}
        order.update(values); return order

    def item(self, **values):
        defaults = dict(name="ITEM", custom_local_inventory_import=None, custom_local_inventory_warehouse=None,
                        custom_bookstore_id="literaria", custom_book_condition="new", custom_commerce_supplier=None,
                        custom_commerce_lead_days=5)
        defaults.update(values); return Document(defaults)

    def sales_order(self, order, item, **values):
        row = Document(name="so-line", custom_medusa_line_id="line", item_code=item.name,
                       warehouse="Estanteria Demo - LAD", qty=2, rate=45000, delivered_qty=0)
        so = Document(name="SO-1", docstatus=1, items=[row], **values)
        for method in ["insert", "submit", "create_stock_reservation_entries", "reload", "cancel_stock_reservation_entries", "cancel"]:
            so[method] = Mock()
        return so

    def install_delivery(self, delivery):
        module = ModuleType("erpnext.selling.doctype.sales_order.sales_order")
        module.make_delivery_note = Mock(return_value=delivery)
        return patch.dict(sys.modules, {
            "erpnext": ModuleType("erpnext"), "erpnext.selling": ModuleType("erpnext.selling"),
            "erpnext.selling.doctype": ModuleType("erpnext.selling.doctype"),
            "erpnext.selling.doctype.sales_order": ModuleType("erpnext.selling.doctype.sales_order"),
            "erpnext.selling.doctype.sales_order.sales_order": module,
        }), module

    def configure_db(self, item, existing=None, holiday_list="CO Holidays"):
        def get_value(doctype, filters, field=None):
            if doctype == "Item": return item.name
            if doctype == "Sales Order": return existing
            if doctype == "Company": return holiday_list
            return None
        self.frappe.db.get_value.side_effect = get_value

    def test_new_order_creates_submitted_native_sales_order_and_reservations(self):
        order = self.order(); item = self.item(); so = self.sales_order(order, item)
        self.configure_db(item)
        self.frappe.get_doc.side_effect = lambda value, *_args: item if value == "Item" else so
        delivery = Document(items=[]); delivery.insert = Mock(); delivery.submit = Mock()
        context, _module = self.install_delivery(delivery)
        with context, patch.object(self.module, "business_date", side_effect=lambda date, days, _holidays: f"{date}+{days}"):
            self.module.sync_order(order)
        so.insert.assert_called_once(); so.submit.assert_called_once()
        so.create_stock_reservation_entries.assert_called_once_with(notify=False)
        self.frappe.db.commit.assert_called_once()
        created = self.frappe.get_doc.call_args_list[-1].args[0]
        self.assertEqual(created["currency"], "COP")
        self.assertEqual(created["items"][0]["reserve_stock"], 1)

    def test_local_and_imported_lines_enforce_owned_warehouses_and_lead_policies(self):
        local = self.item(custom_local_inventory_import="LOCAL", custom_local_inventory_warehouse="Local")
        order = self.order(items=[{**self.order()["items"][0], "variant_sku": "literaria-local-9788433980830"}])
        so = self.sales_order(order, local); so.items[0].warehouse = "Local"
        self.configure_db(local)
        self.frappe.get_doc.side_effect = lambda value, *_args: local if value == "Item" else so
        context, _module = self.install_delivery(Document(items=[]))
        with context, patch.object(self.module, "business_date", return_value="delivery"):
            self.module.sync_order(order)

        invalid = self.item(custom_local_inventory_import=None)
        self.configure_db(invalid)
        self.frappe.get_doc.side_effect = lambda value, *_args: invalid if value == "Item" else so
        with context:
            with self.assertRaisesRegex(ValueError, "aprobación"):
                self.module.sync_order(order)

        imported = self.item(custom_local_inventory_import="LOCAL", custom_local_inventory_warehouse="Import",
                             custom_commerce_supplier="Celesa")
        self.configure_db(imported)
        self.frappe.get_doc.side_effect = lambda value, *_args: imported if value == "Item" else so
        with patch.dict("os.environ", {"ERP_CELESA_WAREHOUSE": "Import"}), context:
            with self.assertRaisesRegex(ValueError, "distinta"):
                self.module.sync_order(self.order())

    def test_cancellation_is_idempotent_and_refuses_delivered_orders(self):
        item = self.item(); order = self.order(status="canceled"); so = self.sales_order(order, item)
        self.configure_db(item, existing="SO-1")
        self.frappe.get_doc.side_effect = lambda value, *_args: item if value == "Item" else so
        context, _module = self.install_delivery(Document(items=[]))
        with context:
            self.module.sync_order(order)
        so.cancel_stock_reservation_entries.assert_called_once_with(notify=False); so.cancel.assert_called_once()
        so.items[0].delivered_qty = 1
        with context:
            with self.assertRaisesRegex(ValueError, "devolución"):
                self.module.sync_order(order)

    def test_missing_lines_currency_calendar_and_inactive_orders_fail_closed(self):
        item = self.item()
        self.frappe.db.get_value.side_effect = lambda doctype, *_args: None
        context, _module = self.install_delivery(Document(items=[]))
        with context:
            self.assertIsNone(self.module.sync_order(self.order(items=[{**self.order()["items"][0], "variant_sku": None}])))
        self.configure_db(item)
        self.frappe.get_doc.return_value = item
        with context, self.assertRaisesRegex(ValueError, "COP"):
            self.module.sync_order(self.order(currency_code="eur"))

        local = self.item(custom_local_inventory_import="LOCAL", custom_local_inventory_warehouse="Local")
        order = self.order(items=[{**self.order()["items"][0], "variant_sku": "literaria-local-9788433980830"}])
        self.configure_db(local, holiday_list=None)
        self.frappe.get_doc.return_value = local
        with context, self.assertRaisesRegex(ValueError, "calendario"):
            self.module.sync_order(order)

        so = self.sales_order(self.order(), item); so.docstatus = 0
        self.configure_db(item, existing="SO-1")
        self.frappe.get_doc.side_effect = lambda value, *_args: item if value == "Item" else so
        with context, self.assertRaisesRegex(ValueError, "cancelado"):
            self.module.sync_order(self.order())
        with context:
            self.assertIsNone(self.module.sync_order(self.order(status="canceled")))
        self.configure_db(item, existing=None)
        self.frappe.get_doc.return_value = item
        with context:
            self.assertIsNone(self.module.sync_order(self.order(status="canceled")))
        with context, patch.object(self.module, "order_identity", return_value=("isbn", None, False)):
            self.assertIsNone(self.module.sync_order(self.order()))

    def test_existing_order_rejects_line_drift_and_fulfillment_bounds(self):
        item = self.item(); order = self.order(); context, _module = self.install_delivery(Document(items=[]))
        self.configure_db(item, existing="SO-1")
        cases = [
            (lambda so: so.items[0].update(custom_medusa_line_id="unknown"), "Cambio de líneas"),
            (lambda so: so.items[0].update(warehouse="Other"), "Cambió identidad"),
            (lambda so: so.items[0].update(delivered_qty=1), "Entrega revertida"),
            (lambda so: None, "más unidades"),
        ]
        for index, (mutate, message) in enumerate(cases):
            current = self.order()
            if index == 2:
                current["items"][0]["fulfilled_quantity"] = 0
            if index == 3:
                current["items"][0]["fulfilled_quantity"] = 3
            so = self.sales_order(current, item)
            mutate(so)
            self.frappe.get_doc.side_effect = lambda value, *_args, so=so: item if value == "Item" else so
            with context, self.assertRaisesRegex(ValueError, message):
                self.module.sync_order(current)

    def test_no_delivery_delta_and_existing_fulfillment_are_idempotent(self):
        item = self.item(); order = self.order(); so = self.sales_order(order, item)
        self.configure_db(item, existing="SO-1")
        self.frappe.get_doc.side_effect = lambda value, *_args: item if value == "Item" else so
        delivery = Document(items=[]); context, delivery_module = self.install_delivery(delivery)
        with context:
            self.module.sync_order(order)
        delivery_module.make_delivery_note.assert_not_called()

        order["items"][0]["detail"] = {"fulfilled_quantity": 1}
        self.frappe.db.exists.return_value = True
        with context:
            self.module.sync_order(order)
        delivery_module.make_delivery_note.assert_not_called()

    def test_fulfillment_creates_one_delivery_note_for_only_the_positive_delta(self):
        item = self.item(); order = self.order(items=[{**self.order()["items"][0], "fulfilled_quantity": 1}])
        so = self.sales_order(order, item); so.items[0].delivered_qty = 0
        self.configure_db(item, existing="SO-1")
        self.frappe.get_doc.side_effect = lambda value, *_args: item if value == "Item" else so
        dn_row = Document(so_detail="so-line", qty=0)
        delivery = Document(items=[dn_row]); delivery.insert = Mock(); delivery.submit = Mock()
        self.frappe.db.exists.return_value = False
        context, delivery_module = self.install_delivery(delivery)
        with context:
            self.module.sync_order(order)
        delivery_module.make_delivery_note.assert_called_with("SO-1")
        self.assertEqual(dn_row.qty, 1)
        self.assertTrue(delivery.custom_medusa_fulfillment_id.startswith("order:"))
        delivery.insert.assert_called_once(); delivery.submit.assert_called_once()

    def test_sync_orders_pages_results_and_isolates_individual_failures(self):
        orders = [self.order(id=f"order-{index}") for index in range(100)]
        api = Mock(); api.call.side_effect = [{"orders": orders}, {"orders": [self.order(id="last")]}]
        with patch.object(self.module, "sync_order", side_effect=[RuntimeError("bad")] + [None] * 100):
            failures = self.module.sync_orders(api)
        self.assertEqual(failures, 1)
        self.assertEqual(api.call.call_count, 2)
        self.frappe.db.rollback.assert_called_once()


if __name__ == "__main__":
    unittest.main()

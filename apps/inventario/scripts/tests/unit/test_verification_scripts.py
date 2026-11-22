import io
from pathlib import Path
import runpy
import sys
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


SCRIPTS = Path(__file__).resolve().parents[2]


class Document(dict):
    def __getattribute__(self, name):
        if name not in {"__class__", "__dict__"} and dict.__contains__(self, name):
            return dict.__getitem__(self, name)
        return dict.__getattribute__(self, name)

    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value

    def insert(self):
        return self

    def submit(self):
        return self


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class VerificationScriptTests(unittest.TestCase):
    def frappe(self):
        frappe = module("frappe"); frappe.db = Mock(); frappe.get_doc = Mock(); frappe.get_all = Mock()
        frappe.init = Mock(); frappe.connect = Mock(); frappe.set_user = Mock(); frappe.destroy = Mock()
        frappe.utils = module("frappe.utils", nowdate=Mock(return_value="2026-11-19"))
        return frappe

    def execute(self, name, modules):
        with patch.dict(sys.modules, modules), patch("os.chdir"), patch("sys.stdout", new_callable=io.StringIO) as output:
            runpy.run_path(str(SCRIPTS / name), run_name="__main__")
        return output.getvalue()

    def test_verify_imports_checks_currency_landed_cost_stock_and_report(self):
        frappe = self.frappe()
        po = Document(docstatus=1, currency="EUR", conversion_rate=4500, grand_total=200, base_grand_total=900000)
        receipt = Document(docstatus=1)
        lcv = Document(docstatus=1, total_taxes_and_charges=135000, distribute_charges_based_on="Qty",
                       items=[Document(applicable_charges=90000, qty=10), Document(applicable_charges=45000, qty=5)])
        frappe.get_doc.side_effect = [po, receipt, lcv]
        def get_value(doctype, filters, *_args, **_kwargs):
            if doctype == "Bin":
                return Document(actual_qty=15, stock_value=955000, valuation_rate=1) if filters["item_code"].endswith("001") \
                    else Document(actual_qty=5, stock_value=405000, valuation_rate=1)
            return f"{doctype}-1"
        frappe.db.get_value.side_effect = get_value; frappe.db.count.return_value = 2
        frappe.get_all.return_value = [Document(currency="COP"), Document(currency="EUR")]
        report = module("frappe.desk.query_report", run=Mock(return_value={"result": [1, 2, 3, 4]}))
        modules = {"frappe": frappe, "frappe.desk": module("frappe.desk"),
                   "frappe.desk.query_report": report}
        output = self.execute("verify_imports.py", modules)
        self.assertIn('"ok": true', output); frappe.destroy.assert_called_once()

    def test_verify_demo_checks_every_stock_tuple_and_linked_purchase(self):
        frappe = self.frappe(); frappe.is_setup_complete = Mock(return_value=True)
        expected = {
            "DEMO-PED-001": (0, 0, 1), "DEMO-PED-002": (0, 0, 0), "DEMO-PED-003": (0, 0, 0),
            "DEMO-INV-001": (8, 2, 0), "DEMO-INV-002": (5, 0, 0), "DEMO-INV-003": (3, 0, 0),
            "DEMO-MIX-001": (2, 2, 3), "DEMO-MIX-002": (4, 0, 0), "DEMO-MIX-003": (1, 0, 0)}
        frappe.db.get_default.return_value = "workspace"
        frappe.db.count.side_effect = [9, 3, 2, 2]
        def get_value(doctype, filters, *_args, **_kwargs):
            if doctype == "Bin": return expected[filters["item_code"]]
            return "SO-1"
        frappe.db.get_value.side_effect = get_value
        frappe.get_all.side_effect = [[Document(qty=1, sales_order_item="line", parent="PO")],
                                      [Document(qty=3, sales_order_item="line", parent="PO")]]
        report = module("frappe.desk.query_report", run=Mock(return_value={"result": list(range(9))}))
        modules = {"frappe": frappe, "frappe.desk": module("frappe.desk"),
                   "frappe.desk.query_report": report}
        output = self.execute("verify_demo.py", modules)
        self.assertIn('"books": 9', output); frappe.destroy.assert_called_once()

    def test_verify_daily_fx_reconciles_receipt_exchange_and_idempotent_price(self):
        frappe = self.frappe()
        receipt = Document(trm=4000, usd_per_eur=1.1, eur_cop=4400)
        item = Document(name="ITEM", custom_pvp_eur=10, custom_import_eur=2, custom_import_cop=1000)
        frappe.get_doc.side_effect = [receipt, item]
        frappe.get_all.return_value = [Document(name="PRICE", price_list_rate=53800)]
        frappe.db.count.side_effect = [1, 1]
        daily = module("daily_fx", daily_fx=Mock(return_value={"already_applied": True}))
        exchange = module("erpnext.setup.utils", get_exchange_rate=Mock(return_value=4400))
        modules = {"frappe": frappe, "frappe.utils": frappe.utils, "daily_fx": daily,
            "erpnext": module("erpnext"), "erpnext.setup": module("erpnext.setup"), "erpnext.setup.utils": exchange}
        output = self.execute("verify_daily_fx.py", modules)
        self.assertIn('"repeated_daily_run": "no duplicate"', output)

    def test_verify_schema_and_live_fx_execute_contracts(self):
        frappe = self.frappe()
        fields = {"custom_commerce_isbn": Document(unique=1)}
        meta = Document(has_field=Mock(return_value=True), get_field=Mock(side_effect=lambda name: fields.get(name, Document())))
        frappe.get_meta = Mock(return_value=meta)
        output = self.execute("verify_commerce_schema.py", {"frappe": frappe})
        self.assertIn('"schema": "commerce API fields installed"', output)
        sources = module("fx_sources", fetch_rates=Mock(return_value={"trm": 4000, "eur_cop": 4400}))
        output = self.execute("verify_fx_live.py", {"fx_sources": sources})
        self.assertIn('"source": "live official APIs"', output)

    def test_verify_commerce_orders_exercises_reservation_fulfillment_cancel_and_retries(self):
        frappe = self.frappe(); state = {"stock": (5, 0), "sales_order": None}
        stock_entry = Document(); stock_entry.submit = Mock()
        so = Document(name="SO-1", items=[Document(rate=50000)])
        def get_doc(value, filters=None):
            if isinstance(value, dict): return stock_entry
            if value == "Sales Order": return so
            raise AssertionError((value, filters))
        frappe.get_doc.side_effect = get_doc
        frappe.db.count.side_effect = lambda doctype, _filters: 1 if doctype == "Sales Order" else 2
        frappe.db.get_value.side_effect = lambda doctype, *_args, **_kwargs: state["stock"] if doctype == "Bin" else None
        def sync(order):
            if order["id"].startswith("native"):
                fulfilled = order["items"][0]["detail"]["fulfilled_quantity"]
                state["stock"] = (5 - fulfilled, 2 - fulfilled)
            elif order["status"] == "canceled": state["stock"] = (3, 0)
            else: state["stock"] = (3, 1)
        orders = module("commerce_orders", sync_order=Mock(side_effect=sync))
        modules = {"frappe": frappe, "commerce_orders": orders}
        with patch("time.time_ns", return_value=123456789), patch.dict(sys.modules, modules), patch("os.chdir"), \
             patch("sys.stdout", new_callable=io.StringIO) as output:
            runpy.run_path(str(SCRIPTS / "verify_commerce_orders.py"), run_name="__main__")
        self.assertIn('"retry": "no duplicate"', output.getvalue())
        self.assertEqual(orders.sync_order.call_count, 9); frappe.destroy.assert_called_once()


if __name__ == "__main__":
    unittest.main()

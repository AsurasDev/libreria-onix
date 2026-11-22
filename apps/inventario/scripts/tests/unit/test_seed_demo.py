import importlib
import io
import json
import sys
from contextlib import redirect_stdout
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

    def update(self, values):
        dict.update(self, values)

    def save(self):
        return self

    def insert(self):
        return self

    def submit(self):
        return self


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class SeedDemoTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items()
                         if name.startswith("frappe") or name.startswith("erpnext") or name == "seed_demo"}
        self.frappe = module("frappe")
        self.frappe.db = Mock()
        self.frappe.get_doc = Mock()
        self.frappe.get_single = Mock()
        self.frappe.new_doc = Mock()
        self.frappe._dict = lambda **values: Document(values)
        self.frappe.clear_cache = Mock()
        self.frappe.init = Mock(); self.frappe.connect = Mock()
        self.frappe.set_user = Mock(); self.frappe.destroy = Mock()
        utils = module("frappe.utils", nowdate=Mock(return_value="2026-11-19"),
                       add_days=Mock(side_effect=lambda date, days: f"{date}+{days}"))
        self.context = patch.dict(sys.modules, {"frappe": self.frappe, "frappe.utils": utils})
        self.context.start()
        sys.modules.pop("seed_demo", None)
        self.seed = importlib.import_module("seed_demo")

    def tearDown(self):
        self.context.stop()
        for name in list(sys.modules):
            if (name.startswith("frappe") or name.startswith("erpnext") or name == "seed_demo") and name not in self.previous:
                del sys.modules[name]

    def install_modules(self, entries):
        return patch.dict(sys.modules, entries)

    def test_ensure_returns_existing_or_inserts_new_document(self):
        existing = Document(name="existing")
        self.frappe.db.exists.return_value = True
        self.frappe.get_doc.return_value = existing
        self.assertIs(self.seed.ensure("Item", "ITEM", {}), existing)
        self.frappe.db.exists.return_value = False
        created = Document(); created.insert = Mock(return_value="inserted")
        self.frappe.get_doc.return_value = created
        self.assertEqual(self.seed.ensure("Item", "ITEM", {"item_name": "Book"}), "inserted")

    def test_setup_configures_company_settings_master_data_and_custom_fields(self):
        setup_complete = Mock(); enable = Mock(); disable = Mock(); custom_fields = Mock()
        modules = {
            "erpnext": module("erpnext"), "erpnext.setup": module("erpnext.setup"),
            "erpnext.setup.setup_wizard": module("erpnext.setup.setup_wizard"),
            "erpnext.setup.setup_wizard.setup_wizard": module("setup_wizard", setup_complete=setup_complete),
            "frappe.desk": module("frappe.desk"), "frappe.desk.page": module("frappe.desk.page"),
            "frappe.desk.page.setup_wizard": module("frappe.desk.page.setup_wizard"),
            "frappe.desk.page.setup_wizard.setup_wizard": module("wizard", enable_setup_wizard_complete=enable,
                                                                   disable_future_access=disable),
            "frappe.custom": module("frappe.custom"), "frappe.custom.doctype": module("frappe.custom.doctype"),
            "frappe.custom.doctype.custom_field": module("frappe.custom.doctype.custom_field"),
            "frappe.custom.doctype.custom_field.custom_field": module("custom_field", create_custom_fields=custom_fields),
        }
        settings = [Document(), Document()]
        for document in settings:
            document.save = Mock()
        self.frappe.get_single.side_effect = settings
        self.frappe.db.exists.return_value = False
        with self.install_modules(modules), patch.object(self.seed, "ensure") as ensure:
            self.seed.setup()
        setup_complete.assert_called_once()
        self.assertEqual(enable.call_count, 2)
        disable.assert_called_once()
        self.assertEqual(ensure.call_count, 11)
        custom_fields.assert_called_once()
        self.frappe.db.commit.assert_called_once()

    def test_catalog_creates_prices_and_one_initial_stock_receipt(self):
        self.frappe.db.exists.return_value = False
        documents = []

        def get_doc(values, *_args):
            document = Document(values if isinstance(values, dict) else {"name": values})
            document.insert = Mock(return_value=document); document.submit = Mock(return_value=document)
            documents.append(document)
            return document

        self.frappe.get_doc.side_effect = get_doc
        with patch.object(self.seed, "ensure", side_effect=lambda _doctype, _name, values: Document(values)) as ensure:
            self.seed.catalog()
        self.assertEqual(ensure.call_count, len(self.seed.BOOKS))
        prices = [doc for doc in documents if doc.get("doctype") == "Item Price"]
        self.assertEqual(len(prices), len(self.seed.BOOKS) * 2)
        stock = next(doc for doc in documents if doc.get("doctype") == "Stock Entry")
        self.assertEqual(len(stock.items), 6)
        stock.submit.assert_called_once()

    def test_scenarios_reuse_one_order_and_create_reservations_and_purchase_orders(self):
        purchase_order = Document(name="PO-1", items=[Document(), Document()])
        purchase_order.save = Mock(); purchase_order.submit = Mock()
        make_purchase_order = Mock(return_value=[purchase_order])
        modules = {
            "erpnext": module("erpnext"), "erpnext.selling": module("erpnext.selling"),
            "erpnext.selling.doctype": module("erpnext.selling.doctype"),
            "erpnext.selling.doctype.sales_order": module("erpnext.selling.doctype.sales_order"),
            "erpnext.selling.doctype.sales_order.sales_order": module("sales_order", make_purchase_order=make_purchase_order),
        }
        existing = Document(name="SO-existing", items=[])
        created = []

        def get_value(doctype, filters, field):
            if doctype == "Sales Order" and filters["custom_caso_demo"].startswith("01"):
                return existing.name
            return None

        def get_doc(value, *_args):
            if value == "Sales Order":
                return existing
            if isinstance(value, dict):
                doc = Document(value); doc.name = f"SO-{len(created) + 1}"
                doc.items = [Document(row) for row in value["items"]]
                for row in doc.items:
                    row.db_set = Mock()
                doc.insert = Mock(); doc.submit = Mock(); doc.db_set = Mock()
                doc.create_stock_reservation_entries = Mock(); created.append(doc)
                return doc
            return existing

        self.frappe.db.get_value.side_effect = get_value
        self.frappe.db.exists.return_value = False
        self.frappe.get_doc.side_effect = get_doc
        with self.install_modules(modules):
            result = self.seed.scenarios()
        self.assertEqual(len(result), 3)
        self.assertEqual(len(created), 2)
        self.assertEqual(make_purchase_order.call_count, 2)
        created[0].create_stock_reservation_entries.assert_called_once_with(notify=False)
        self.assertEqual(self.frappe.db.commit.call_count, 3)

    def test_ui_creates_report_guide_shortcuts_and_workspace(self):
        self.frappe.db.exists.return_value = False
        created = []

        def new_doc(doctype):
            doc = Document(doctype=doctype); doc.save = Mock(); created.append(doc); return doc

        self.frappe.new_doc.side_effect = new_doc
        cases = [{"sales_order": "SO-1", "caso": "Case", "cantidad_pedida": 2,
                  "libro": "Book", "purchase_order": "PO-1", "cantidad_comprada": 1}]
        self.seed.ui(cases)
        self.assertEqual([doc.doctype for doc in created], ["Report", "Custom HTML Block", "Workspace"])
        self.assertIn("/app/purchase-order/PO-1", created[1].html)
        content = json.loads(created[2].content)
        self.assertEqual(len(content), 6)
        self.frappe.clear_cache.assert_called_once()

    def test_main_always_disconnects_and_prints_created_cases(self):
        cases = [{"sales_order": "SO-1"}]
        with patch.object(self.seed.os, "chdir"), patch.object(self.seed, "setup"), \
             patch.object(self.seed, "catalog"), patch.object(self.seed, "scenarios", return_value=cases), \
             patch.object(self.seed, "ui") as ui, redirect_stdout(io.StringIO()) as output:
            self.seed.main()
        ui.assert_called_once_with(cases)
        self.frappe.init.assert_called_once_with(site="frontend")
        self.frappe.destroy.assert_called_once()
        self.assertEqual(json.loads(output.getvalue())["cases"], cases)


if __name__ == "__main__":
    unittest.main()

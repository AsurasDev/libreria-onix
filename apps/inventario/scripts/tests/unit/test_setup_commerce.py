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

    def insert(self):
        return self

    def save(self):
        return self


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class SetupCommerceTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items()
                         if name.startswith("frappe") or name in {"commerce_policy", "setup_commerce"}}
        self.frappe = module("frappe")
        self.frappe.db = Mock(); self.frappe.get_doc = Mock(); self.frappe.new_doc = Mock()
        self.frappe.get_all = Mock(return_value=["P1"]); self.frappe.clear_cache = Mock()
        self.frappe.init = Mock(); self.frappe.connect = Mock(); self.frappe.set_user = Mock(); self.frappe.destroy = Mock()
        self.frappe.utils = module("frappe.utils", nowdate=Mock(return_value="2026-11-19"),
                                   add_days=Mock(return_value="2026-12-19"))
        self.create_fields = Mock()
        custom = module("frappe.custom.doctype.custom_field.custom_field", create_custom_fields=self.create_fields)
        policy = module("commerce_policy", suggested_price=Mock(side_effect=lambda cost, fx, imp: (cost * fx + imp, cost * fx + imp)))
        modules = {"frappe": self.frappe, "frappe.utils": self.frappe.utils,
                   "frappe.custom": module("frappe.custom"), "frappe.custom.doctype": module("frappe.custom.doctype"),
                   "frappe.custom.doctype.custom_field": module("frappe.custom.doctype.custom_field"),
                   "frappe.custom.doctype.custom_field.custom_field": custom, "commerce_policy": policy}
        self.context = patch.dict(sys.modules, modules); self.context.start()

    def tearDown(self):
        self.context.stop(); sys.modules.pop("setup_commerce", None)

    def test_setup_creates_schema_demo_items_prices_and_recalculates_drafts(self):
        pricing_type = Document(autoname="legacy", fields=[Document(fieldname="unit_cost"),
            Document(fieldname="margin_percent"), Document(fieldname="rounding")]); pricing_type.save = Mock()
        proposal = Document(notes="DEMO: proposal", unit_cost=10, exchange_rate=2, import_unit_cost=3)
        proposal.save = Mock()
        items = []; created = []

        def get_doc(value, name=None):
            if value == "DocType": return pricing_type
            if value == "Item":
                item = Document(name=name); item.save = Mock(); items.append(item); return item
            if value == "Book Commerce Price": return proposal
            if isinstance(value, dict):
                doc = Document(value); doc.insert = Mock(); created.append(doc); return doc
            raise AssertionError((value, name))

        client = Document(); client.save = Mock()
        self.frappe.db.exists.return_value = False
        self.frappe.get_doc.side_effect = get_doc; self.frappe.new_doc.return_value = client
        sys.modules.pop("setup_commerce", None)
        with patch("os.chdir"), patch.dict("os.environ", {"COMMERCE_SEED_LOCAL": "1"}), redirect_stdout(io.StringIO()) as output:
            importlib.import_module("setup_commerce")
        self.assertTrue(json.loads(output.getvalue())["ok"])
        self.assertEqual(len(items), 3)
        self.assertEqual(len([doc for doc in created if doc.get("doctype") == "Book Commerce Price"]), 3)
        self.assertEqual(pricing_type.autoname, "format:PRECIO-{#####}")
        self.assertEqual(proposal.suggested_price, 23)
        self.create_fields.assert_called_once()
        self.frappe.destroy.assert_called_once()

    def test_setup_can_skip_local_examples_and_reuse_schema(self):
        pricing_type = Document(autoname="format:PRECIO-{#####}", fields=[]); pricing_type.save = Mock()
        client = Document(); client.save = Mock()
        self.frappe.db.exists.return_value = True
        self.frappe.get_doc.side_effect = lambda value, name=None: pricing_type if value == "DocType" else client
        self.frappe.get_all.return_value = []
        sys.modules.pop("setup_commerce", None)
        with patch("os.chdir"), patch.dict("os.environ", {"COMMERCE_SEED_LOCAL": "0"}), redirect_stdout(io.StringIO()):
            importlib.import_module("setup_commerce")
        self.frappe.new_doc.assert_not_called()
        self.frappe.destroy.assert_called_once()


if __name__ == "__main__":
    unittest.main()

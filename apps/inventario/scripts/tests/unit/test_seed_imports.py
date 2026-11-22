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

    def submit(self):
        return self

    def save(self):
        return self

    def append(self, field, value):
        self.setdefault(field, []).append(Document(value))


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class SeedImportsTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items()
                         if name.startswith("frappe") or name.startswith("erpnext") or name in {"seed_demo", "seed_imports"}}
        self.frappe = module("frappe")
        self.frappe.db = Mock(); self.frappe.get_doc = Mock(); self.frappe.new_doc = Mock()
        self.frappe.init = Mock(); self.frappe.connect = Mock(); self.frappe.set_user = Mock()
        self.frappe.destroy = Mock(); self.frappe.clear_cache = Mock()
        utils = module("frappe.utils", nowdate=Mock(return_value="2026-11-19"), add_days=Mock())
        self.ensure = Mock(side_effect=lambda doctype, name, values: Document(name=name, doctype=doctype, **values))
        demo = module("seed_demo", COMPANY="Libreria Aurora Demo", WAREHOUSE="Estanteria Demo - LAD", ensure=self.ensure)
        self.base_modules = {"frappe": self.frappe, "frappe.utils": utils, "seed_demo": demo}
        self.context = patch.dict(sys.modules, self.base_modules)
        self.context.start(); sys.modules.pop("seed_imports", None)
        self.seed = importlib.import_module("seed_imports")

    def tearDown(self):
        self.context.stop()
        for name in list(sys.modules):
            if (name.startswith("frappe") or name.startswith("erpnext") or name in {"seed_demo", "seed_imports"}) and name not in self.previous:
                del sys.modules[name]

    def dependencies(self, receipt_factory):
        create_fields = Mock()
        return {
            "frappe.custom": module("frappe.custom"), "frappe.custom.doctype": module("frappe.custom.doctype"),
            "frappe.custom.doctype.custom_field": module("frappe.custom.doctype.custom_field"),
            "frappe.custom.doctype.custom_field.custom_field": module("custom_field", create_custom_fields=create_fields),
            "erpnext": module("erpnext"), "erpnext.buying": module("erpnext.buying"),
            "erpnext.buying.doctype": module("erpnext.buying.doctype"),
            "erpnext.buying.doctype.purchase_order": module("erpnext.buying.doctype.purchase_order"),
            "erpnext.buying.doctype.purchase_order.purchase_order": module("purchase_order", make_purchase_receipt=receipt_factory),
        }, create_fields

    def test_main_creates_import_and_local_purchases_receipts_landed_cost_and_ui(self):
        counters = {"Purchase Order": 0, "Purchase Receipt": 0}
        documents = []
        report = Document(query="SELECT p.price_list_rate AS 'Precio COP:Currency:110',")
        guide = Document(html="Nueve titulos. Las compras estan confirmadas solo"); guide.save = Mock()
        workspace = Document(shortcuts=[], content=json.dumps([])); workspace.save = Mock()

        def make_receipt(order_name):
            counters["Purchase Receipt"] += 1
            receipt = Document(name=f"PR-{counters['Purchase Receipt']}", currency="EUR" if order_name == "PO-1" else "COP")
            receipt.insert = Mock(); receipt.submit = Mock(); documents.append(receipt); return receipt

        dependencies, create_fields = self.dependencies(make_receipt)

        def exists(doctype, _filters):
            return False

        def get_value(doctype, filters, _field=None, **_kwargs):
            if doctype == "Account":
                return "Expenses - LAD"
            return None

        def get_doc(value, name=None):
            if value == "Report" and name == "Catalogo Libreria Demo":
                return report
            if value == "Custom HTML Block":
                return guide
            if value == "Workspace":
                return workspace
            if isinstance(value, dict):
                doc = Document(value)
                doctype = value.get("doctype")
                if doctype == "Purchase Order":
                    counters[doctype] += 1; doc.name = f"PO-{counters[doctype]}"
                    doc.items = [Document(row) for row in value["items"]]
                elif doctype == "Landed Cost Voucher":
                    doc.name = "LCV-1"; doc.get_items_from_purchase_receipts = Mock()
                else:
                    doc.name = value.get("name", f"{doctype}-1")
                doc.insert = Mock(); doc.submit = Mock(); doc.save = Mock(); documents.append(doc)
                return doc
            raise AssertionError((value, name))

        self.frappe.db.exists.side_effect = exists
        self.frappe.db.get_value.side_effect = get_value
        self.frappe.get_doc.side_effect = get_doc
        new_report = Document(); new_report.save = Mock(); self.frappe.new_doc.return_value = new_report
        with patch.dict(sys.modules, dependencies), patch.object(self.seed.os, "chdir"), redirect_stdout(io.StringIO()) as output:
            self.seed.main()
        result = json.loads(output.getvalue())
        self.assertEqual(result["eur_purchase"], "PO-1")
        self.assertEqual(result["local_purchase"], "PO-2")
        self.assertEqual(create_fields.call_count, 1)
        self.assertEqual(self.ensure.call_count, 6)
        lcv = next(doc for doc in documents if doc.get("doctype") == "Landed Cost Voucher")
        lcv.get_items_from_purchase_receipts.assert_called_once()
        self.assertIn("Costo unitario COP", report.query)
        self.assertIn('id="import-demo"', guide.html)
        self.assertEqual(workspace.shortcuts[0].link_to, "Proveedores Libros DEMO")
        self.frappe.destroy.assert_called_once()

    def test_main_reuses_existing_exchange_documents_and_ui_extensions(self):
        exchange = Document(name="FX", exchange_rate=4500)
        po = Document(name="PO-existing", currency="EUR", items=[])
        receipt = Document(name="PR-existing")
        lcv = Document(name="LCV-existing")
        report = Document(query="Costo unitario COP")
        guide = Document(html='Once titulos <section id="import-demo">'); guide.save = Mock()
        workspace = Document(shortcuts=[Document(link_to="Proveedores Libros DEMO")], content="[]")
        dependencies, create_fields = self.dependencies(Mock(side_effect=AssertionError("receipt must be reused")))

        def exists(doctype, _filters):
            return doctype in {"Item Price", "Account", "Report"}

        def get_value(doctype, filters, _field=None, **_kwargs):
            values = {"Currency Exchange": exchange, "Purchase Order": po.name,
                      "Purchase Receipt": receipt.name, "Landed Cost Voucher": lcv.name}
            return values.get(doctype)

        def get_doc(value, name=None):
            if value == "Purchase Order": return po
            if value == "Purchase Receipt": return receipt
            if value == "Landed Cost Voucher": return lcv
            if value == "Report": return report
            if value == "Custom HTML Block": return guide
            if value == "Workspace": return workspace
            raise AssertionError((value, name))

        self.frappe.db.exists.side_effect = exists
        self.frappe.db.get_value.side_effect = get_value
        self.frappe.get_doc.side_effect = get_doc
        with patch.dict(sys.modules, dependencies), patch.object(self.seed.os, "chdir"), redirect_stdout(io.StringIO()):
            self.seed.main()
        create_fields.assert_called_once()
        self.frappe.new_doc.assert_not_called()
        guide.save.assert_not_called()
        self.frappe.destroy.assert_called_once()


if __name__ == "__main__":
    unittest.main()

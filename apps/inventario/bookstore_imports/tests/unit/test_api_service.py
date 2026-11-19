import importlib
import json
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch


ISBN = "9788433980830"


class Document(dict):
    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value

    def update(self, values=None, **kwargs):
        super().update(values or {}, **kwargs)

    def append(self, field, value):
        self.setdefault(field, []).append(Document(value))


class Lock:
    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


class ApiServiceTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items() if name.startswith("bookstore_imports")}
        self.frappe = ModuleType("frappe")
        self.frappe.whitelist = lambda **_options: lambda function: function
        self.frappe.PermissionError = PermissionError
        self.frappe.session = SimpleNamespace(user="manager")
        self.frappe.get_roles = Mock(return_value=["Purchase Manager"])
        self.frappe.throw = Mock(side_effect=lambda message, *_args: (_ for _ in ()).throw(ValueError(message)))
        self.frappe.get_all = Mock(return_value=[])
        self.frappe.get_doc = Mock()
        self.frappe.new_doc = Mock()
        self.frappe.enqueue = Mock()
        self.frappe.set_user = Mock()
        self.frappe.log_error = Mock()
        self.frappe.utils = SimpleNamespace(now=lambda: "2026-11-19")
        self.frappe.db = Mock(); self.frappe.db.exists.return_value = False; self.frappe.db.get_value.return_value = None
        self.frappe.cache = SimpleNamespace(lock=Mock(return_value=Lock()))
        self.context = patch.dict(sys.modules, {"frappe": self.frappe})
        self.context.start()
        self.module = importlib.import_module("bookstore_imports.api")

    def tearDown(self):
        self.context.stop()
        for name in list(sys.modules):
            if name.startswith("bookstore_imports") and name not in self.previous:
                del sys.modules[name]

    def doc(self, **values):
        defaults = dict(name="IMPORT-1", status="Borrador", source_file="/files/books.csv", bookstore_id="literaria",
                        file_hash="source", cost_review_hash="cost", catalog_review_hash="catalog")
        defaults.update(values)
        doc = Document(defaults); doc.check_permission = Mock(); doc.save = Mock(); doc.db_set = Mock()
        return doc

    def result(self, **values):
        row = dict(isbn=ISBN, title="Book", reference="REF", net_eur=10, retail_ex_vat_eur=15,
                   source={"EDITORIAL": "Anagrama"}, line=2, warnings=[], write_item_costs=True, write_offer_costs=True)
        result = dict(rows=[row], sha256="source", valid_count=1, error_count=0,
                      cost_review_hash="cost", catalog_review_hash="catalog")
        result.update(values)
        return result

    def test_authorization_document_source_lookup_and_preview_boundaries(self):
        doc = self.doc()
        file = Document(get_content=lambda: "ISBN;TITULO\n", check_permission=Mock())
        self.frappe.get_doc.side_effect = lambda doctype, *_args: doc if doctype == "Celesa Import" else file
        self.frappe.get_all.return_value = ["FILE"]
        with patch.object(self.module, "parse", return_value=self.result()) as parse:
            self.assertEqual(self.module.read_source(doc)["sha256"], "source")
            parse.assert_called_once_with(b"ISBN;TITULO\n")
        self.assertIs(self.module.get_import(doc.name), doc)
        doc.source_file = "/files/books.txt"
        with self.assertRaisesRegex(ValueError, "CSV"):
            self.module.read_source(doc)
        self.frappe.session.user = "Guest"
        with self.assertRaisesRegex(ValueError, "rol"):
            self.module.authorize()

        self.frappe.session.user = "manager"
        self.frappe.get_all.side_effect = [["ITEM"], [], []]
        self.frappe.db.get_value.side_effect = ["literaria", 1]
        preview = self.result()
        self.module.preview_rows(preview)
        self.assertEqual(preview["rows"][0]["item_code"], "ITEM")
        self.assertIn("desactivado", preview["rows"][0]["warnings"][0])

    def test_find_item_separates_store_identity_and_rejects_ambiguity(self):
        self.frappe.get_all.side_effect = [["PHIL"]]
        self.assertEqual(self.module.find_item(ISBN, "filosofica"), "PHIL")
        self.frappe.get_all.side_effect = [["A", "B"], []]
        self.frappe.db.exists.return_value = False
        self.frappe.db.get_value.side_effect = lambda *_args: "literaria"
        with self.assertRaisesRegex(ValueError, "Más de un"):
            self.module.find_item(ISBN)

    def test_analyze_records_all_review_hashes_and_apply_import_enqueues_only_unchanged_input(self):
        doc = self.doc(status="Borrador")
        planned = self.result()
        with patch.object(self.module, "get_import", return_value=doc), patch.object(self.module, "read_source", return_value=self.result()), \
             patch.object(self.module, "preview_rows", side_effect=lambda value, _store: value), \
             patch.object(self.module.costs, "plan", return_value=planned), patch.object(self.module.catalog, "plan", return_value=planned), \
             patch.object(self.module, "import_bookstore", return_value="literaria"):
            self.assertEqual(self.module.analyze(doc.name), {"valid_rows": 1, "error_rows": 0})
        self.assertEqual(doc.status, "Revisado"); doc.save.assert_called_once()

        doc.status = "Revisado"
        with patch.object(self.module, "get_import", return_value=doc), patch.object(self.module, "read_source", return_value=self.result()), \
             patch.object(self.module, "validate_cost_review"), patch.object(self.module, "validate_catalog_review"):
            self.assertEqual(self.module.apply_import(doc.name), {"status": "En cola"})
        doc.db_set.assert_called_with("status", "En cola")
        self.frappe.enqueue.assert_called_with("bookstore_imports.api.run_import", queue="long", timeout=1800,
                                               enqueue_after_commit=True, name=doc.name, user="manager")
        doc.status = "Importado"
        with patch.object(self.module, "get_import", return_value=doc):
            self.assertEqual(self.module.apply_import(doc.name), {"status": "Importado"})

    def test_apply_rows_creates_native_catalog_documents_offer_and_purchase_price(self):
        doc = self.doc(complete_catalog=True)
        item = Document(name="ITEM", supplier_items=[]); item.save = Mock()
        offer = Document(); offer.save = Mock()
        price = Document(); price.save = Mock()
        created = []
        def get_doc(value, *args):
            if isinstance(value, dict):
                if value.get("doctype") == "Item":
                    item.update(value)
                    return item
                record = Document(value); record.insert = Mock(); created.append(record); return record
            if value == "Item": return item
            return Document(currency="EUR", buying=1, selling=0)
        self.frappe.get_doc.side_effect = get_doc
        self.frappe.new_doc.side_effect = lambda doctype: offer if doctype == "Book Supplier Offer" else price
        self.frappe.db.exists.side_effect = lambda doctype, *_args: False
        self.frappe.get_all.return_value = []
        with patch.object(self.module, "preview_rows", side_effect=lambda value, _store: value), \
             patch.object(self.module, "find_item", side_effect=[None]), patch.object(self.module, "catalog_sku", return_value="SKU"), \
             patch.object(self.module, "offer_key", return_value="OFFER"), patch.object(self.module, "import_bookstore", return_value="literaria"), \
             patch.object(self.module.costs, "plan", side_effect=lambda _doc, value: value), \
             patch.object(self.module.catalog, "plan", side_effect=lambda _doc, value: value), \
             patch.object(self.module.costs, "apply_row"), patch.object(self.module.catalog, "configure_item"), \
             patch.object(self.module.catalog, "publisher_key", return_value="ANAGRAMA"), \
             patch.object(self.module.catalog, "withdraw", return_value=0):
            counts = self.module.apply_rows(doc, self.result())
        self.assertEqual(counts["created_items"], 1)
        self.assertEqual(counts["updated_offers"], 1)
        self.assertEqual(counts["offer_costs_updated"], 1)
        self.assertEqual(counts["item_costs_updated"], 1)
        self.assertEqual(offer.offer_key, "OFFER")
        self.assertEqual(price.price_list_rate, 10)
        offer.save.assert_called_once(); price.save.assert_called_once()
        self.assertEqual(len(created), 3)

    def test_run_import_commits_success_and_rolls_back_with_sanitized_failure_state(self):
        doc = self.doc(status="En cola")
        with patch.object(self.module, "get_import", return_value=doc), patch.object(self.module, "read_source", return_value=self.result()), \
             patch.object(self.module, "validate_cost_review"), patch.object(self.module, "validate_catalog_review"), \
             patch.object(self.module, "apply_rows", return_value={"rows": 1}):
            self.module.run_import(doc.name, "manager")
        self.frappe.set_user.assert_called_with("manager")
        self.frappe.db.commit.assert_called(); self.assertEqual(doc.status, "Importado")

        self.frappe.db.reset_mock(); doc.status = "En cola"
        with patch.object(self.module, "get_import", return_value=doc), patch.object(self.module, "read_source", side_effect=RuntimeError("secret detail")):
            with self.assertRaises(RuntimeError):
                self.module.run_import(doc.name, "manager")
        self.frappe.db.rollback.assert_called_once()
        failure = self.frappe.db.set_value.call_args.args[2]
        self.assertNotIn("secret detail", failure["result_json"])

    def test_review_hash_validators_fail_closed_when_state_changes(self):
        doc = self.doc()
        with patch.object(self.module, "preview_rows", side_effect=lambda value, _store: value), \
             patch.object(self.module, "import_bookstore", return_value="literaria"), \
             patch.object(self.module.costs, "plan", return_value={"cost_review_hash": "other"}):
            with self.assertRaisesRegex(ValueError, "costos"):
                self.module.validate_cost_review(doc, self.result())
        with patch.object(self.module.catalog, "plan", return_value={"catalog_review_hash": "other"}):
            with self.assertRaisesRegex(ValueError, "catálogo"):
                self.module.validate_catalog_review(doc, self.result())


if __name__ == "__main__":
    unittest.main()

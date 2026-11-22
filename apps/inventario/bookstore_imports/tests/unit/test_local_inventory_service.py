import importlib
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


class Context:
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class LocalInventoryServiceTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items()
                         if name.startswith("bookstore_imports") or name.startswith("erpnext") or name.startswith("frappe")}
        self.frappe = ModuleType("frappe")
        self.frappe.whitelist = lambda **_options: lambda function: function
        self.frappe.PermissionError = PermissionError
        self.frappe.session = SimpleNamespace(user="manager")
        self.frappe.get_roles = Mock(return_value=["Stock Manager"])
        self.frappe.throw = Mock(side_effect=lambda message, *_args: (_ for _ in ()).throw(ValueError(message)))
        self.frappe.get_all = Mock(return_value=[])
        self.frappe.get_doc = Mock()
        self.frappe._dict = lambda **values: Document(values)
        self.frappe.local = SimpleNamespace(response=SimpleNamespace())
        self.frappe.utils = SimpleNamespace(now_datetime=lambda: "2026-11-19")
        self.frappe.db = Mock()
        self.frappe.db.exists.return_value = False
        self.frappe.db.sql = Mock()
        self.context = patch.dict(sys.modules, {"frappe": self.frappe})
        self.context.start()
        self.module = importlib.import_module("bookstore_imports.local_inventory")

    def tearDown(self):
        self.context.stop()
        for name in list(sys.modules):
            if (name.startswith("bookstore_imports") or name.startswith("erpnext") or name.startswith("frappe")) and name not in self.previous:
                del sys.modules[name]

    def document(self, **values):
        defaults = dict(name="LOAD-1", status="Borrador", source_file="/files/local.csv",
                        warehouse="Local - CO", company="Books", review_hash="review")
        defaults.update(values)
        doc = Document(defaults)
        doc.check_permission = Mock(); doc.save = Mock(); doc.get_doc_before_save = Mock(return_value=None)
        doc.as_dict = lambda: dict(doc)
        return doc

    def parsed(self, **row_values):
        row = dict(isbn=ISBN, quantity=2, price_cop=45000, errors=[])
        row.update(row_values)
        return {"rows": [row], "sha256": "source", "valid_count": 1, "error_count": 0}

    def test_delivery_ledger_counts_only_acknowledged_fulfillments(self):
        ledger = importlib.import_module("bookstore_imports.local_stock_ledger")
        self.frappe.db.sql.return_value = [(7,)]
        self.assertEqual(ledger.delivered_total(ISBN, "Local - CO"), 7)
        query, parameters = self.frappe.db.sql.call_args.args
        self.assertIn("custom_medusa_fulfillment_id", query)
        self.assertEqual(parameters, (ISBN, "Local - CO"))

    def test_document_and_source_require_authorization_attachment_and_valid_csv(self):
        doc = self.document()
        self.frappe.get_doc.side_effect = lambda *args: doc if args[0] == self.module.DOCTYPE else Document(
            get_content=lambda: "isbn,cantidad,precio_cop\n9788433980830,2,45000\n", check_permission=Mock())
        self.frappe.get_all.return_value = ["FILE-1"]
        self.assertIs(self.module.document("LOAD-1"), doc)
        result = self.module.source(doc)
        self.assertEqual(result["rows"][0]["quantity"], 2)
        self.frappe.get_all.return_value = []
        with self.assertRaisesRegex(ValueError, "único archivo"):
            self.module.source(doc)
        self.frappe.session.user = "Guest"
        with self.assertRaisesRegex(ValueError, "rol"):
            self.module.document("LOAD-1")

    def test_plan_validates_warehouse_catalog_item_reservations_and_valuation(self):
        warehouse = Document(is_group=0, disabled=0, company="Books")
        warehouse.check_permission = Mock()
        item = Document(name="ITEM", disabled=0, is_stock_item=1, custom_book_condition="new",
                        valuation_rate=10, custom_local_inventory_import=None)
        item.check_permission = Mock()
        self.frappe.get_doc.side_effect = lambda doctype, *_args: warehouse if doctype == "Warehouse" else item
        self.frappe.get_all.return_value = [Document(actual_qty=1, valuation_rate=12, reserved_qty=0, reserved_stock=0)]
        with patch.object(self.module, "source", return_value=self.parsed()), patch.object(self.module, "find_item", return_value="ITEM"):
            result = self.module.plan(self.document())
        self.assertEqual(result["valid_count"], 1)
        self.assertEqual(result["rows"][0]["current_quantity"], 1)
        self.assertEqual(result["rows"][0]["valuation_rate"], 12)
        self.assertEqual(len(result["review_hash"]), 64)

        bad_item = Document(name="ITEM", disabled=1, is_stock_item=0, custom_book_condition="used")
        bad_item.check_permission = Mock()
        self.frappe.get_doc.side_effect = lambda doctype, *_args: warehouse if doctype == "Warehouse" else bad_item
        with patch.object(self.module, "source", return_value=self.parsed()), patch.object(self.module, "find_item", return_value="ITEM"):
            result = self.module.plan(self.document())
        self.assertTrue(result["rows"][0]["errors"])

        with patch.object(self.module, "source", return_value=self.parsed()), patch.object(self.module, "find_item", return_value=None):
            result = self.module.plan(self.document())
        self.assertIn("Primero crea", result["rows"][0]["errors"][0])

    def test_plan_rejects_invalid_warehouse_active_reservations_and_missing_cost(self):
        warehouse = Document(is_group=0, disabled=0, company="Other"); warehouse.check_permission = Mock()
        self.frappe.get_doc.return_value = warehouse
        with patch.object(self.module, "source", return_value=self.parsed()):
            with self.assertRaisesRegex(ValueError, "bodega activa"):
                self.module.plan(self.document())

        warehouse.company = "Books"
        item = Document(name="ITEM", disabled=0, is_stock_item=1, custom_book_condition="new", valuation_rate=0,
                        custom_local_inventory_import="old", custom_local_delivery_baseline_set=0,
                        custom_local_inventory_warehouse="Other")
        item.check_permission = Mock()
        self.frappe.get_doc.side_effect = lambda doctype, *_args: warehouse if doctype == "Warehouse" else item
        self.frappe.get_all.return_value = [Document(actual_qty=1, valuation_rate=0, reserved_qty=3, reserved_stock=2)]
        self.frappe.db.exists.return_value = True
        with patch.object(self.module, "source", return_value=self.parsed(quantity=2)), patch.object(self.module, "find_item", return_value="ITEM"):
            result = self.module.plan(self.document())
        errors = " ".join(result["rows"][0]["errors"])
        self.assertIn("base inicial", errors); self.assertIn("traslado explícito", errors)
        self.assertIn("reservas activas", errors); self.assertIn("costo de valoración", errors)

    def test_analyze_saves_review_only_through_internal_transition(self):
        doc = self.document()
        planned = self.parsed(); planned.update(review_hash="hash", valid_count=1, error_count=0)
        with patch.object(self.module, "document", return_value=doc), patch.object(self.module, "plan", return_value=planned), \
             patch.object(self.module, "applying", return_value=Context()):
            result = self.module.analyze(doc.name)
        self.assertEqual(result, planned)
        self.assertEqual(doc.status, "Revisado")
        doc.save.assert_called_once()
        doc.status = "Importado"
        with patch.object(self.module, "document", return_value=doc):
            with self.assertRaisesRegex(ValueError, "ya está aplicada"):
                self.module.analyze(doc.name)

    def install_reconciliation_module(self):
        exception_module = ModuleType("frappe.exceptions")
        class QueryDeadlockError(Exception):
            pass
        exception_module.QueryDeadlockError = QueryDeadlockError
        stock_module = ModuleType("erpnext.stock.doctype.stock_reconciliation.stock_reconciliation")
        stock_module.get_difference_account = Mock(return_value="Opening Stock - CO")
        modules = {
            "frappe.exceptions": exception_module,
            "erpnext": ModuleType("erpnext"), "erpnext.stock": ModuleType("erpnext.stock"),
            "erpnext.stock.doctype": ModuleType("erpnext.stock.doctype"),
            "erpnext.stock.doctype.stock_reconciliation": ModuleType("erpnext.stock.doctype.stock_reconciliation"),
            "erpnext.stock.doctype.stock_reconciliation.stock_reconciliation": stock_module,
        }
        return modules, QueryDeadlockError

    def test_apply_creates_native_reconciliation_and_records_delivery_baseline(self):
        doc = self.document(status="Revisado", review_hash="review")
        result = self.parsed(item_code="ITEM", valuation_rate=12); result.update(review_hash="review", error_count=0)
        reconciliation = Document(name="REC-1"); reconciliation.insert = Mock(); reconciliation.submit = Mock()
        item = Document(name="ITEM", custom_local_inventory_import=None); item.save = Mock()
        self.frappe.get_doc.side_effect = lambda value, *args: reconciliation if isinstance(value, dict) else item
        modules, _error = self.install_reconciliation_module()
        with patch.dict(sys.modules, modules), patch.object(self.module, "document", return_value=doc), \
             patch.object(self.module, "plan", return_value=result), patch.object(self.module, "authorize"), \
             patch.object(self.module, "applying", return_value=Context()), \
             patch("bookstore_imports.local_stock_ledger.delivered_total", return_value=4), \
             patch("bookstore_imports.local_inventory_policy.acknowledged_deliveries", return_value=0):
            response = self.module._apply_import(doc.name)
        self.assertEqual(response, {"status": "Importado", "reconciliation": "REC-1"})
        reconciliation.insert.assert_called_once(); reconciliation.submit.assert_called_once()
        self.assertEqual(item.custom_local_delivery_baseline, 4)
        self.assertEqual(item.custom_local_price_cop, 45000)
        item.save.assert_called_once(); doc.save.assert_called_once()

    def test_deadlocks_retry_three_times_and_template_validate_delegate(self):
        modules, Deadlock = self.install_reconciliation_module()
        with patch.dict(sys.modules, modules), patch.object(self.module, "_apply_import", side_effect=[Deadlock(), Deadlock(), "ok"]):
            self.assertEqual(self.module.apply_import("LOAD-1"), "ok")
            self.assertEqual(self.frappe.db.rollback.call_count, 2)
        with patch.object(self.module, "authorize"):
            self.module.template()
        self.assertEqual(self.frappe.local.response.filename, "inventario-local.csv")
        doc = self.document(status="Importado")
        with patch.object(self.module, "validate_transition", side_effect=ValueError("forged")):
            with self.assertRaisesRegex(ValueError, "forged"):
                self.module.validate(doc)

    def test_plan_skips_bad_rows_and_rejects_quantity_below_reservations(self):
        warehouse=Document(is_group=0,disabled=0,company='Books');warehouse.check_permission=Mock()
        item=Document(name='ITEM',disabled=0,is_stock_item=1,custom_book_condition='new',valuation_rate=10);item.check_permission=Mock()
        self.frappe.get_doc.side_effect=lambda doctype,*args: warehouse if doctype=='Warehouse' else item
        with patch.object(self.module,'source',return_value=self.parsed(errors=['bad'])),patch.object(self.module,'find_item') as find:
            result=self.module.plan(self.document());find.assert_not_called();self.assertEqual(result['error_count'],1)
        self.frappe.get_all.return_value=[Document(actual_qty=5,valuation_rate=10,reserved_qty=3,reserved_stock=2)]
        self.frappe.db.exists.return_value=False
        with patch.object(self.module,'source',return_value=self.parsed(quantity=2)),patch.object(self.module,'find_item',return_value='ITEM'):
            result=self.module.plan(self.document())
        self.assertIn('menor que las reservas',' '.join(result['rows'][0]['errors']))

    def test_apply_terminal_deadlock_and_precondition_failures(self):
        modules,Deadlock=self.install_reconciliation_module()
        with patch.dict(sys.modules,modules),patch.object(self.module,'_apply_import',side_effect=Deadlock()):
            with self.assertRaises(Deadlock):self.module.apply_import('LOAD-1')
        imported=self.document(status='Importado',reconciliation='REC-old')
        with patch.object(self.module,'document',return_value=imported),patch.object(self.module,'authorize'):
            self.assertEqual(self.module._apply_import(imported.name),{'status':'Importado','reconciliation':'REC-old'})
        draft=self.document(status='Borrador')
        with patch.object(self.module,'document',return_value=draft),patch.object(self.module,'authorize'):
            with self.assertRaisesRegex(ValueError,'Primero revisa'):self.module._apply_import(draft.name)
        reviewed=self.document(status='Revisado',review_hash='old')
        result=self.parsed();result.update(review_hash='new',error_count=0)
        with patch.object(self.module,'document',return_value=reviewed),patch.object(self.module,'authorize'),patch.object(self.module,'plan',return_value=result):
            with self.assertRaisesRegex(ValueError,'cambiaron'):self.module._apply_import(reviewed.name)


if __name__ == "__main__":
    unittest.main()

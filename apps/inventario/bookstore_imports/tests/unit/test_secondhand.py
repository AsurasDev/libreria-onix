import importlib
import sys
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


class Document(dict):
    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value

    def get_doc_before_save(self):
        return self.get("_old")


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class SecondhandTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items() if name.startswith("frappe")}
        self.frappe = module("frappe")
        self.frappe.db = Mock(); self.frappe.get_doc = Mock(); self.frappe.get_all = Mock()
        self.frappe.throw = Mock(side_effect=lambda message: (_ for _ in ()).throw(ValueError(message)))
        self.frappe.utils = module("frappe.utils", get_url=Mock(return_value="https://erp.test"))
        self.create_fields = Mock()
        custom = module("frappe.custom.doctype.custom_field.custom_field", create_custom_fields=self.create_fields)
        modules = {
            "frappe": self.frappe, "frappe.utils": self.frappe.utils,
            "frappe.custom": module("frappe.custom"), "frappe.custom.doctype": module("frappe.custom.doctype"),
            "frappe.custom.doctype.custom_field": module("frappe.custom.doctype.custom_field"),
            "frappe.custom.doctype.custom_field.custom_field": custom,
        }
        self.context = patch.dict(sys.modules, modules); self.context.start()
        sys.modules.pop("bookstore_imports.secondhand", None)
        self.secondhand = importlib.import_module("bookstore_imports.secondhand")

    def tearDown(self):
        self.context.stop(); sys.modules.pop("bookstore_imports.secondhand", None)

    def test_install_creates_image_child_table_and_all_custom_fields(self):
        child = Document(); child.insert = Mock()
        self.frappe.db.exists.return_value = False; self.frappe.get_doc.return_value = child
        self.secondhand.install()
        child.insert.assert_called_once_with(ignore_permissions=True)
        fields = self.create_fields.call_args.args[0]
        self.assertEqual(len(fields["Item"]), 9)
        self.assertIn("Stock Entry", fields); self.assertIn("Stock Reconciliation", fields)
        self.frappe.db.exists.return_value = True
        self.secondhand.install()
        self.assertEqual(child.insert.call_count, 1)

    def test_validate_new_items_and_filosofica_identity(self):
        regular = Document(custom_bookstore_id="literaria", custom_book_condition="new")
        with patch.object(self.secondhand, "bookstore", return_value="literaria"):
            self.secondhand.validate(regular)
        philosophical = Document(custom_bookstore_id="filosofica", custom_book_condition="new",
                                 custom_store_isbn="9780306406157")
        with patch.object(self.secondhand, "bookstore", return_value="filosofica"), \
             patch.object(self.secondhand, "catalog_sku", return_value="filosofica-9780306406157"):
            self.secondhand.validate(philosophical)
        self.assertEqual(philosophical.custom_store_sku, "filosofica-9780306406157")
        philosophical.custom_commerce_isbn = "9780306406157"
        with patch.object(self.secondhand, "bookstore", return_value="filosofica"), self.assertRaisesRegex(ValueError, "Filosófica"):
            self.secondhand.validate(philosophical)

    def test_validate_rejects_invalid_store_changes_and_used_item_configuration(self):
        doc = Document(name="ITEM", custom_bookstore_id="bad")
        with patch.object(self.secondhand, "bookstore", side_effect=ValueError("bad store")), self.assertRaisesRegex(ValueError, "bad store"):
            self.secondhand.validate(doc)
        old = Document(custom_commerce_enabled=1, custom_bookstore_id="literaria", custom_book_condition="new")
        changed = Document(_old=old, custom_bookstore_id="segundazo-libros", custom_book_condition="used")
        with patch.object(self.secondhand, "bookstore", return_value="segundazo-libros"), self.assertRaisesRegex(ValueError, "inmutables"):
            self.secondhand.validate(changed)
        invalid = Document(name="ITEM", custom_bookstore_id="segundazo-libros", custom_book_condition="new")
        with patch.object(self.secondhand, "bookstore", return_value="segundazo-libros"), self.assertRaisesRegex(ValueError, "Segundazo"):
            self.secondhand.validate(invalid)
        used = Document(name="ITEM", custom_bookstore_id="segundazo-libros", custom_book_condition="used",
                        custom_daily_import_price=1)
        with patch.object(self.secondhand, "bookstore", return_value="segundazo-libros"), self.assertRaisesRegex(ValueError, "precio COP"):
            self.secondhand.validate(used)
        self.assertTrue(used.custom_copy_sku.startswith("segundazo-"))

    def test_validate_enabled_used_item_requires_metadata_stock_mode_and_public_images(self):
        doc = Document(name="ITEM", custom_bookstore_id="segundazo-libros", custom_book_condition="used",
                       custom_commerce_enabled=1, custom_copy_isbn="9780306406157",
                       custom_condition_description="Good", custom_copy_cover="/files/cover.jpg",
                       custom_copy_images=[Document(image="/files/back.jpg")], custom_commerce_mode="stock")
        self.frappe.get_all.side_effect = [[Document(name="FILE-1")], [Document(name="FILE-2")]]
        with patch.object(self.secondhand, "bookstore", return_value="segundazo-libros"):
            self.secondhand.validate(doc)
        self.frappe.get_all.side_effect = None
        self.frappe.get_all.return_value = [Document(name="FILE")]
        self.assertEqual(len(self.secondhand.images(doc)), 2)
        doc.custom_commerce_mode = "hybrid"
        with patch.object(self.secondhand, "bookstore", return_value="segundazo-libros"), self.assertRaisesRegex(ValueError, "stock"):
            self.secondhand.validate(doc)
        doc.custom_commerce_mode = "stock"; self.frappe.get_all.return_value = []
        with self.assertRaisesRegex(ValueError, "archivo público"):
            self.secondhand.images(doc)


if __name__ == "__main__":
    unittest.main()

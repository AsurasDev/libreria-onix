import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from bookstore_imports import bookstores


class Doc(dict):
    def __getattr__(self, name):
        return self.get(name)


class BookstoreBranchTests(unittest.TestCase):
    def test_store_identity_rejects_unknown_and_secondhand_catalog_skus(self):
        self.assertEqual(bookstores.bookstore(None), 'literaria')
        with self.assertRaisesRegex(ValueError, 'no reconocida'):
            bookstores.bookstore('unknown')
        with self.assertRaisesRegex(ValueError, 'Segundazo'):
            bookstores.import_bookstore(Doc(bookstore_id='segundazo-libros'))
        with self.assertRaisesRegex(ValueError, 'identidad por ejemplar'):
            bookstores.catalog_sku('9788433980830', 'segundazo-libros')
        self.assertEqual(bookstores.catalog_sku('9788433980830', 'filosofica'),
                         'filosofica-9788433980830')

    def test_import_validation_handles_new_unchanged_and_changed_destinations(self):
        frappe = ModuleType('frappe')
        frappe.throw = Mock(side_effect=lambda message: (_ for _ in ()).throw(ValueError(message)))
        with patch.dict(sys.modules, {'frappe': frappe}):
            new = Doc(bookstore_id='literaria', status='Borrador')
            new.get_doc_before_save = lambda: None
            bookstores.validate_import(new)
            unchanged = Doc(bookstore_id='literaria')
            unchanged.get_doc_before_save = lambda: Doc(status='Importado', bookstore_id='literaria')
            bookstores.validate_import(unchanged)
            changed = Doc(bookstore_id='filosofica')
            changed.get_doc_before_save = lambda: Doc(status='En cola', bookstore_id='literaria')
            with self.assertRaisesRegex(ValueError, 'no se puede cambiar'):
                bookstores.validate_import(changed)
            invalid = Doc(bookstore_id='unknown')
            invalid.get_doc_before_save = lambda: None
            with self.assertRaisesRegex(ValueError, 'no reconocida'):
                bookstores.validate_import(invalid)

    def test_exclusive_publisher_only_imports_into_its_bookstore(self):
        frappe = ModuleType('frappe')
        frappe.throw = Mock(side_effect=lambda message: (_ for _ in ()).throw(ValueError(message)))
        exclusive = {'TROTTA': 'filosofica', 'ANAGRAMA': None}
        frappe.db = SimpleNamespace(get_value=Mock(side_effect=lambda doctype, key, field: exclusive.get(key)))
        with patch.dict(sys.modules, {'frappe': frappe}):
            bookstores.enforce_publisher_bookstores(['TROTTA', '', None, 'ANAGRAMA'], 'filosofica')
            bookstores.enforce_publisher_bookstores(['ANAGRAMA', 'UNKNOWN'], 'literaria')
            with self.assertRaisesRegex(ValueError, 'TROTTA es exclusiva de Filosófica'):
                bookstores.enforce_publisher_bookstores(['ANAGRAMA', 'TROTTA'], 'literaria')
            frappe.db.get_value.assert_called_with('Celesa Publisher', 'TROTTA', 'exclusive_bookstore_id')
            doc = Doc(bookstore_id='literaria', catalog_publisher='TROTTA')
            doc.get_doc_before_save = lambda: None
            with self.assertRaisesRegex(ValueError, 'Cambia la librería de destino a Filosófica'):
                bookstores.validate_import(doc)
            doc['bookstore_id'] = 'filosofica'
            bookstores.validate_import(doc)

    def test_stock_load_skips_empty_rows_accepts_owner_and_rejects_cross_store(self):
        frappe = ModuleType('frappe')
        frappe.throw = Mock(side_effect=lambda message: (_ for _ in ()).throw(ValueError(message)))
        frappe.db = SimpleNamespace(get_value=Mock(side_effect=['filosofica', None]))
        doc = Doc(custom_bookstore_id='filosofica', items=[Doc(item_code=None), Doc(item_code='PHIL')])
        with patch.dict(sys.modules, {'frappe': frappe}):
            bookstores.validate_stock_load(doc)
            invalid = Doc(custom_bookstore_id='unknown', items=[])
            with self.assertRaisesRegex(ValueError, 'no reconocida'):
                bookstores.validate_stock_load(invalid)
            cross = Doc(custom_bookstore_id='filosofica', items=[Doc(item_code='LIT')])
            with self.assertRaisesRegex(ValueError, 'pertenece a literaria'):
                bookstores.validate_stock_load(cross)


if __name__ == '__main__':
    unittest.main()

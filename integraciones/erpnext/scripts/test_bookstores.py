import importlib.util
from pathlib import Path
import unittest

path=Path(__file__).resolve().parents[1]/'bookstore_imports/bookstore_imports/bookstores.py'
spec=importlib.util.spec_from_file_location('bookstores_policy',path)
policy=importlib.util.module_from_spec(spec);spec.loader.exec_module(policy)

class BookstoresTest(unittest.TestCase):
    def test_legacy_load_still_belongs_to_literaria(self):
        self.assertEqual(policy.import_bookstore({}),'literaria')
        self.assertEqual(policy.catalog_sku('9788433980830'),'9788433980830')
    def test_philosophy_is_independent_with_same_bibliographic_isbn(self):
        self.assertEqual(policy.catalog_sku('9788433980830','filosofica'),'filosofica-9788433980830')
        self.assertNotEqual(policy.offer_key('9788433980830'),policy.offer_key('9788433980830','filosofica'))
    def test_unknown_destination_cannot_fall_back_to_literaria(self):
        with self.assertRaises(ValueError):policy.import_bookstore({'bookstore_id':'typo'})
    def test_new_catalog_load_cannot_be_silently_converted_to_used_copies(self):
        with self.assertRaises(ValueError):policy.import_bookstore({'bookstore_id':'segundazo-libros'})
    def test_explicit_destination_is_kept(self):
        self.assertEqual(policy.import_bookstore({'bookstore_id':'filosofica'}),'filosofica')

if __name__=='__main__':unittest.main()

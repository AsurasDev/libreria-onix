import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('local_inventory_parser', Path(__file__).parents[1] / 'bookstore_imports/local_inventory_parser.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
parse = module.parse_local_inventory

class LocalInventoryParserTests(unittest.TestCase):
    def parse(self, rows):
        return parse(('isbn,cantidad,precio_cop\n' + rows).encode())
    def test_zero_stock_cop_and_idempotent_preview(self):
        a = self.parse('9788432251436,0,45000.50\n')
        self.assertEqual(a, self.parse('9788432251436,0,45000.50\n'))
        self.assertEqual(a['valid_count'], 1)
        self.assertEqual(a['currency'], 'COP')
        self.assertEqual(a['quantity_policy'], 'absolute_per_isbn_preserve_absent')
    def test_duplicate_invalidates_both_rows(self):
        self.assertEqual(self.parse('9788432251436,1,100\n9788432251436,2,200\n')['error_count'], 2)
    def test_invalid_values_are_row_errors(self):
        for quantity, price in [('-1','100'), ('1.5','100'), ('1','NaN'), ('1','Infinity'), ('1','0'), ('1','10.001')]:
            self.assertEqual(self.parse('9788432251436,'+quantity+','+price+'\n')['error_count'], 1)
    def test_invalid_isbn_and_extra_column(self):
        self.assertEqual(self.parse('9788432251437,1,100,extra\n')['error_count'], 1)
    def test_empty_and_wrong_schema_rejected(self):
        for content in [b'isbn,cantidad,precio_cop\n', b'isbn,cantidad,precio_eur\n1,2,3\n']:
            with self.assertRaises(ValueError): parse(content)
    def test_price_uses_plain_cop_decimal_not_scientific_or_signed_notation(self):
        for price in ['1e3','+100','.50','1_000','100.']:
            self.assertEqual(self.parse('9788432251436,1,'+price+'\n')['error_count'], 1)
    def test_valid_non_book_ean_is_rejected(self):
        self.assertEqual(self.parse('4006381333931,1,100\n')['error_count'], 1)
    def test_bom_accepted(self):
        self.assertEqual(parse(b'\xef\xbb\xbf'+b'isbn,cantidad,precio_cop\n9788432251436,1,100\n')['valid_count'], 1)

if __name__ == '__main__': unittest.main()

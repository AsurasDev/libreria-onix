import unittest
from unittest.mock import patch
from bookstore_imports import parser
from bookstore_imports.parser import parse, money, HEADERS

def sample(rows,encoding='cp1252'):
    return (';'.join(HEADERS)+';\r\n'+'\r\n'.join(';'.join(r)+';' for r in rows)).encode(encoding)
def row(isbn='9788433980830',title='GRATITUDES, LAS'):
    return [isbn+'\xa0',title,'AUTOR','EDITORIAL','13,39','19,13','','','', '10-02-2021','','176','Bolsillo']
class ParserTests(unittest.TestCase):
    def test_celesa_encoding_isbn_and_prices(self):
        r=parse(sample([row(title='EL NIÑO')]))
        self.assertEqual(r['encoding'],'cp1252');self.assertEqual(r['rows'][0]['isbn'],'9788433980830')
        self.assertEqual(r['rows'][0]['net_eur'],'13.39');self.assertEqual(r['rows'][0]['retail_ex_vat_eur'],'19.13')
        self.assertEqual(r['rows'][0]['publication_date'],'2021-02-10')
    def test_utf8(self):self.assertEqual(parse(sample([row()],encoding='utf-8-sig'))['valid_count'],1)
    def test_bad_isbn(self):self.assertEqual(parse(sample([row('9788433980831')]))['error_count'],1)
    def test_duplicate_excludes_both(self):
        r=parse(sample([row(),row()]));self.assertEqual(r['valid_count'],0);self.assertEqual(r['error_count'],2)
    def test_money_rejects_formulas_and_non_finite(self):
        for v in ['=1+1','NaN','inf','-1','0','1,2,3']:
            with self.assertRaises(ValueError):money(v)
        self.assertEqual(money('1.234,56'),'1234.56')
    def test_wrong_header(self):
        with self.assertRaises(ValueError):parse(b'ISBN;TITLE\n123;book')
    def test_invalid_date_preserves_source(self):
        a=row();a[9]='00-00-0000';r=parse(sample([a]))['rows'][0]
        self.assertIsNone(r['publication_date']);self.assertEqual(r['source']['FECHA_EDICION'],'00-00-0000')
    def test_columns_mismatch(self):self.assertEqual(parse(sample([row()+['extra']]))['error_count'],1)
    def test_file_bounds_binary_empty_and_blank_rows(self):
        with patch.object(parser,'MAX_BYTES',1),self.assertRaisesRegex(ValueError,'10 MB'):parse(b'ab')
        with self.assertRaisesRegex(ValueError,'CSV de texto'):parse(b'\0')
        with self.assertRaisesRegex(ValueError,'Archivo vacío'):parse(b'')
        with self.assertRaisesRegex(ValueError,'no contiene libros'):
            parse((';'.join(HEADERS)+'\n'+';'.join(['']*len(HEADERS))+'\n').encode())
        with patch.object(parser,'MAX_ROWS',0),self.assertRaisesRegex(ValueError,'20.000'):
            parse(sample([row()]))
    def test_row_validation_and_optional_metadata_outcomes(self):
        missing=row(title='');long=row(title='x'*141)
        result=parse(sample([missing,long]));self.assertEqual(result['error_count'],2)
        optional=row();optional[9]='';optional[11]=''
        parsed=parse(sample([optional]))['rows'][0]
        self.assertIsNone(parsed['publication_date']);self.assertIsNone(parsed['pages'])
        nonnumeric=row();nonnumeric[11]='many'
        parsed=parse(sample([nonnumeric]))['rows'][0]
        self.assertTrue(any('Páginas no numéricas' in warning for warning in parsed['warnings']))
if __name__=='__main__':unittest.main()

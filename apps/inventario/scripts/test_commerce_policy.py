import unittest
from decimal import Decimal
from commerce_policy import isbn13,suggested_price,projected_stock,eur_cop_rate

class Policy(unittest.TestCase):
    def test_pvp_plus_importation_without_extra_margin(self):
        self.assertEqual(suggested_price(12,4500,9000),(63000.0,63000.0))
        self.assertEqual(suggested_price(30000),(30000.0,30000.0))
    def test_cross_rate_units(self):
        self.assertEqual(eur_cop_rate('4000','1.10'),Decimal('4400.00'))
        self.assertEqual(suggested_price(12,eur_cop_rate(4000,'1.10'),5000,import_eur=2),(66600.0,66600.0))
    def test_euro_changes_but_cop_import_cost_does_not(self):
        old=suggested_price(12,4400,9000)[1]
        new=suggested_price(12,4500,9000)[1]
        self.assertEqual(new-old,1200)
    def test_reject_invalid_money(self):
        for args in [(0,), (12,0), (12,1,-1), (12,1,0,0), ('NaN',), ('Infinity',)]:
            with self.assertRaises(ValueError): suggested_price(*args)
        with self.assertRaises(ValueError): eur_cop_rate(4000,0)
    def test_isbn(self):
        self.assertEqual(isbn13('979-0000000018'),'9790000000018')
        for bad in ['DEMO-001','9790000000011','1234567890128']:
            with self.assertRaises(ValueError): isbn13(bad)
    def test_medusa_keeps_own_reservation(self):
        self.assertEqual(projected_stock(8,2),6)
        self.assertEqual(projected_stock(1,2),0)

if __name__=='__main__': unittest.main()

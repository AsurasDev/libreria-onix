import unittest
from local_order_policy import order_identity,local_lead_days,business_date
class LocalOrders(unittest.TestCase):
    def test_same_item_separate_supply(self):
        self.assertEqual(order_identity('literaria-local-9788432251436'),('custom_commerce_isbn','9788432251436',True))
        self.assertEqual(order_identity('9788432251436'),('custom_commerce_isbn','9788432251436',False))
        with self.assertRaises(ValueError):order_identity('literaria-local-9788432251437')
    def test_city_without_guessing_bogota(self):
        for city in ('Bogotá', ' Bogotá, D. C. ', 'BOGOTA  DC', 'Bogotá, Distrito Capital', 'Bogotá\u00a0D.C.'):
            self.assertEqual(local_lead_days(city),1,city)
        for city in ('Medellín','',None):self.assertEqual(local_lead_days(city),5)
    def test_weekend_and_configured_holiday(self):
        self.assertEqual(business_date('2026-10-23',1),'2026-10-26')
        self.assertEqual(business_date('2026-10-23',1,['2026-10-26']),'2026-10-27')
        self.assertEqual(business_date('2026-10-23',5),'2026-10-30')

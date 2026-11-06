import unittest
from datetime import date
from fx_sources import parse_sfc,parse_ecb

SFC=b'<Envelope><Body><queryTCRMResponse><return><id>fixture</id><unit>COP</unit><validityFrom>2026-10-03T00:00:00-05:00</validityFrom><validityTo>2026-10-05T00:00:00-05:00</validityTo><value>4000.00</value><success>true</success></return></queryTCRMResponse></Body></Envelope>'
ECB=b'<Envelope><Cube><Cube time="2026-10-02"><Cube currency="USD" rate="1.10"/></Cube></Cube></Envelope>'
class Contracts(unittest.TestCase):
    def test_weekend_uses_valid_certification_and_latest_ecb_business_day(self):
        self.assertEqual(parse_sfc(SFC,date(2026,10,4))['trm'],'4000.00')
        self.assertEqual(parse_ecb(ECB,date(2026,10,4))['usd_per_eur'],'1.10')
    def test_expired_sfc_is_not_published(self):
        with self.assertRaises(ValueError): parse_sfc(SFC,date(2026,10,6))
    def test_wrong_unit_and_zero_are_rejected(self):
        for raw in [SFC.replace(b'COP',b'USD'),SFC.replace(b'4000.00',b'0'),SFC.replace(b'true',b'false')]:
            with self.assertRaises(ValueError): parse_sfc(raw,date(2026,10,4))
    def test_ecb_staleness_and_future(self):
        for d in [date(2026,10,1),date(2026,10,9)]:
            with self.assertRaises(ValueError): parse_ecb(ECB,d)
    def test_external_entities_rejected(self):
        with self.assertRaises(ValueError): parse_sfc(b'<!DOCTYPE x>'+SFC,date(2026,10,4))

if __name__=='__main__': unittest.main()

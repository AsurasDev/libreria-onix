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

    def update(self, values):
        dict.update(self, values)

    def save(self, **_kwargs):
        return self


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class DailyFxTests(unittest.TestCase):
    def setUp(self):
        self.frappe = module("frappe"); self.frappe.db = Mock()
        self.frappe.get_doc = Mock(); self.frappe.new_doc = Mock(); self.frappe.get_all = Mock()
        policy = module("commerce_policy", suggested_price=Mock(return_value=(45000, 50000)))
        sources = module("fx_sources", fetch_rates=Mock(return_value={"date": "2026-11-19", "trm": 4000,
                                                                        "usd_per_eur": 1.1, "eur_cop": 4400}))
        self.context = patch.dict(sys.modules, {"frappe": self.frappe, "commerce_policy": policy, "fx_sources": sources})
        self.context.start(); sys.modules.pop("daily_fx", None)
        self.daily = importlib.import_module("daily_fx")

    def tearDown(self):
        self.context.stop(); sys.modules.pop("daily_fx", None)

    def test_returns_without_sources_when_day_was_already_applied(self):
        self.frappe.db.exists.return_value = True
        fake_datetime = Mock(); fake_datetime.now.return_value.date.return_value.isoformat.return_value = "2026-11-19"
        with patch.object(self.daily, "datetime", fake_datetime):
            result = self.daily.daily_fx()
        self.assertTrue(result["already_applied"])
        self.daily.fetch_rates.assert_not_called()

    def test_persists_currency_rates_prices_and_run_receipt(self):
        existing_fx = Document(); existing_fx.save = Mock()
        new_fx = Document(); new_fx.save = Mock()
        item_price = Document(); item_price.save = Mock()
        receipt = Document(); receipt.save = Mock()
        self.frappe.db.exists.return_value = False
        self.frappe.db.get_value.side_effect = ["FX-USD", None, "PRICE-1"]
        self.frappe.get_doc.side_effect = lambda doctype, name: existing_fx if doctype == "Currency Exchange" else item_price
        self.frappe.new_doc.side_effect = [new_fx, receipt]
        self.frappe.get_all.return_value = [Document(name="ITEM", custom_pvp_eur=10,
                                                      custom_import_eur=2, custom_import_cop=1000)]
        fake_datetime = Mock(); fake_datetime.now.return_value.date.return_value.isoformat.return_value = "2026-11-19"
        with patch.object(self.daily, "datetime", fake_datetime):
            result = self.daily.daily_fx(force=True)
        self.assertEqual(result["prices_updated"], 1)
        self.assertEqual(existing_fx.exchange_rate, 4000.0)
        self.assertEqual(new_fx.exchange_rate, 4400.0)
        self.assertEqual(item_price.price_list_rate, 50000)
        self.assertEqual(receipt.prices_updated, 1)
        self.frappe.db.commit.assert_called_once()


if __name__ == "__main__":
    unittest.main()

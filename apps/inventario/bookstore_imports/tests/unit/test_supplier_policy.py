"""Business policies with the Frappe persistence boundary replaced explicitly."""
import importlib
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch

ISBN = '9788433980830'


class Document(dict):
    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value


class SupplierPolicyTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items() if name.startswith('bookstore_imports')}
        self.frappe = ModuleType('frappe')
        self.frappe.db = Mock(); self.frappe.db.exists.return_value = False; self.frappe.db.get_value.return_value = None
        self.frappe.get_all = Mock(return_value=[])
        self.frappe.get_doc = Mock()
        self.frappe.utils = SimpleNamespace(now=lambda: '2026-01-01', today=lambda: '2026-01-01', get_url=lambda: 'https://erp.invalid')
        def fail(message, error=ValueError):
            raise error(message)
        self.frappe.throw = fail
        self.context = patch.dict(sys.modules, {'frappe': self.frappe})
        self.context.start()
        self.catalog = importlib.import_module('bookstore_imports.catalog')
        self.costs = importlib.import_module('bookstore_imports.costs')
        self.publishers = importlib.import_module('bookstore_imports.publishers')

    def tearDown(self):
        self.context.stop()
        for name in list(sys.modules):
            if name.startswith('bookstore_imports') and name not in self.previous:
                del sys.modules[name]

    def batch(self, **options):
        return Document(name='import', bookstore_id='literaria', catalog_publisher='ANAGRAMA',
                        complete_catalog=True, activate_commerce=False, **options)

    def rows(self):
        return {'sha256': 'source-hash', 'error_count': 0,
                'rows': [{'isbn': ISBN, 'source': {'EDITORIAL': 'Anagrama'}, 'retail_ex_vat_eur': 10}]}

    def test_complete_catalog_never_withdraws_on_empty_invalid_or_mixed_input(self):
        cases = [
            {**self.rows(), 'rows': []},
            {**self.rows(), 'error_count': 1},
            {**self.rows(), 'rows': [{'isbn': ISBN, 'source': {'EDITORIAL': 'Other'}}]},
        ]
        for result in cases:
            with self.subTest(result=result), self.assertRaises(ValueError):
                self.catalog.plan(self.batch(), result)
        self.frappe.get_all.assert_not_called()
        doc = self.batch(); doc.activate_commerce = True
        with self.assertRaises(ValueError):
            self.catalog.plan(doc, self.rows())

    def test_confirmed_partial_availability_can_activate_without_withdrawing_omissions(self):
        doc = self.batch(apply_costs=True, use_catalog_pvp=True, lead_days=15, included_available=True)
        doc.complete_catalog = False
        doc.activate_commerce = True
        result = self.catalog.plan(doc, self.rows())
        self.assertEqual(result['catalog']['missing'], [])
        self.frappe.get_all.assert_not_called()
        previous = result['catalog_review_hash']
        doc.included_available = False
        with self.assertRaises(ValueError):
            self.catalog.plan(doc, self.rows())
        doc.activate_commerce = False
        self.assertNotEqual(self.catalog.plan(doc, self.rows())['catalog_review_hash'], previous)

    def test_exclusive_publisher_rows_are_rejected_for_another_bookstore(self):
        self.frappe.db.get_value.side_effect = lambda doctype, key, field: 'filosofica' if key == 'TROTTA' else None
        rows = {**self.rows(), 'rows': [{'isbn': ISBN, 'source': {'EDITORIAL': 'Trotta'}, 'retail_ex_vat_eur': 10}]}
        partial = self.batch(); partial.catalog_publisher = None; partial.complete_catalog = False
        with self.assertRaisesRegex(ValueError, 'exclusiva de Filosófica'):
            self.catalog.plan(partial, rows)
        self.frappe.get_all.assert_not_called()
        partial.bookstore_id = 'filosofica'
        self.assertEqual(self.catalog.plan(partial, rows)['catalog']['bookstore_id'], 'filosofica')

    def test_complete_catalog_scopes_missing_offers_and_hashes_the_reviewed_state(self):
        self.frappe.get_all.return_value = [
            Document(name='present', isbn=ISBN, availability='Disponible'),
            Document(name='absent', isbn='9788433950819', availability='Disponible'),
            Document(name='already-off', isbn='9788433950802', availability='No disponible'),
        ]
        result = self.catalog.plan(self.batch(), self.rows())
        self.assertEqual([offer['name'] for offer in result['catalog']['missing']], ['absent'])
        self.assertEqual(result['catalog']['bookstore_id'], 'literaria')
        self.assertEqual(self.frappe.get_all.call_args.kwargs['filters']['publisher_key'], 'ANAGRAMA')
        previous_hash = result['catalog_review_hash']
        self.frappe.get_all.return_value = []
        self.assertNotEqual(self.catalog.plan(self.batch(), self.rows())['catalog_review_hash'], previous_hash)
        offer = Mock(); self.frappe.get_doc.return_value = offer
        self.assertEqual(self.catalog.withdraw(self.batch(), result), 1)
        offer.update.assert_called_once_with({'availability': 'No disponible', 'availability_import': 'import', 'observed_at': '2026-01-01'})
        offer.save.assert_called_once()

    def test_activation_preserves_existing_multisource_commerce_configuration(self):
        doc = self.batch(lead_days=5); doc.activate_commerce = True
        for item in [Document(custom_commerce_mode='stock'), Document(custom_commerce_mode='on_demand', custom_commerce_supplier='Other')]:
            before = dict(item)
            self.catalog.configure_item(doc, self.rows()['rows'][0], item)
            self.assertEqual(dict(item), before)
        item = Document(custom_commerce_mode='on_demand', custom_commerce_supplier='Celesa')
        with self.assertRaisesRegex(ValueError, 'costos'):
            self.catalog.configure_item(doc, self.rows()['rows'][0], item)
        item.custom_import_costs_confirmed = True
        self.catalog.configure_item(doc, self.rows()['rows'][0], item)
        self.assertEqual(item.custom_pvp_eur, 10)
        self.assertEqual(item.custom_commerce_lead_days, 5)

    def test_cost_amounts_and_overrides_reject_nonfinite_negative_unknown_and_duplicate_values(self):
        for amount in ['NaN', 'Infinity', -1, 'bad', 1_000_000_001]:
            with self.subTest(amount=amount), self.assertRaises(ValueError):
                self.costs.amount(amount)
        self.assertEqual(self.costs.amount('1.1234567'), 1.123457)
        self.assertEqual(self.costs.amount(None), 0)
        for overrides in [[Document(isbn='unknown')], [Document(isbn=ISBN, import_eur=1, import_cop=1)] * 2]:
            with self.assertRaises(ValueError):
                self.costs.settings(self.batch(cost_overrides=overrides), self.rows()['rows'])

    def test_reviewed_costs_require_confirmation_and_round_the_cop_preview_up(self):
        self.frappe.get_all.return_value = [Document(name='fx', eur_cop='4500.1', run_date='2026-01-01')]
        doc = self.batch(default_import_eur=1, default_import_cop=2, apply_costs=True, lead_days=5, use_catalog_pvp=True)
        doc.activate_commerce = True
        result = self.costs.plan(doc, self.rows())
        row = result['rows'][0]
        self.assertTrue(row['write_offer_costs']); self.assertTrue(row['write_item_costs'])
        self.assertEqual(row['sale_preview_cop'], 49504)
        item, offer = Document(), Document()
        self.costs.apply_row(doc, row, item, offer)
        self.assertEqual(offer['import_eur'], 1)
        self.assertEqual(item['custom_import_cop'], 2)
        doc.apply_costs = False
        unconfirmed = self.costs.plan(doc, self.rows())['rows'][0]
        self.assertFalse(unconfirmed['write_offer_costs'])
        self.assertIsNone(unconfirmed['sale_preview_cop'])

    def test_publisher_identity_is_normalized_and_cannot_be_renamed_after_creation(self):
        doc = Document(name='ANAGRAMA', publisher_name='  Anágrama  ', is_new=lambda: False)
        self.publishers.normalize_publisher(doc)
        self.assertEqual(doc.publisher_key, 'ANAGRAMA')
        self.assertEqual(doc.publisher_name, 'Anágrama')
        for title in ['', 'Different Publisher']:
            with self.assertRaises(ValueError):
                self.publishers.normalize_publisher(Document(name='ANAGRAMA', publisher_name=title, is_new=lambda: False))
        self.assertEqual(self.publishers.ensure_publisher(' Anágrama '), 'ANAGRAMA')
        self.frappe.get_doc.return_value.insert.assert_called_once()
        self.frappe.db.exists.return_value = True
        self.publishers.ensure_publisher('Anagrama')
        self.assertEqual(self.frappe.get_doc.return_value.insert.call_count, 1)

    def test_master_backfill_reuses_verified_alias_and_rejects_conflicts(self):
        self.frappe.get_all.return_value=[Document(name='CANONICA',aliases=' Otra\nÁlias verificado ')]
        self.assertEqual(self.publishers.ensure_publisher('alias verificado'),'CANONICA')
        self.frappe.get_doc.assert_not_called()
        self.frappe.db.exists.return_value=True
        with self.assertRaisesRegex(ValueError,'ambiguo'):
            self.publishers.ensure_publisher('alias verificado')
        self.frappe.db.exists.return_value=False
        self.frappe.get_all.return_value.append(Document(name='OTRA',aliases='alias verificado'))
        with self.assertRaisesRegex(ValueError,'ambiguo'):
            self.publishers.ensure_publisher('alias verificado')

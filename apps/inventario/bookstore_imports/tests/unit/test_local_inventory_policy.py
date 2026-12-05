import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location('policy',Path(__file__).parents[2]/'bookstore_imports/local_inventory_policy.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class PolicyTests(unittest.TestCase):
    def test_invalid_internal_action_and_valid_unchanged_transitions(self):
        with self.assertRaises(ValueError):
            with p.applying('other'):pass
        p.validate_transition({'status':'Borrador'})
        old={'status':'Borrador','review_hash':None};p.validate_transition(dict(old),old)
        with p.applying('review'):
            with self.assertRaises(ValueError):p.validate_transition({'status':'Borrador'},old)
        with p.applying('apply'):
            with self.assertRaises(ValueError):p.validate_transition({'status':'Importado','reconciliation':None},{'status':'Revisado'})
    def test_external_status_and_forged_review_rejected(self):
        for current, previous in [({'status':'Importado'},None),({'status':'Revisado'},{'status':'Borrador'}),({'status':'Borrador','review_hash':'fake'},None)]:
            with self.assertRaises(ValueError):p.validate_transition(current,previous)
    def test_review_and_apply_require_internal_context(self):
        with p.applying('review'):p.validate_transition({'status':'Revisado'},{'status':'Borrador'})
        with p.applying('apply'):p.validate_transition({'status':'Importado','reconciliation':'REC-1'},{'status':'Revisado'})
        with self.assertRaises(ValueError):p.validate_transition({'status':'Revisado'},{'status':'Borrador'})
    def test_applied_is_immutable_even_in_internal_context(self):
        old={'status':'Importado','warehouse':'Local','source_file':'a.csv','reconciliation':'REC-1'}
        p.validate_transition(old,old)
        with p.applying('apply'):
            with self.assertRaises(ValueError):p.validate_transition({**old,'warehouse':'Otro'},old)
    def test_context_resets_after_error(self):
        with self.assertRaises(RuntimeError):
            with p.applying('review'):raise RuntimeError()
        with self.assertRaises(ValueError):p.validate_transition({'status':'Revisado'},{'status':'Borrador'})

class DeliveryAcknowledgmentTests(unittest.TestCase):
    def test_cumulative_baseline_and_repetition(self):
        self.assertEqual(p.acknowledged_deliveries(12,10),2)
        self.assertEqual(p.acknowledged_deliveries(12,10),2)
        self.assertEqual(p.acknowledged_deliveries(0,0),0)
    def test_decrease_fraction_and_invalid_totals_require_review(self):
        for total,baseline in [(9,10),('NaN',0),(1,-1),(1.5,0),(2,0.5),('bad',0)]:
            with self.assertRaises(ValueError):p.acknowledged_deliveries(total,baseline)

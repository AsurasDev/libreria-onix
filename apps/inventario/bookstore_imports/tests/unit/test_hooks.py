import unittest

from bookstore_imports import hooks


class HooksTests(unittest.TestCase):
    def test_required_app_and_validation_events_are_registered(self):
        self.assertEqual(hooks.required_apps, ["erpnext"])
        self.assertEqual(hooks.doc_events["Item"]["validate"], "bookstore_imports.secondhand.validate")
        self.assertIn("Stock Reconciliation", hooks.doc_events)


if __name__ == "__main__":
    unittest.main()

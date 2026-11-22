import io
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


SCRIPTS = Path(__file__).resolve().parents[2]


class Document(dict):
    def __getattribute__(self, name):
        if name not in {"__class__", "__dict__"} and dict.__contains__(self, name):
            return dict.__getitem__(self, name)
        return dict.__getattribute__(self, name)

    def __getattr__(self, name):
        return self.get(name)

    def __setattr__(self, name, value):
        self[name] = value

    def update(self, values):
        dict.update(self, values)

    def insert(self):
        return self

    def save(self):
        return self


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class OperationalSetupTests(unittest.TestCase):
    def frappe(self):
        frappe = module("frappe"); frappe.db = Mock(); frappe.get_doc = Mock(); frappe.get_single = Mock()
        frappe.init = Mock(); frappe.connect = Mock(); frappe.set_user = Mock(); frappe.destroy = Mock()
        frappe.clear_cache = Mock(); frappe._dict = lambda **values: Document(values)
        frappe.utils = module("frappe.utils", nowdate=Mock(return_value="2026-11-19"), add_days=Mock(return_value="2026-12-19"))
        return frappe

    def test_setup_fx_installs_daily_receipt_and_optional_demo_configuration(self):
        frappe = self.frappe(); frappe.db.exists.return_value = False
        created = []; item = Document(); item.save = Mock()
        frappe.get_doc.side_effect = lambda value, name=None: item if value == "Item" else created.append(Document(value)) or created[-1]
        create_fields = Mock()
        modules = {"frappe": frappe, "frappe.utils": frappe.utils,
                   "frappe.custom": module("frappe.custom"), "frappe.custom.doctype": module("frappe.custom.doctype"),
                   "frappe.custom.doctype.custom_field": module("frappe.custom.doctype.custom_field"),
                   "frappe.custom.doctype.custom_field.custom_field": module("custom_field", create_custom_fields=create_fields)}
        with patch.dict(sys.modules, modules), patch("os.chdir"), patch.dict(os.environ, {"COMMERCE_SEED_LOCAL": "1"}), \
             patch("sys.stdout", new_callable=io.StringIO) as output:
            runpy.run_path(str(SCRIPTS / "setup_fx.py"), run_name="__main__")
        self.assertTrue(json.loads(output.getvalue())["ok"])
        self.assertEqual(created[0].name, "Book Daily FX")
        self.assertEqual(item.custom_pvp_eur, 12)
        create_fields.assert_called_once(); frappe.destroy.assert_called_once()

    def test_production_init_creates_idempotent_company_masters_and_api_user(self):
        frappe = self.frappe(); frappe.db.exists.return_value = False
        settings = [Document(), Document()]
        for doc in settings: doc.save = Mock()
        frappe.get_single.side_effect = settings
        user = Document(api_key=None); user.save = Mock(); created = []
        def get_doc(value, name=None):
            if value == "User": return user
            doc = Document(value); doc.insert = Mock(); created.append(doc); return doc
        frappe.get_doc.side_effect = get_doc
        setup_complete = Mock(); enable = Mock(); disable = Mock()
        modules = {"frappe": frappe, "frappe.utils": frappe.utils,
            "erpnext": module("erpnext"), "erpnext.setup": module("erpnext.setup"),
            "erpnext.setup.setup_wizard": module("erpnext.setup.setup_wizard"),
            "erpnext.setup.setup_wizard.setup_wizard": module("setup_wizard", setup_complete=setup_complete),
            "frappe.desk": module("frappe.desk"), "frappe.desk.page": module("frappe.desk.page"),
            "frappe.desk.page.setup_wizard": module("frappe.desk.page.setup_wizard"),
            "frappe.desk.page.setup_wizard.setup_wizard": module("wizard", enable_setup_wizard_complete=enable,
                                                                   disable_future_access=disable)}
        environment = {"ERP_COMPANY": "Company", "ERP_WAREHOUSE": "Warehouse", "ERP_API_KEY": "key", "ERP_API_SECRET": "secret"}
        with patch.dict(sys.modules, modules), patch("os.chdir"), patch.dict(os.environ, environment), \
             patch("sys.stdout", new_callable=io.StringIO) as output:
            runpy.run_path(str(SCRIPTS / "production_init.py"), run_name="__main__")
        self.assertTrue(json.loads(output.getvalue())["initialized"])
        setup_complete.assert_called_once(); self.assertEqual(enable.call_count, 2)
        self.assertEqual(user.api_key, "key"); self.assertEqual(user.api_secret, "secret")
        self.assertEqual(len(created), 5); frappe.destroy.assert_called_once()

    def test_production_config_waits_for_dependencies_and_writes_restricted_site_config(self):
        connection = Mock(); connection.__enter__ = Mock(); connection.__exit__ = Mock(return_value=False)
        environment = {"DB_HOST": "db", "REDIS_HOST": "redis", "REDIS_PASSWORD": "password",
                       "RAILWAY_PUBLIC_DOMAIN": "erp.example.test"}
        original = Path.cwd()
        with tempfile.TemporaryDirectory(dir=".") as directory:
            target = Path(directory).resolve(); (target / "sites").mkdir()
            try:
                os.chdir(target)
                with patch.dict(os.environ, environment), patch("socket.create_connection", return_value=connection):
                    runpy.run_path(str(SCRIPTS / "production_config.py"), run_name="__main__")
                config_path = target / "sites/common_site_config.json"
                config = json.loads(config_path.read_text())
                self.assertEqual(config["host_name"], "https://erp.example.test")
                self.assertEqual(oct(config_path.stat().st_mode & 0o777), "0o600")
            finally:
                os.chdir(original)


if __name__ == "__main__":
    unittest.main()

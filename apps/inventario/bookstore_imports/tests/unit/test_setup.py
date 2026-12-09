import importlib
import json
import sys
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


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

    def append(self, field, value):
        self.setdefault(field, []).append(Document(value))

    def insert(self, **_kwargs):
        return self

    def save(self):
        return self


def module(name, **values):
    result = ModuleType(name)
    for key, value in values.items():
        setattr(result, key, value)
    return result


class SetupTests(unittest.TestCase):
    def setUp(self):
        self.previous = {name: value for name, value in sys.modules.items() if name.startswith("frappe")}
        self.frappe = module("frappe")
        self.frappe.db = Mock(); self.frappe.get_doc = Mock(); self.frappe.new_doc = Mock()
        self.frappe.get_all = Mock(return_value=[]); self.frappe.clear_cache = Mock()
        self.create_fields = Mock()
        custom = module("frappe.custom.doctype.custom_field.custom_field", create_custom_fields=self.create_fields)
        modules = {"frappe": self.frappe, "frappe.custom": module("frappe.custom"),
                   "frappe.custom.doctype": module("frappe.custom.doctype"),
                   "frappe.custom.doctype.custom_field": module("frappe.custom.doctype.custom_field"),
                   "frappe.custom.doctype.custom_field.custom_field": custom}
        self.context = patch.dict(sys.modules, modules); self.context.start()
        sys.modules.pop("bookstore_imports.setup", None)
        self.setup = importlib.import_module("bookstore_imports.setup")

    def tearDown(self):
        self.context.stop(); sys.modules.pop("bookstore_imports.setup", None)

    def install_dependencies(self):
        secondhand_install = Mock(); ensure_publisher = Mock(side_effect=lambda value: value.upper())
        dependencies = {
            "bookstore_imports.secondhand": module("bookstore_imports.secondhand", install=secondhand_install),
            "bookstore_imports.catalog": module("bookstore_imports.catalog", publisher_key=lambda value: value.upper()),
            "bookstore_imports.publishers": module("bookstore_imports.publishers", ensure_publisher=ensure_publisher),
        }
        return patch.dict(sys.modules, dependencies), secondhand_install, ensure_publisher

    def test_install_creates_schema_fields_scripts_and_legacy_defaults(self):
        created = []
        offer_type = Document(fields=[]); offer_type.save = Mock()

        def get_doc(value, name=None):
            if value == "DocType" and name == "Book Supplier Offer":
                return offer_type
            if isinstance(value, dict):
                doc = Document(value); doc.insert = Mock(return_value=doc); created.append(doc); return doc
            raise AssertionError((value, name))

        scripts = []
        def new_doc(doctype):
            doc = Document(doctype=doctype); doc.save = Mock(); scripts.append(doc); return doc

        self.frappe.db.exists.return_value = False
        self.frappe.get_doc.side_effect = get_doc; self.frappe.new_doc.side_effect = new_doc
        dependencies, secondhand_install, _ensure = self.install_dependencies()
        with dependencies:
            self.setup.install()
        secondhand_install.assert_called_once()
        self.assertEqual(len([doc for doc in created if doc.doctype == "DocType"]), 7)
        self.assertEqual(len(offer_type.fields), 2)
        self.assertEqual(len(scripts), 3)
        self.assertEqual(self.frappe.db.sql.call_count, 2)
        self.create_fields.assert_called_once()
        self.frappe.clear_cache.assert_called_once()

    def test_install_updates_existing_schema_and_migrates_publishers(self):
        schema_docs = {}
        existing_field = Document(fieldname="company")

        def schema(name):
            if name not in schema_docs:
                fields = [existing_field] if name == "Local Inventory Import" else []
                schema_docs[name] = Document(name=name, fields=fields)
                schema_docs[name].save = Mock()
            return schema_docs[name]

        script = Document(); script.save = Mock()
        self.frappe.db.exists.return_value = True
        self.frappe.get_doc.side_effect = lambda value, name=None: schema(name) if value == "DocType" else script
        offers = [Document(name="O1", source_metadata=json.dumps({"EDITORIAL": "Árbol"}), publisher_key=""),
                  Document(name="O2", source_metadata="bad", publisher_key="")]
        imports = [Document(name="I1", catalog_publisher="Editorial")]
        publishers = [Document(publisher="Otra")]

        def get_all(doctype, **kwargs):
            if doctype == "Celesa Import":
                return imports
            if kwargs.get("fields") == ["publisher"]:
                return publishers
            return offers

        self.frappe.get_all.side_effect = get_all
        dependencies, secondhand_install, ensure_publisher = self.install_dependencies()
        with dependencies:
            self.setup.install()
        secondhand_install.assert_called_once()
        self.assertGreater(len(schema_docs["Local Inventory Import"].fields), 1)
        self.assertEqual(self.frappe.db.set_value.call_count, 2)
        self.assertEqual(ensure_publisher.call_count, 2)
        for doc in schema_docs.values():
            doc.save.assert_called()


if __name__ == "__main__":
    unittest.main()

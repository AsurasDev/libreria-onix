import importlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch


class Response:
    def __init__(self, body, ok=True, status=200):
        self.body = body; self.ok = ok; self.status_code = status

    def json(self):
        return self.body


class Session:
    def __init__(self, handler):
        self.handler = handler; self.headers = {}; self.calls = []

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        return Response(self.handler(method, url, kwargs))


class LoadCelesaCatalogTests(unittest.TestCase):
    def setUp(self):
        sys.modules.pop("load_celesa_catalog", None)
        self.loader = importlib.import_module("load_celesa_catalog")
        self.parsed = {"rows": [{"source": {"EDITORIAL": "Árbol", "ISBN": "9780306406157"}}],
                       "error_count": 0, "valid_count": 1, "encoding": "utf-8", "sha256": "abc"}

    def run_main(self, handler, *arguments):
        session = Session(handler)
        with tempfile.TemporaryDirectory(dir=".") as directory:
            source = Path(directory) / "catalog.csv"; source.write_text("EDITORIAL;ISBN\nÁrbol;9780306406157\n")
            audit = Path(directory) / "audit" / "result.json"
            argv = ["load_celesa_catalog.py", str(source), "--audit", str(audit), *arguments]
            environment = {"ERP_URL": "https://erp.test/", "ERP_API_KEY": "key", "ERP_API_SECRET": "secret"}
            with patch.object(self.loader, "parse", return_value=self.parsed), \
                 patch.object(self.loader.requests, "Session", return_value=session), \
                 patch.object(sys, "argv", argv), patch.dict("os.environ", environment), \
                 patch("sys.stdout", new_callable=io.StringIO) as output:
                self.loader.main()
            return session, json.loads(audit.read_text()), output.getvalue()

    def test_creates_uploads_activates_and_analyzes_new_authoritative_catalog(self):
        document = {"name": "IMP-1", "complete_catalog": 1, "activate_commerce": 1,
                    "use_catalog_pvp": 1, "apply_costs": 1, "default_import_eur": 2.5,
                    "default_import_cop": 9000.0, "lead_days": 10, "status": "Borrador"}

        def handler(method, url, kwargs):
            path = url.removeprefix("https://erp.test")
            if path == "/api/resource/Celesa Publisher" and method == "GET": return {"data": []}
            if path == "/api/resource/Celesa Publisher" and method == "POST": return {"data": {"name": "ARBOL"}}
            if path == "/api/resource/Celesa Import" and method == "GET": return {"data": []}
            if path == "/api/resource/Celesa Import" and method == "POST": return {"data": document}
            if path == "/api/method/upload_file": return {"message": {"file_url": "/private/files/catalog.csv"}}
            if path == "/api/resource/Celesa Import/IMP-1" and method == "PUT": return {"data": document}
            if path.endswith("/api/analyze") or path == "/api/method/bookstore_imports.api.analyze": return {"message": {"ok": True}}
            if path == "/api/resource/Celesa Import/IMP-1":
                return {"data": {**document, "status": "Revisado", "preview_json": json.dumps({"catalog": {"publisher": "Árbol"}})}}
            raise AssertionError((method, path, kwargs))

        session, audit, output = self.run_main(handler, "--activate", "--import-eur", "2.5",
                                                "--import-cop", "9000", "--lead-days", "10")
        self.assertEqual(audit["status"], "Revisado")
        self.assertEqual(audit["publisher"], "Árbol")
        self.assertIn('"name": "IMP-1"', output)
        self.assertEqual(session.headers["Authorization"], "token key:secret")
        upload = next(call for call in session.calls if call[1].endswith("upload_file"))
        self.assertIn("files", upload[2])

    def test_reuses_matching_imported_batch_and_applies_idempotently(self):
        candidate = {"name": "IMP-existing", "complete_catalog": 1, "status": "Importado",
                     "preview_json": json.dumps({"rows": self.parsed["rows"], "catalog": {"ok": True}}),
                     "result_json": json.dumps({"created": 1})}
        polls = 0

        def handler(method, url, _kwargs):
            nonlocal polls
            path = url.removeprefix("https://erp.test")
            if path == "/api/resource/Celesa Publisher": return {"data": [{"name": "ARBOL"}]}
            if path == "/api/resource/Celesa Import": return {"data": [{"name": "IMP-existing"}]}
            if path == "/api/resource/Celesa Import/IMP-existing":
                polls += 1; return {"data": candidate}
            if path == "/api/method/bookstore_imports.api.apply_import": return {"message": {"queued": True}}
            raise AssertionError((method, path))

        session, audit, output = self.run_main(handler, "--apply")
        self.assertEqual(audit["result"], {"created": 1})
        self.assertIn('"created": 1', output)
        self.assertGreaterEqual(polls, 2)
        self.assertTrue(any(call[1].endswith("apply_import") for call in session.calls))

    def test_transport_error_does_not_expose_credentials(self):
        session = Session(lambda *_args: {})
        session.request = Mock(return_value=Response({"exc_type": "PermissionError"}, ok=False, status=403))
        with tempfile.TemporaryDirectory(dir=".") as directory:
            source = Path(directory) / "catalog.csv"; source.write_text("x")
            audit = Path(directory) / "audit.json"
            argv = ["load_celesa_catalog.py", str(source), "--audit", str(audit)]
            with patch.object(self.loader, "parse", return_value=self.parsed), \
                 patch.object(self.loader.requests, "Session", return_value=session), \
                 patch.object(sys, "argv", argv), patch.dict("os.environ", {"ERP_URL": "https://erp.test",
                    "ERP_API_KEY": "key", "ERP_API_SECRET": "secret"}):
                with self.assertRaisesRegex(RuntimeError, r"HTTP 403 PermissionError"):
                    self.loader.main()


if __name__ == "__main__":
    unittest.main()

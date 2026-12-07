"""Regression tests for the aggregate Railway deployment event."""
import io
from pathlib import Path
import sys

ROOT = next(p for p in Path(__file__).resolve().parents if (p / "projects.json").is_file())
sys.path.insert(0, str(ROOT / ".agent-workflow"))
import smoke_release

SHA = "a" * 40
EVENT = {"deployment": {"environment": "libreria-medusa / production", "sha": SHA,
                        "payload": {"environmentId": "production"}},
         "deployment_status": {"state": "success"}}


def status(service, state="success", environment="production", creator="railway-app[bot]"):
    return {"context": "libreria-medusa - " + service, "state": state,
            "creator": {"login": creator},
            "target_url": f"https://railway.com/project/demo/service/{service}?environmentId={environment}"}


def test_only_latest_successful_web_services_are_checked(monkeypatch):
    pages = [[status("backend", environment="staging"), status("backend"),
              status("filosofica", "failure"), status("ERPNext"),
              status("segundazo-libros", creator="someone")],
             [status("filosofica"), status("storefront")]]
    calls = []
    monkeypatch.setattr(smoke_release.smoke, "main",
                        lambda args: calls.append(args) or int("https://literaria.com.co" in args))
    summary = io.StringIO()

    assert smoke_release.report_release(EVENT, pages, summary) == 1
    assert calls == [
        ["--base-url", "https://backend-production-c60ba.up.railway.app", "--expected-commit", SHA],
        ["--base-url", "https://literaria.com.co", "--expected-commit", SHA],
    ]
    assert "| Segundazo | sin estado | Omitido |" in summary.getvalue()
    assert "| Falló |" in summary.getvalue()


def test_failed_aggregate_event_reports_without_probing_services(monkeypatch):
    def unexpected_probe(*args):
        raise AssertionError("No smoke on a failed deployment")

    monkeypatch.setattr(smoke_release.smoke, "main", unexpected_probe)
    summary = io.StringIO()
    event = {**EVENT, "deployment_status": {"state": "failure"}}
    assert smoke_release.report_release(event, [[status("backend")]], summary) == 0
    assert "| Omitido |" in summary.getvalue()


def test_cli_saves_summary_and_signals_failed_probe(tmp_path, monkeypatch):
    import json

    for filename, data in (("event.json", EVENT), ("statuses.json", [[status("backend")]])):
        (tmp_path / filename).write_text(json.dumps(data), encoding="utf-8")
    summary = tmp_path / "summary.md"
    monkeypatch.setattr(sys, "argv", [
        "smoke_release.py", "--event", str(tmp_path / "event.json"),
        "--statuses", str(tmp_path / "statuses.json"), "--summary", str(summary),
    ])
    for smoke_result, cli_result in ((0, 0), (1, 3)):
        monkeypatch.setattr(smoke_release.smoke, "main", lambda args: smoke_result)
        assert smoke_release.main() == cli_result
    assert "| Falló |" in summary.read_text(encoding="utf-8")

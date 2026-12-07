#!/usr/bin/env python3
"""Report Railway's per-service deployment states and smoke successful web services."""

import argparse
import json
from urllib.parse import parse_qs, urlsplit

import smoke


RAILWAY_BOT = "railway-app[bot]"
SERVICES = {
    "backend": ("backend", "backend-production-c60ba.up.railway.app"),
    "storefront": ("Literaria", "literaria.com.co"),
    "filosofica": ("Filosófica", "filosofica.com.co"),
    "segundazo-libros": ("Segundazo", "segundazo-libros-production.up.railway.app"),
}


def service_statuses(deployment, pages):
    environment_id = deployment["payload"]["environmentId"]
    project, _, _ = deployment["environment"].partition(" / ")
    prefix = project + " - "
    latest = {}
    # The GitHub commit statuses API returns newest first, across pages.
    for page in pages:
        for status in page:
            if status["creator"]["login"] != RAILWAY_BOT:
                continue
            service = status["context"].removeprefix(prefix)
            if not status["context"].startswith(prefix) or service not in SERVICES or service in latest:
                continue
            url = urlsplit(status.get("target_url") or "")
            if (url.scheme == "https" and url.netloc == "railway.com"
                    and parse_qs(url.query).get("environmentId") == [environment_id]):
                latest[service] = status
    return latest


def report_release(event, pages, summary):
    deployment = event["deployment"]
    commit = deployment["sha"]
    latest = service_statuses(deployment, pages)
    failed = False
    print(f"### Smoke de Railway · `{commit}`", file=summary)
    print("| Servicio | Despliegue Railway | Smoke |\n| --- | --- | --- |", file=summary)
    for service, (name, host) in SERVICES.items():
        status = latest.get(service, {})
        state = status.get("state", "sin estado")
        result = "Omitido"
        if state == "success" and event["deployment_status"]["state"] == "success":
            print(f"Smoke para {name} ({host})")
            exit_code = smoke.main(["--base-url", f"https://{host}", "--expected-commit", commit])
            failed |= exit_code != 0
            result = "Falló" if exit_code else "Aprobado"
        railway = f"[{state}]({status['target_url']})" if status else state
        print(f"| {name} | {railway} | {result} |", file=summary)
    return int(failed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", required=True)
    parser.add_argument("--statuses", required=True)
    parser.add_argument("--summary", required=True)
    args = parser.parse_args()
    with (open(args.event, encoding="utf-8") as event,
          open(args.statuses, encoding="utf-8") as statuses,
          open(args.summary, "w", encoding="utf-8") as summary):
        return 3 if report_release(json.load(event), json.load(statuses), summary) else 0


if __name__ == "__main__":
    raise SystemExit(main())

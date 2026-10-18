import os
import requests

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:9000")


def test_backend_health():
    """GET / returns 200 — Medusa backend is reachable."""
    response = requests.get(f"{BACKEND_URL}/", timeout=10)
    assert response.status_code == 200, (
        f"Expected 200 but got {response.status_code}. "
        "Is the backend running on {BACKEND_URL}?"
    )

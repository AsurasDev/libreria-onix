import os
import requests

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:9000")


def test_store_regions_status():
    """GET /store/regions returns 200."""
    response = requests.get(f"{BACKEND_URL}/store/regions", timeout=10)
    assert response.status_code == 200, (
        f"Expected 200 but got {response.status_code}. "
        f"Response: {response.text[:200]}"
    )


def test_store_regions_shape():
    """La API publica exactamente la región Colombia/COP."""
    response = requests.get(f"{BACKEND_URL}/store/regions", timeout=10)
    assert response.status_code == 200
    body = response.json()
    assert "regions" in body, f"Missing 'regions' key. Got keys: {list(body.keys())}"
    assert isinstance(body["regions"], list), (
        f"'regions' must be a list, got {type(body['regions'])}"
    )
    assert len(body["regions"]) == 1, body["regions"]
    region = body["regions"][0]
    assert region["name"] == "Colombia"
    assert region["currency_code"].lower() == "cop"
    assert [country["iso_2"].lower() for country in region["countries"]] == ["co"]

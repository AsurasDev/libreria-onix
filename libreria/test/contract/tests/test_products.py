import os
import requests

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:9000")


def test_store_products_status():
    """GET /store/products returns 200."""
    response = requests.get(f"{BACKEND_URL}/store/products", timeout=10)
    assert response.status_code == 200, (
        f"Expected 200 but got {response.status_code}. "
        f"Response: {response.text[:200]}"
    )


def test_store_products_shape():
    """GET /store/products response contains a 'products' list."""
    response = requests.get(f"{BACKEND_URL}/store/products", timeout=10)
    assert response.status_code == 200
    body = response.json()
    assert "products" in body, f"Missing 'products' key. Got keys: {list(body.keys())}"
    assert isinstance(body["products"], list), (
        f"'products' must be a list, got {type(body['products'])}"
    )

"""Whole-number book quantities on cart line items (anonymous carts must keep working).

Needs a running backend plus NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY; skipped otherwise.
It creates (and empties) a throw-away cart; it never completes an order.
"""
import os

import pytest
import requests

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:9000")
PUBLISHABLE_KEY = os.environ.get("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "")
HEADERS = {"x-publishable-api-key": PUBLISHABLE_KEY, "content-type": "application/json"}

pytestmark = pytest.mark.skipif(not PUBLISHABLE_KEY, reason="publishable key not configured")


def call(method, path, body=None):
    return requests.request(method, f"{BACKEND_URL}{path}", headers=HEADERS, json=body, timeout=30)


@pytest.fixture()
def cart_and_variant():
    region = next(r for r in call("GET", "/store/regions").json()["regions"] if r["currency_code"] == "cop")
    products = call("GET", f"/store/products?limit=1&region_id={region['id']}&fields=*variants").json()["products"]
    if not products or not products[0].get("variants"):
        pytest.skip("no product with a variant to add")
    cart = call("POST", "/store/carts", {"region_id": region["id"]}).json()["cart"]
    yield cart["id"], products[0]["variants"][0]["id"]
    for line in call("GET", f"/store/carts/{cart['id']}").json()["cart"]["items"]:
        call("DELETE", f"/store/carts/{cart['id']}/line-items/{line['id']}")


@pytest.mark.parametrize("quantity", [1.5, 0.5, 0, -1, "1", "1.5", None])
def test_create_rejects_non_integer_or_non_positive(cart_and_variant, quantity):
    cart_id, variant_id = cart_and_variant
    response = call("POST", f"/store/carts/{cart_id}/line-items", {"variant_id": variant_id, "quantity": quantity})
    assert response.status_code == 400
    assert call("GET", f"/store/carts/{cart_id}").json()["cart"]["items"] == []


def test_create_accepts_integer_update_rejects_fraction_and_zero_removes(cart_and_variant):
    cart_id, variant_id = cart_and_variant
    created = call("POST", f"/store/carts/{cart_id}/line-items", {"variant_id": variant_id, "quantity": 1})
    assert created.status_code == 200
    line_id = created.json()["cart"]["items"][0]["id"]

    assert call("POST", f"/store/carts/{cart_id}/line-items/{line_id}", {"quantity": 2.5}).status_code == 400
    assert call("POST", f"/store/carts/{cart_id}/line-items/{line_id}", {"quantity": -1}).status_code == 400
    assert call("POST", f"/store/carts/{cart_id}/line-items/{line_id}", {"quantity": 2}).status_code == 200
    # Medusa's own semantics are preserved: quantity 0 removes the line.
    assert call("POST", f"/store/carts/{cart_id}/line-items/{line_id}", {"quantity": 0}).status_code == 200
    assert call("GET", f"/store/carts/{cart_id}").json()["cart"]["items"] == []

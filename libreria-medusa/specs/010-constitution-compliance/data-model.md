# Data Model: Constitution Compliance

This feature adds no new commerce data entities. The entities described here are
**test infrastructure artifacts** — files and configuration that the implementation creates.

## Playwright E2E Suite

| Artifact | Path | Purpose |
|----------|------|---------|
| Project manifest | `apps/test/e2e/package.json` | npm workspace member; declares `@playwright/test` dep |
| Config | `apps/test/e2e/playwright.config.ts` | Base URL, timeout, reporter, project settings |
| Homepage test | `apps/test/e2e/tests/homepage.spec.ts` | Verifies `/` loads with book grid |
| Author index test | `apps/test/e2e/tests/autores.spec.ts` | Verifies `/autores` renders author cards |
| Author detail test | `apps/test/e2e/tests/autor-detail.spec.ts` | Verifies `/autor/[slug]` or fallback renders |

## Python Contract Suite

| Artifact | Path | Purpose |
|----------|------|---------|
| Dependencies | `apps/test/contract/requirements.txt` | `pytest`, `requests` |
| Health test | `apps/test/contract/tests/test_health.py` | Asserts `GET /` returns 200 |
| Products test | `apps/test/contract/tests/test_products.py` | Asserts `GET /store/products` returns 200 + `products` array |
| Regions test | `apps/test/contract/tests/test_regions.py` | Asserts `GET /store/regions` returns 200 + `regions` array |

## Storefront Env Template

| Key | Placeholder | Description |
|-----|-------------|-------------|
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | `http://localhost:9000` | Medusa backend URL |
| `NEXT_PUBLIC_BASE_URL` | `http://localhost:8000` | Storefront public base URL |
| `REVALIDATE_SECRET` | `your-revalidate-secret` | ISR revalidation webhook secret |
| `NEXT_PUBLIC_STRIPE_KEY` | `pk_test_...` | Stripe publishable key (for checkout) |
| `MEDUSA_BACKEND_TOKEN` | `your-backend-token` | Admin API token for server-side calls |

## Makefile Changes

| Target | New/Modified | Change |
|--------|-------------|--------|
| `.PHONY` | Modified | Add `test`, `test:e2e`, `test:contract` |
| `POSTGRES_PORT ?= 5432` | New variable | Default port, overridable |
| `REDIS_PORT ?= 6379` | New variable | Default port, overridable |
| `postgres` | Modified | Use `$(POSTGRES_PORT)` instead of `5432` |
| `redis` | Modified | Use `$(REDIS_PORT)` instead of `6379` |
| `test:e2e` | New | `cd apps/test/e2e && npx playwright test` |
| `test:contract` | New | `cd apps/test/contract && pip3 install -r requirements.txt && python3 -m pytest tests/` |
| `test` | New | `make test:e2e && make test:contract` |

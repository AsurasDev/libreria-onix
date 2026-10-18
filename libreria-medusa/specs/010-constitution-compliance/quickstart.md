# Quickstart Validation Guide: Constitution Compliance

## Prerequisites

- Node.js ≥ 20 and npm ≥ 11 installed
- Python 3.11+ and pip3 installed
- Docker installed and running
- Git repository checked out on branch `010-constitution-compliance`

## Setup

```bash
# 1. Install all workspace dependencies (includes Playwright)
make install

# 2. Install Playwright browser binaries
cd apps/test/e2e && npx playwright install chromium && cd -

# 3. Start local services
make services

# 4. Start the backend (new terminal)
make backend

# 5. Start the storefront (new terminal)
make storefront
```

## Validate Storefront .env.template (FR-005 / SC-003)

```bash
ls apps/storefront/.env.template
# Expected: file exists

cat apps/storefront/.env.template
# Expected: NEXT_PUBLIC_MEDUSA_BACKEND_URL, NEXT_PUBLIC_BASE_URL, REVALIDATE_SECRET
#           NEXT_PUBLIC_STRIPE_KEY, MEDUSA_BACKEND_TOKEN — all with placeholder values
```

## Validate Playwright E2E Suite (FR-001 / SC-001)

With the storefront running on port 8000:

```bash
make test:e2e
# Expected: exit 0, ≥3 tests PASSED
# Playwright HTML report: apps/test/e2e/playwright-report/index.html
```

If the backend is unavailable (graceful fallback test):

```bash
# Stop the backend (leave storefront running)
# Then:
make test:e2e
# Expected: homepage test PASSES (static fallback renders)
# Expected: autor-detail test PASSES (static fallback renders)
```

## Validate Python Contract Suite (FR-002 / SC-002)

With the backend running on port 9000:

```bash
make test:contract
# Expected: exit 0, ≥3 tests PASSED (health, products, regions)
```

## Validate Makefile Port Params (FR-004 / SC-004)

```bash
# Start a second PostgreSQL on a non-default port
make postgres POSTGRES_PORT=5433
# Expected: container starts on 5433, no error

# Default (no override)
make postgres
# Expected: container starts on 5432

# Redis on custom port
make redis REDIS_PORT=6380
# Expected: container starts on 6380
```

## Validate make help (FR-006)

```bash
make help
# Expected: lines for test, test:e2e, test:contract each with descriptions
```

## Validate Full Setup from Clone (SC-003)

```bash
# In a fresh directory
git clone <repo-url>
cd libreria-medusa
make install
cp apps/storefront/.env.template apps/storefront/.env.local
# Edit .env.local to fill real values
make services   # starts postgres + redis
make backend    # starts Medusa
make storefront # starts Next.js
# No undocumented steps required
```

## Expected Success State

- [ ] `apps/test/e2e/` exists with `playwright.config.ts` and 3 test files
- [ ] `apps/test/contract/` exists with `requirements.txt` and 3 test files
- [ ] `apps/storefront/.env.template` exists with all keys documented
- [ ] `make test:e2e` exits 0 with ≥3 tests passing
- [ ] `make test:contract` exits 0 with ≥3 tests passing
- [ ] `make postgres POSTGRES_PORT=5433` starts container on port 5433
- [ ] `make help` lists `test`, `test:e2e`, `test:contract`

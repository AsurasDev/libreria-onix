# Manual Browser Test Script — Feature 010: Constitution Compliance

**Purpose**: This script is designed to be executed by a fresh agent using browser automation
(Chrome MCP) to independently verify that all deliverables of feature 010 work correctly
in a live browser. The agent should report any inconsistency found.

**Date**: 2026-06-25
**Feature branch**: `010-constitution-compliance`
**Target**: Storefront running at `http://localhost:8000`

---

## Prerequisites (verify before running)

- [ ] Storefront is running: `make storefront` started on port 8000
- [ ] Backend is running: `make backend` started on port 9000 (optional — fallback tests work without it)
- [ ] `make install` was executed at least once

---

## Test Suite 1 — Homepage

### T-BRW-001: Homepage loads

1. Open new tab at `http://localhost:8000`
2. Wait for page to fully load (max 15 seconds)
3. **Assert**: HTTP status is not an error page (no "Application error" text)
4. **Assert**: Page redirects to a URL matching the pattern `http://localhost:8000/<countryCode>/`
5. **Assert**: The `.hero__title` element is visible and contains "Literaria"

**Expected**: Page loads with the hero title visible. No error screens.

---

### T-BRW-002: Book catalog renders

1. On the homepage (from T-BRW-001)
2. Scroll down to the catalog section
3. **Assert**: `.catalog` section is visible
4. **Assert**: At least one `.book-row` element is visible
5. **Assert**: Each book row shows a title and author text

**Expected**: At least 8 book rows visible (from static fallback if backend unavailable).

---

### T-BRW-003: Homepage renders without backend (fallback)

1. Confirm the backend is NOT running or simulate downtime by checking current state
2. Open `http://localhost:8000` (or reload)
3. **Assert**: Page loads — no crash, no blank screen, no "Internal Server Error"
4. **Assert**: Book rows are still visible (from mock data)
5. **Assert**: `.hero__title` still shows "Literaria"

**Note**: This verifies §VII (Data Resilience — Graceful Fallback).
**Expected**: Full page renders from static mock data when backend is unavailable.

---

## Test Suite 2 — Autores Page

### T-BRW-004: Autores page loads

1. Navigate to `http://localhost:8000/<countryCode>/autor` (use the countryCode from T-BRW-001)
2. Wait for load
3. **Assert**: `.page-autores` element is visible
4. **Assert**: The section heading contains text like "Quiénes" or "autores"
5. **Assert**: At least one `.profile-other__cell` (author card) is visible

**Expected**: Author grid renders with at least 10 author cards.

---

### T-BRW-005: Author cards show correct metadata

1. On the autores page
2. Inspect the first 3 author cards
3. **Assert**: Each `.profile-other__cell-name` shows a non-empty author name
4. **Assert**: Each card has `.profile-other__cell-meta` with country · year format
5. **Assert**: Author card images load (or show graceful placeholder)

**Expected**: All visible cards show name + metadata correctly.

---

## Test Suite 3 — Author Detail Page

### T-BRW-006: Navigate to author detail via card click

1. From the autores page
2. Click the first `.profile-other__cell` card
3. **Assert**: Browser navigates to `/autor/<slug>` URL
4. **Assert**: `.page-autor` element is visible
5. **Assert**: Author name `h1` inside `.profile-hero__body` is visible and non-empty

**Expected**: Smooth navigation to author detail page with author name displayed.

---

### T-BRW-007: Author detail — direct URL with known static slug

1. Navigate directly to `http://localhost:8000/<countryCode>/autor/juan-rulfo`
2. **Assert**: Page loads (no 404)
3. **Assert**: `.profile-hero__body h1` contains "Rulfo" (case insensitive)
4. **Assert**: `.profile-books` section is visible
5. **Assert**: Either book rows or a graceful "no titles" message is shown

**Expected**: Juan Rulfo's page renders with bio and book section.

---

### T-BRW-008: Author detail — related authors section

1. On any author detail page
2. Scroll to the bottom
3. **Assert**: `.profile-other` section is visible
4. **Assert**: At least one related author card is visible
5. **Assert**: Clicking a related author card navigates to that author's detail page

**Expected**: Related authors grid renders and is navigable.

---

## Test Suite 4 — Makefile Validation (CLI)

*These tests use terminal commands, not the browser. Agent should run them via bash.*

### T-CLI-001: make help shows all test targets

```bash
make help
```

**Assert**: Output contains `test-e2e` with a description
**Assert**: Output contains `test-contract` with a description
**Assert**: Output contains `test` with a description
**Assert**: Output contains `postgres` mentioning `POSTGRES_PORT`
**Assert**: Output contains `redis` mentioning `REDIS_PORT`

---

### T-CLI-002: .env.template exists with documented keys

```bash
cat apps/storefront/.env.template
```

**Assert**: File contains `NEXT_PUBLIC_MEDUSA_BACKEND_URL`
**Assert**: File contains `NEXT_PUBLIC_BASE_URL`
**Assert**: File contains `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`
**Assert**: File contains `NEXT_PUBLIC_STRIPE_KEY`
**Assert**: No line contains a real secret value (no `sk_live_`, no `pk_live_`, no UUID-style tokens)

---

### T-CLI-003: Test suite files exist

```bash
ls apps/test/e2e/tests/
ls apps/test/contract/tests/
```

**Assert**: `apps/test/e2e/tests/` contains `homepage.spec.ts`, `autores.spec.ts`, `autor-detail.spec.ts`
**Assert**: `apps/test/contract/tests/` contains `test_health.py`, `test_products.py`, `test_regions.py`

---

### T-CLI-004: Playwright config is valid

```bash
ls apps/test/e2e/playwright.config.ts
cat apps/test/e2e/playwright.config.ts
```

**Assert**: File exists
**Assert**: Contains `baseURL`
**Assert**: Contains `http://localhost:8000`
**Assert**: Contains `chromium` project

---

## Test Suite 5 — Playwright E2E Execution (when storefront running)

### T-E2E-001: Run Playwright suite

```bash
cd apps/test/e2e && npx playwright test --reporter=list 2>&1 | tail -20
```

**Assert**: All tests pass (exit code 0)
**Assert**: At least 8 tests reported (3 homepage + 2 autores + 3 autor-detail)
**Assert**: No "FAILED" in output

---

## Reporting

For each test above, record:

| Test ID | Status | Notes / Inconsistency Found |
|---------|--------|-----------------------------|
| T-BRW-001 | ✅/❌ | |
| T-BRW-002 | ✅/❌ | |
| T-BRW-003 | ✅/❌ | |
| T-BRW-004 | ✅/❌ | |
| T-BRW-005 | ✅/❌ | |
| T-BRW-006 | ✅/❌ | |
| T-BRW-007 | ✅/❌ | |
| T-BRW-008 | ✅/❌ | |
| T-CLI-001 | ✅/❌ | |
| T-CLI-002 | ✅/❌ | |
| T-CLI-003 | ✅/❌ | |
| T-CLI-004 | ✅/❌ | |
| T-E2E-001 | ✅/❌ | |

**Overall result**: PASS / FAIL (any ❌ = FAIL)

If any test fails, the agent should report:
1. The test ID that failed
2. The expected outcome
3. The actual observed outcome (screenshot if possible)
4. The URL or command that was executed

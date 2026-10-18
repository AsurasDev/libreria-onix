# Research: Constitution Compliance

## Decision 1: Playwright version and configuration

- **Decision**: Use `@playwright/test` latest stable (1.44+) with TypeScript; `npx playwright install --with-deps chromium` for browser binaries.
- **Rationale**: Constitution §XI mandates Playwright. Version 1.44+ includes `defineConfig` API, auto-waiting, and built-in reporter. Chromium only (no cross-browser) keeps install lightweight for local dev.
- **Alternatives considered**: Puppeteer (no built-in assertions/wait), Cypress (heavier bundle, requires separate runner process). Both rejected — constitution is explicit about Playwright.

## Decision 2: Storefront base URL

- **Decision**: Default `baseURL: 'http://localhost:8000'` in `playwright.config.ts`, configurable via `BASE_URL` environment variable.
- **Rationale**: Constitution §XII sets storefront default port to `8000`. Env var override allows CI to point at a different host.
- **Alternatives considered**: Hardcoded `localhost:3000` (Next.js default) — rejected; constitution overrides this with `8000`.

## Decision 3: Python contract test framework

- **Decision**: `pytest` 7+ + `requests` library. `requirements.txt` pins both.
- **Rationale**: Minimal footprint; `requests` is the de-facto HTTP client in Python test contexts. `pytest` provides discovery, fixtures, and clear assertion output.
- **Alternatives considered**: `httpx` (async only, overkill for sync contract tests), `unittest` (verbose without pytest runner). Rejected for simplicity.

## Decision 4: Backend base URL for contract tests

- **Decision**: Default `http://localhost:9000`; overridable via `BACKEND_URL` env var in the test files.
- **Rationale**: Constitution §XII sets backend default to `9000`. Env var override enables CI pointing to Railway staging.

## Decision 5: Makefile port parameterization pattern

- **Decision**: Use Make variable assignments with defaults: `POSTGRES_PORT ?= 5432`, `REDIS_PORT ?= 6379`. Port check also uses the variable.
- **Rationale**: The `?=` assignment lets the developer override: `make postgres POSTGRES_PORT=5433`. The existing port-conflict check must also use the variable, not the hardcoded `5432`.
- **Alternatives considered**: Exporting env vars from `.env` file — rejected; would require sourcing the file in each target, adding complexity. Make variables are simpler and self-documenting.

## Decision 6: Turborepo workspace membership for e2e

- **Decision**: Add `apps/test/e2e` to root `package.json` workspaces. The e2e project has its own `package.json` with a `test` script (`playwright test`).
- **Rationale**: Constitution §III requires workspace for any Node.js project. Turborepo can then run `turbo test --filter=@dtc/e2e` if needed, though the Makefile target calls `npx playwright test` directly inside the directory.
- **Alternatives considered**: Root-level playwright config — rejected; would pollute root `node_modules` and couple e2e deps to the monorepo build.

## Decision 7: Playwright test scope

- **Decision**: 3 test files covering: (1) homepage (`/`), (2) author index (`/autores`), (3) author detail fallback (`/autor/gabriel-garcia-marquez` or first available).
- **Rationale**: Spec SC-001 requires ≥3 scenarios. The fallback test (§VII) verifies that if the backend is down, the storefront still renders static data — this is a unique constitutional requirement.
- **Alternatives considered**: Single combined spec file — rejected; separate files map 1:1 to routes and are easier to read in CI reports.

# Feature Specification: Constitution Compliance — Test Infrastructure & Dev Environment

**Feature Branch**: `010-constitution-compliance`

**Created**: 2026-06-25

**Status**: Draft

**Input**: User description: "evalua la constitución e indentifica que cambios deben aplicarse en el proyecto para cumplir con esta"

## Constitution Compliance Audit

The following gaps were identified by comparing the current project state against the
Librería Medusa Constitution v3.0.2:

| Principle | Requirement | Current State | Gap |
|---|---|---|---|
| §VIII Docker | No docker-compose files allowed | No compose files found | ✅ Compliant |
| §IX Makefile | `test`, `test:e2e`, `test:contract` targets required | Makefile has core targets; test targets absent | ❌ Missing targets |
| §X .env | Both apps must have `.env.template` committed | `apps/backend/.env.template` exists; storefront has none | ❌ Missing storefront template |
| §XI Tests | Playwright e2e in `apps/test/e2e/`; Python contract in `apps/test/contract/` | `apps/test/` directory does not exist | ❌ Entire test suite missing |
| §XII Port params | Docker ports configurable via Make params (`make postgres PORT=5433`) | Ports hardcoded as `5432`, `6379` in `docker run` commands | ❌ Not parameterized |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Playwright E2E Test Suite (Priority: P1)

A developer can run a single command (`make test:e2e`) to automatically verify that the
critical storefront user flows (homepage, author page, book detail page) behave correctly
against a running instance of the app. The suite lives in `apps/test/e2e/` and runs with
Playwright (TypeScript).

**Why this priority**: §XI is the largest unimplemented constitutional requirement. Without
automated E2E tests, every deploy is a manual regression risk. This directly guards the
bookstore's commerce-critical paths.

**Independent Test**: After completing this story, running `make test:e2e` (with the dev
server running) produces a Playwright test report showing pass/fail for each scenario.

**Acceptance Scenarios**:

1. **Given** the storefront is running locally, **When** a developer runs `make test:e2e`,
   **Then** Playwright executes at least one test per critical route (homepage, `/autores`,
   `/autor/[slug]`, `/productos/[slug]`) and reports results.
2. **Given** a test is defined for the homepage, **When** the homepage fails to load or
   returns an error, **Then** the test fails with a descriptive error message.
3. **Given** the `apps/test/e2e/` suite, **When** any developer clones the repo and runs
   `make install && make test:e2e`, **Then** Playwright dependencies install automatically
   and tests run without manual configuration.

---

### User Story 2 - Storefront Environment Template (Priority: P2)

A new developer can clone the repository and immediately know which environment variables
the storefront requires, by reading `apps/storefront/.env.template`. No secret values are
committed; only documented keys with placeholder values or comments.

**Why this priority**: §X mandates `.env.template` for every app. The storefront currently
lacks one, making onboarding dependent on tribal knowledge. This blocks any team member
from setting up the storefront independently.

**Independent Test**: `apps/storefront/.env.template` exists in the repository with all
required variables documented (keys present, no real secrets), and running `make install`
followed by copying the template to `.env.local` produces a working local setup.

**Acceptance Scenarios**:

1. **Given** `apps/storefront/.env.template` is committed, **When** a developer reads it,
   **Then** every environment variable referenced in the storefront source code is listed
   with a comment explaining its purpose.
2. **Given** the template, **When** a developer copies it to `.env.local` and fills in
   the values, **Then** the storefront dev server (`make storefront`) starts without errors.
3. **Given** a CI environment with all variables set from the template, **When** the build
   runs (`make build`), **Then** it completes without "missing environment variable" errors.

---

### User Story 3 - Makefile Port Parameterization (Priority: P3)

A developer running two Librería Medusa instances simultaneously (e.g., two feature
branches) can override the default PostgreSQL or Redis port via a Make parameter without
editing any source file: `make postgres POSTGRES_PORT=5433`.

**Why this priority**: §XII requires all Docker service ports to be configurable via
Makefile parameters. Currently ports are hardcoded, making parallel development impossible
without manual edits.

**Independent Test**: Running `make postgres POSTGRES_PORT=5433` starts a PostgreSQL
container on port 5433 instead of the default 5432. The same pattern works for Redis.

**Acceptance Scenarios**:

1. **Given** a developer has PostgreSQL already running on port 5432, **When** they run
   `make postgres POSTGRES_PORT=5433`, **Then** a second PostgreSQL container starts on
   port 5433 without conflict.
2. **Given** default Makefile values, **When** a developer runs `make services` without
   any arguments, **Then** services start on the constitutional defaults (postgres `5432`,
   redis `6379`, backend `9000`, storefront `8000`).
3. **Given** the Makefile, **When** a developer runs `make help`, **Then** the help output
   lists available port override parameters for each service target.

---

### User Story 4 - Python Backend Contract Test Scaffold (Priority: P4)

A developer can run `make test:contract` to execute a Python-based contract test suite
that verifies the Medusa backend API's key endpoints (health check, product list, region
list) return the expected HTTP status codes and response shapes.

**Why this priority**: §XI requires Python contract tests in `apps/test/contract/`. While
lower priority than E2E (which guards user-visible behaviour), contract tests protect API
consumers from silent backend regressions.

**Independent Test**: Running `make test:contract` (with the backend running) executes at
least one contract test per critical endpoint and reports pass/fail with a clear summary.

**Acceptance Scenarios**:

1. **Given** the backend is running, **When** a developer runs `make test:contract`, **Then**
   Python tests in `apps/test/contract/tests/` execute and verify at least: health (`GET /`),
   store products (`GET /store/products`), and regions (`GET /store/regions`).
2. **Given** the backend returns an unexpected status code (e.g., 500 instead of 200),
   **Then** the corresponding contract test fails with the actual vs. expected status code.
3. **Given** a fresh clone, **When** a developer runs `make install` and then
   `make test:contract`, **Then** Python dependencies are installed automatically (via
   `pip install -r apps/test/contract/requirements.txt`) before tests run.

---

### Edge Cases

- A developer who already has PostgreSQL on port 5432 from another project must be able
  to run `make postgres POSTGRES_PORT=5434` without the Makefile erroring.
- The Playwright suite must handle the storefront's graceful fallback (§VII): if the
  backend is unavailable, the homepage must still load (showing static data), and the
  E2E test must assert this fallback state, not treat it as a failure.
- The storefront `.env.template` must not contain real API keys or secrets committed
  to the repository; only placeholder values or comments.
- `make test` (without `:e2e` or `:contract`) should run all test suites in sequence
  as a convenience target.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The project MUST have a `apps/test/e2e/` directory with a valid Playwright
  configuration (`playwright.config.ts`) and at least one test file covering the homepage,
  author index page, and a single author detail page.
- **FR-002**: The project MUST have a `apps/test/contract/` directory with a
  `requirements.txt` listing test dependencies and at least one Python test file covering
  health, products, and regions endpoints.
- **FR-003**: The Makefile MUST include `test`, `test:e2e`, and `test:contract` targets
  that invoke the respective test suites via npm/Python commands.
- **FR-004**: The Makefile `postgres` target MUST accept a `POSTGRES_PORT` parameter
  (default: `5432`) and the `redis` target MUST accept a `REDIS_PORT` parameter
  (default: `6379`).
- **FR-005**: `apps/storefront/.env.template` MUST be committed to the repository listing
  all environment variables used by the Next.js storefront, with placeholder values and
  descriptive comments; no real secrets.
- **FR-006**: All test suite Makefile targets MUST be listed under `.PHONY` and documented
  in `make help` output.

### Key Entities

- **Playwright E2E suite**: `apps/test/e2e/` — standalone Node.js project with its own
  `package.json` and `playwright.config.ts`; tests in `apps/test/e2e/tests/`
- **Python contract suite**: `apps/test/contract/` — standalone Python project with
  `requirements.txt` and tests in `apps/test/contract/tests/`
- **Storefront env template**: `apps/storefront/.env.template` — committed config manifest
  with documented keys and no secret values

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `make test:e2e` completes successfully (exit 0) with at least 3 Playwright
  test scenarios passing, covering homepage, author index, and author detail routes.
- **SC-002**: `make test:contract` completes successfully (exit 0) with at least 3 Python
  contract assertions passing (health, products, regions endpoints).
- **SC-003**: A developer can set up the full local environment from a fresh clone using
  only `make install`, template file copy, and `make services` — no undocumented steps.
- **SC-004**: Running `make postgres POSTGRES_PORT=5433 && make postgres` in sequence
  starts two separate PostgreSQL containers on different ports without errors.
- **SC-005**: Running `/speckit-analyze` or a manual constitution review after this feature
  is merged reports zero compliance gaps for §IX, §X, §XI, and §XII.

## Assumptions

- The storefront dev server MUST be running on its default port before `make test:e2e`
  runs (E2E tests are not responsible for starting the app).
- The backend MUST be running before `make test:contract` runs (contract tests hit live
  endpoints).
- The Playwright E2E suite targets `localhost:8000` by default (the storefront's default
  port from §XII).
- Python 3.11+ is assumed available in the developer's environment; the Makefile target
  uses `python3` and `pip3`.
- The Playwright project is added as a workspace member in the root `package.json` (it is
  a Node.js project living inside the monorepo).
- No changes are required to `apps/backend` or `apps/storefront` source code — this
  feature adds external test suites and Makefile/config files only.

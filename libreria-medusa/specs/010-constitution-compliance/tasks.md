# Tasks: Constitution Compliance — Test Infrastructure & Dev Environment

**Input**: Design documents from `/specs/010-constitution-compliance/`

**Prerequisites**: plan.md ✅ | spec.md ✅ | research.md ✅ | data-model.md ✅ | quickstart.md ✅

**Organization**: Tasks grouped by user story (US1→US4 in priority order). All 4 user stories
are independent; they can be executed sequentially or in parallel by different agents.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story: US1, US2, US3, US4
- All file paths are project-relative from repo root

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the `apps/test/` directory skeleton and register the e2e project as a
workspace member so subsequent phases can work independently.

- [x] T001 Create directory structure: `apps/test/e2e/tests/` and `apps/test/contract/tests/` (both empty, with `.gitkeep`)
- [x] T002 Add `apps/test/e2e` to `workspaces` array in `package.json` (root workspace registration per §III)

**Checkpoint**: `apps/test/` tree exists; root workspace includes `apps/test/e2e`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: All phases depend on Makefile `.PHONY` being updated and port variables being
declared before any target is added. Port params (US3) are pulled forward here because they
modify the same Makefile blocks that US1/US4 test targets will be added to.

- [x] T003 Add Make variables `POSTGRES_PORT ?= 5432` and `REDIS_PORT ?= 6379` at the top of `Makefile` (before any target)
- [x] T004 Update `postgres` target in `Makefile` to use `$(POSTGRES_PORT)` in both the port-check (`lsof -i :$(POSTGRES_PORT)`) and the `docker run -p $(POSTGRES_PORT):5432` flag
- [x] T005 Update `redis` target in `Makefile` to use `$(REDIS_PORT)` in both the port-check and the `docker run -p $(REDIS_PORT):6379` flag
- [x] T006 Update `.PHONY` line in `Makefile` to include `test test-e2e test-contract` (Note: GNU Make 3.81 on macOS does not support `:` in target names; `test-e2e` / `test-contract` used instead)

**Checkpoint**: `make postgres POSTGRES_PORT=5433` and `make redis REDIS_PORT=6380` work without errors; `.PHONY` lists all new targets

---

## Phase 3: User Story 1 — Playwright E2E Suite (Priority: P1) 🎯 MVP

**Goal**: A developer can run `make test:e2e` to automatically verify the critical storefront
user flows (homepage, author index, author detail) against a running instance.

**Independent Test**: `make test:e2e` exits 0 with ≥3 tests PASSED when the storefront is
running on `localhost:8000`.

- [x] T007 [US1] Create `apps/test/e2e/package.json` with name `@dtc/e2e`, devDependency `@playwright/test: "^1.44.0"`, and `scripts.test: "playwright test"`
- [x] T008 [US1] Create `apps/test/e2e/playwright.config.ts` with `baseURL: process.env.BASE_URL || 'http://localhost:8000'`, Chromium project only, `timeout: 30000`, `retries: 1`, HTML reporter
- [x] T009 [P] [US1] Create `apps/test/e2e/tests/homepage.spec.ts` — 3 tests: hero renders, catalog renders with ≥1 book-row, page title is set
- [x] T010 [P] [US1] Create `apps/test/e2e/tests/autores.spec.ts` — 2 tests: author grid visible, author names non-empty
- [x] T011 [P] [US1] Create `apps/test/e2e/tests/autor-detail.spec.ts` — 3 tests: static slug renders h1, profile-books section visible, click-through from author list works
- [x] T012 [US1] Add `test-e2e` target to `Makefile` with playwright install + playwright test

**Checkpoint**: `npm install && make test:e2e` completes with ≥3 Playwright tests passing (exit 0)

---

## Phase 4: User Story 2 — Storefront Environment Template (Priority: P2)

**Goal**: A new developer reads `apps/storefront/.env.template` and immediately knows every
environment variable the storefront requires, with no secrets committed.

**Independent Test**: File exists at `apps/storefront/.env.template` with all keys from
`data-model.md`; running `cat` shows only placeholder values, no real secrets.

- [x] T013 [US2] Create `apps/storefront/.env.template` with all keys from data-model.md:
  `NEXT_PUBLIC_MEDUSA_BACKEND_URL`, `NEXT_PUBLIC_BASE_URL`, `REVALIDATE_SECRET`,
  `NEXT_PUBLIC_STRIPE_KEY`, `MEDUSA_BACKEND_TOKEN` — each with a placeholder value and a
  comment line explaining its purpose; no real secrets

**Checkpoint**: `cat apps/storefront/.env.template` shows 5 documented keys with placeholder values and inline comments; `git diff --name-only` includes this file but `git secret scan` (or grep for real key patterns) returns nothing

---

## Phase 5: User Story 3 — Makefile Port Parameterization (Priority: P3)

**Goal**: Completed in Phase 2 (Foundational) — port params were pulled forward because they
modify the same Makefile targets.

**Independent Test**: `make postgres POSTGRES_PORT=5433` starts PostgreSQL on 5433; `make postgres`
(no override) starts on 5432. Verified by `lsof -i :5433` and `lsof -i :5432`.

> **Note**: T003–T005 in Phase 2 satisfy all US3 acceptance criteria. This phase has no
> additional tasks. The US3 `make help` requirement is covered by T014 below (Polish phase).

**Checkpoint**: Port params functional after Phase 2 completion. No additional tasks needed.

---

## Phase 6: User Story 4 — Python Contract Test Scaffold (Priority: P4)

**Goal**: A developer can run `make test:contract` to verify the Medusa backend API's key
endpoints return correct HTTP status codes and response shapes.

**Independent Test**: `make test:contract` exits 0 with ≥3 tests passing (health, products,
regions) when the backend is running on `localhost:9000`.

- [x] T014 [US4] Create `apps/test/contract/requirements.txt` with pinned versions: `pytest>=7.4.0`, `requests>=2.31.0`
- [x] T015 [P] [US4] Create `apps/test/contract/tests/test_health.py` — `GET /` asserts HTTP 200; uses `BACKEND_URL` env var
- [x] T016 [P] [US4] Create `apps/test/contract/tests/test_products.py` — `GET /store/products` asserts 200 + `products` list key
- [x] T017 [P] [US4] Create `apps/test/contract/tests/test_regions.py` — `GET /store/regions` asserts 200 + `regions` list key
- [x] T018 [US4] Add `test-contract` target to `Makefile` with pip install + pytest -v

**Checkpoint**: `make test:contract` completes with ≥3 passing tests (exit 0) when backend is running

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Wire the convenience `make test` target, update `make help` output, and run full
quickstart validation.

- [x] T019 Add `test` target to `Makefile` that calls `make test-e2e && make test-contract`
- [x] T020 Verified `make help` shows `test`, `test-e2e`, `test-contract` with descriptions
- [x] T021 `npm install` run from repo root; `apps/test/e2e` registered as workspace member

**Checkpoint**: `make help` shows all 3 test targets; `make test` runs both suites sequentially

---

## Dependencies & Execution Order

### Phase Dependencies

```
Phase 1 (Setup)         → no dependencies; start immediately
Phase 2 (Foundational)  → depends on Phase 1 completion; BLOCKS Phase 3, Phase 7
Phase 3 (US1 - E2E)     → depends on Phase 2; independent from US2, US4
Phase 4 (US2 - .env)    → depends on Phase 1 only; PARALLEL with Phase 3
Phase 5 (US3 - Ports)   → satisfied by Phase 2; no additional tasks
Phase 6 (US4 - Contract)→ depends on Phase 2; PARALLEL with Phase 3
Phase 7 (Polish)        → depends on Phase 3 + Phase 6 (both test suites done)
```

### User Story Dependencies

- **US1 (P1)**: Phases 1 → 2 → 3 (sequential within each phase)
- **US2 (P2)**: Phase 1 → T013 (single-task phase, parallel with US1/US4)
- **US3 (P3)**: Fully embedded in Phase 2 (T003–T005)
- **US4 (P4)**: Phases 1 → 2 → 6 (parallel with US1)

### Parallel Opportunities

- T009, T010, T011 (US1 test files) can be written in parallel (different files)
- T015, T016, T017 (US4 test files) can be written in parallel (different files)
- US2 (T013) and the US4 suite (Phase 6) can be done in parallel with US1 (Phase 3)
- Phase 2 tasks T003–T005 modify the same Makefile — execute sequentially

---

## Parallel Execution Examples

```bash
# Phase 3: Write all 3 Playwright test files simultaneously
Agent A: apps/test/e2e/tests/homepage.spec.ts    (T009)
Agent B: apps/test/e2e/tests/autores.spec.ts     (T010)
Agent C: apps/test/e2e/tests/autor-detail.spec.ts (T011)

# Phase 6: Write all 3 Python test files simultaneously
Agent A: apps/test/contract/tests/test_health.py   (T015)
Agent B: apps/test/contract/tests/test_products.py (T016)
Agent C: apps/test/contract/tests/test_regions.py  (T017)

# US2 runs in parallel with Phases 3 & 6
Agent D: apps/storefront/.env.template (T013)
```

---

## Implementation Strategy

### MVP First (US1 Only — 7 tasks)

1. T001–T002 (Setup)
2. T003–T006 (Foundational — Makefile)
3. T007–T012 (US1 — Playwright suite + make target)
4. **STOP**: Run `make test:e2e` — must exit 0 with ≥3 tests passing

### Full Delivery (all 4 user stories — 21 tasks)

1. Complete Setup (T001–T002)
2. Complete Foundational (T003–T006)
3. In parallel: US1 (T007–T012), US2 (T013), US4 (T014–T018)
4. Polish (T019–T021)
5. Run full `make test` to validate both suites

---

## Notes

- §VII fallback: Playwright tests for homepage and autor-detail MUST assert that content
  renders even when the backend returns no data (static fallback is constitutional)
- `BACKEND_URL` env var in Python tests allows CI to point at Railway staging
- `BASE_URL` env var in Playwright config allows CI to point at Railway preview URL
- No changes to `apps/backend/` or `apps/storefront/` source files in this feature
- Commit after each Phase checkpoint

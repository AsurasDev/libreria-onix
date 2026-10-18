# Implementation Plan: Constitution Compliance — Test Infrastructure & Dev Environment

**Branch**: `010-constitution-compliance` | **Date**: 2026-06-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/010-constitution-compliance/spec.md`

## Summary

Add Playwright e2e tests (`apps/test/e2e/`), Python contract tests (`apps/test/contract/`),
`apps/storefront/.env.template`, and parameterized Makefile port targets to achieve full
compliance with §IX, §X, §XI, and §XII of the Librería Medusa Constitution v3.0.2.
No changes are required to `apps/backend` or `apps/storefront` source code.

## Technical Context

**Language/Version**: TypeScript (Node.js 20) for Playwright e2e; Python 3.11+ for contract tests

**Primary Dependencies**:
- `@playwright/test` 1.44+ (e2e suite)
- `pytest` 7+, `requests` (Python contract suite)

**Storage**: N/A — tests hit live running services; no persistent storage owned by this feature

**Testing**: Playwright (TypeScript), pytest (Python)

**Target Platform**: macOS dev environment + CI/CD (Railway)

**Project Type**: Test-infrastructure addition to existing Turborepo monorepo

**Performance Goals**: N/A — test suites must complete in < 5 minutes each

**Constraints**:
- Zero changes to `apps/backend` or `apps/storefront` source code
- No secrets committed; `.env.template` uses only placeholder values
- Playwright suite targets `localhost:8000` (constitutional default for storefront)
- Python contract suite targets `localhost:9000` (constitutional default for backend)
- New Makefile targets must appear in `make help` and be under `.PHONY`

**Scale/Scope**: ≥3 Playwright tests, ≥3 Python contract tests

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Requirement | Status | Action |
|-----------|-------------|--------|--------|
| §II Type Safety | Strict TypeScript; zero tsc errors | ✅ Playwright config will use TS strict | No conflict |
| §III Monorepo | Exactly two apps + `packages/`; shared logic in packages | ✅ `apps/test/e2e/` is a workspace member, not a third deployable app | Add to root package.json workspaces |
| §VIII Docker | No docker-compose files | ✅ No compose files added | None |
| §IX Makefile | Targets: `test`, `test:e2e`, `test:contract` | ❌ Currently missing | Add targets |
| §X .env template | `apps/storefront/.env.template` committed with all keys | ❌ Missing | Create file |
| §XI Tests | Playwright in `apps/test/e2e/`, Python in `apps/test/contract/` | ❌ Directory missing | Create both |
| §XII Port params | `POSTGRES_PORT`, `REDIS_PORT` Make params | ❌ Hardcoded | Parameterize |
| §V YAGNI | No speculative abstractions | ✅ Minimal scaffold only | Enforce in implementation |

**Gate result**: PASS with 4 known violations — all addressed by this feature.

## Project Structure

### Documentation (this feature)

```text
specs/010-constitution-compliance/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
apps/
├── backend/             # Unchanged
├── storefront/
│   ├── .env.template    # NEW — FR-005
│   └── ...              # Unchanged
└── test/                # NEW — FR-001, FR-002
    ├── e2e/             # Playwright suite (TypeScript)
    │   ├── package.json
    │   ├── playwright.config.ts
    │   └── tests/
    │       ├── homepage.spec.ts
    │       ├── autores.spec.ts
    │       └── autor-detail.spec.ts
    └── contract/        # Python contract suite
        ├── requirements.txt
        └── tests/
            ├── test_health.py
            ├── test_products.py
            └── test_regions.py

Makefile                 # Updated — FR-003, FR-004, FR-006
package.json             # Updated workspaces (add apps/test/e2e)
```

**Structure Decision**: The monorepo gains a `apps/test/` sibling. The e2e suite is a
standalone Node.js project (its own `package.json`) so Turborepo can manage it; it is added
to root workspaces. The Python contract suite has no `package.json` (Python ecosystem) and
is not a Turborepo workspace member — it is invoked directly by Make.

## Complexity Tracking

No constitution violations requiring justification in this feature (all violations are being
remediated, not introduced).

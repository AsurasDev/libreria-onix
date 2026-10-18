<!--
SYNC IMPACT REPORT
==================
Version change: 3.0.1 → 3.0.2
Last amended: 2026-06-25
Modified principles:
  - §XI: Retitled "Tests: e2e con Playwright (storefront) + contrato en Python (backend)".
    E2E tests: Python → Playwright (TypeScript/Node.js) in apps/test/e2e/.
    Contract tests: Python, unchanged, in apps/test/contract/.
    Added directory layout diagram to the principle body.
    Rationale: Playwright is the canonical browser automation tool for Next.js storefronts;
    it runs in the same Node.js/TypeScript runtime as the app, eliminating toolchain friction.
Added sections: none
Removed sections: none
Templates requiring updates:
  ✅ .specify/templates/plan-template.md — Constitution Check is dynamically derived; no change needed
  ✅ .specify/templates/spec-template.md — no structural changes required
  ✅ .specify/templates/tasks-template.md — generic placeholders; no changes required
Follow-up TODOs:
  - Create apps/test/e2e/ with Playwright project (playwright.config.ts, package.json, tests/).
  - Create apps/test/contract/ with Python contract suite (requirements.txt, tests/).
  - Add make test:e2e and make test:contract targets to Makefile.
  - Update NEXT_PUBLIC_MEDUSA_BACKEND_URL to point to Railway URL after first deploy.
  - Audit Makefile for hardcoded ports; introduce PORT/BACKEND_PORT/STOREFRONT_PORT params.
-->

# Librería Medusa Constitution

## Core Principles

### I. Design Fidelity & Literaria Module (NON-NEGOTIABLE)

Every visual feature MUST match the approved design handoff pixel-for-pixel before merge.
The canonical design source is the Claude Design handoff bundle for the `Librería` project:

> https://api.anthropic.com/v1/design/h/aLddvGTWqkBXhdWyG45GQw

When implementing or verifying visual work, fetch this bundle (gzip tarball), read its
`README.md`, and consult the chat transcripts in `librer-a/chats/` for design intent. The
HTML/CSS/JSX prototypes under `librer-a/project/` are the pixel reference; recreate their
visual output in the storefront stack — do not copy prototype internals verbatim.

The `apps/storefront/src/modules/literaria/` directory is the canonical UI layer: all
storefront pages MUST render through Literaria templates (Shell, Nav, Footer, Hero, etc.).
The Tweaks system MUST remain the single source of design tokens — palette, typography pair,
hero logo variant, density, and animation level are ALL injected as CSS custom properties
from `TweaksPanel` / `tweaks.css`. No hardcoded colour or font value is acceptable outside
the Tweaks token set.

**Rationale**: The Literaria brand is the primary differentiator for this bookstore; visual
drift erodes the brand and breaks the customer experience.

### II. Type Safety

All code MUST be written in TypeScript with strict mode enabled. The build MUST pass
`tsc --noEmit` with zero errors on both `apps/backend` and `apps/storefront` before any
branch can be merged. Type assertions (`as`, `!`) MUST be justified with a comment.

**Rationale**: TypeScript errors prevent runtime regressions in commerce-critical paths
(cart, checkout, orders).

### III. Monorepo Architecture

The workspace MUST remain a Turborepo monorepo with exactly two apps: `apps/backend`
(Medusa v2) and `apps/storefront` (Next.js). Shared logic that spans both apps MUST live
in a `packages/` workspace entry, never duplicated. Each app is independently deployable.
The root `package.json` uses npm workspaces; `pnpm` is NOT used at the root level (npm ≥ 11).

**Rationale**: Clear separation of concerns enables independent scaling and deployment.

### IV. Commerce-First Data Model

All product, order, customer, and inventory entities MUST be modelled as Medusa v2 commerce
modules. The book/author domain follows this mapping:

- **Book** → Medusa Product (`handle`, `metadata.author`, `metadata.publisher`,
  `metadata.year`, `metadata.isbn`, etc.)
- **Author** → Medusa Product Category (`handle` = author slug, `thumbnail` for author
  image, `metadata.country`, `metadata.born`, `metadata.died`, `metadata.bio`)
- **Book ↔ Author link** → product assigned to author's category

Custom domain objects MUST extend or relate to Medusa primitives. Direct database access
outside Medusa module APIs (JS SDK or server actions via `@medusajs/js-sdk`) is forbidden.
Seed and migration scripts live in `apps/backend/src/migration-scripts/`.

**Rationale**: Deviating from Medusa's data model breaks the admin dashboard, multi-region
support, and deployment compatibility.

### V. Simplicity & YAGNI

Features MUST be implemented to satisfy the current specification only. Abstractions,
generics, and configuration hooks not required by an active spec are forbidden. Three
similar lines are preferable to a premature helper. Complexity MUST be justified against
the alternatives table in the implementation plan.

**Rationale**: This is a focused DTC bookstore, not a platform. Speculative architecture
increases maintenance cost without proportional customer value.

### VI. Railway — Primary Deployment Target

All services MUST be deployed to Railway. Deployments are managed exclusively through
the Railway MCP server (`mcp__railway__*` tools). Key operations:

```
mcp__railway__deploy          — deploy from current project
mcp__railway__list_services   — inspect running services
mcp__railway__set_variables   — set environment variables
mcp__railway__get_logs        — stream logs
mcp__railway__environment_status — check deployment health
```

Environment variables MUST be set via `mcp__railway__set_variables` before deployment.
Secrets MUST never be committed to the repository. After each backend deployment, update
`NEXT_PUBLIC_MEDUSA_BACKEND_URL` in the storefront Railway service to the live backend URL.

**Rationale**: Railway provides managed infrastructure with first-class Docker support,
environment variable management, and MCP integration that enables programmatic deployments
directly from the coding agent.

### VII. Data Resilience — Graceful Fallback

All Medusa API calls in the storefront MUST implement graceful fallback to local static
data when the backend is unavailable. The pattern is:

```ts
try {
  const data = await fetchFromMedusa(...)
  if (data.length > 0) return data
} catch {
  console.warn("Medusa unavailable, using local fallback")
}
return LOCAL_STATIC_DATA
```

This applies to: author lists, book lists, and any catalogue data. Commerce-critical paths
(cart, checkout, payment) MUST NOT use fallbacks — they MUST fail loudly with user-visible
errors.

**Rationale**: The storefront must remain browsable even during backend maintenance windows
or local development without a running backend.

### VIII. Docker — Herramienta Local, No Orquestador

Docker CLI MAY be used to run infrastructure dependencies locally (e.g., a PostgreSQL
container for local development or CI). The following are FORBIDDEN in this repository:

- `docker-compose.yml` / `compose.yml` / `docker-compose.*.yml` files
- Any `docker compose` or `docker-compose` command as part of the development, testing,
  or deployment workflow

Services are deployed to Railway (§ VI) — never as self-managed Docker containers in
production. When a local database or cache is required, use bare `docker run` commands
invoked through Makefile targets (`make postgres`, `make redis`).

**Rationale**: docker-compose adds an orchestration layer that duplicates Turborepo's
responsibility and creates environment drift. Bare `docker run` via Make keeps setup
minimal, auditable, and free of Compose-specific syntax.

### IX. Makefile como único punto de entrada

Todo script, build, tarea, servicio y acción del ciclo de vida del proyecto DEBE invocarse
a través de `make`. Están prohibidas las llamadas directas a runtimes (`node`, `npm run`,
`npx`), gestores de paquetes, o scripts de shell desde fuera del Makefile en contextos de
automatización o CI. El `Makefile` es el contrato entre el desarrollador y el proyecto.

Targets mínimos requeridos: `help`, `install`, `dev`, `backend`, `storefront`, `build`,
`seed`, `postgres`, `redis`, `services`, `stop`.

**Rationale**: Un único entry point garantiza que cualquier miembro del equipo o agente
pueda operar el proyecto sin conocer los detalles internos de cada herramienta.

### X. `.env` para toda configuración

Todo valor configurable (URLs, credenciales, puertos, flags de entorno) DEBE leerse de
archivos `.env`. Están prohibidos los valores hardcodeados en el código fuente. Cada app
DEBE tener un `.env.template` (o `.env.example`) commiteado al repo con las claves
documentadas pero sin valores secretos. El `.env` real está en `.gitignore`.

**Rationale**: Separar configuración de código previene fugas de credenciales y facilita
desplegar el mismo código en múltiples entornos sin modificar fuente.

### XI. Tests: e2e con Playwright (storefront) + contrato en Python (backend)

El storefront DEBE tener tests end-to-end escritos con **Playwright** (TypeScript). El
backend DEBE tener tests de contrato escritos en **Python**. Ambas suites se invocan con
targets de Makefile (`make test`, `make test:e2e`, `make test:contract`).

Ambas suites viven en `apps/test/`, al mismo nivel que `apps/backend` y `apps/storefront`,
dentro del workspace de Turborepo:

```
apps/test/
├── e2e/                  # Playwright — tests de storefront (TypeScript)
│   ├── playwright.config.ts
│   ├── package.json
│   └── tests/
└── contract/             # Python — tests de contrato del backend
    ├── requirements.txt
    └── tests/
```

Los tests de TypeScript existentes (Jest) son complementarios y se conservan, pero no
son suficientes para cumplir este principio.

**Rationale**: Playwright es el framework canónico para e2e en proyectos Next.js; ofrece
auto-waiting, snapshots visuales y soporte nativo para TypeScript sin añadir un runtime
adicional. Python se conserva para los tests de contrato de API porque es independiente
del lenguaje de implementación del backend.

### XII. Puertos como parámetros de Make

Todos los puertos de servicio DEBEN ser configurables como parámetros de Makefile
(e.g., `make backend PORT=9001`) para evitar conflictos cuando se corren múltiples
proyectos simultáneamente. Los defaults se definen en el Makefile; nunca se hardcodean
en comandos `docker run` o en el código fuente.

Defaults actuales: backend `9000`, storefront `8000`, postgres `5432`, redis `6379`.

**Rationale**: Portabilidad entre entornos de desarrollo; elimina conflictos de puerto
sin necesidad de editar código.

### XIII. GitHub via `gh` CLI

Todas las operaciones de GitHub (crear repositorios, abrir PRs, gestionar issues, revisar,
mergear) DEBEN realizarse con la `gh` CLI. Están prohibidas las operaciones desde la
interfaz web de GitHub o mediante comandos `git remote` para operaciones que `gh` cubre.

Comandos canónicos: `gh repo create`, `gh pr create`, `gh pr merge --squash --delete-branch`,
`gh issue create`, `gh issue list`, `gh issue close`.

**Rationale**: La `gh` CLI es auditable, scriptable y reproducible; la UI web no deja
rastro en el historial del agente ni en los logs del proyecto.

### XIV. Branch por feature

Toda unidad de trabajo vive en su propia rama creada con `gh` o la extensión git de
spec-kit. Los nombres siguen el patrón `<número>-<descripción-corta>`
(e.g., `001-user-auth`, `009-pixel-perfect-sync`). `main` es siempre deployable; los
commits directos a `main` están prohibidos. Las ramas se mergean exclusivamente via PR.

**Rationale**: Aísla el trabajo en progreso, facilita revisiones y mantiene `main`
siempre en estado desplegable.

### XV. PRs como puerta de integración

Todo merge a `main` DEBE hacerse a través de un Pull Request abierto con `gh pr create`.
La descripción del PR DEBE referenciar el issue relacionado (`Closes #n`). Se prefiere
squash-merge para mantener un historial lineal. La rama se borra tras el merge con
`gh pr merge --squash --delete-branch`.

**Rationale**: Los PRs son el punto de revisión y validación; impiden que código no
revisado llegue a `main`.

### XVI. Issues para toda unidad de trabajo

Cualquier feature, bug o tarea DEBE estar registrado como GitHub Issue antes de comenzar
el trabajo. Los issues se abren con `gh issue create`. Se cierran automáticamente
referenciando `Closes #<n>` en la descripción del PR. Nunca se abre una rama sin un
issue vinculado.

**Rationale**: El backlog de issues es la fuente de verdad del trabajo pendiente; permite
rastrear qué se hizo, cuándo y por qué.

## Technology Stack

- **Runtime**: Node.js ≥ 20
- **Package manager**: npm ≥ 11 (workspace protocol at root)
- **Monorepo**: Turborepo 2.x
- **Backend**: Medusa v2 (`@medusajs/medusa` 2.15.x), PostgreSQL 15+, Redis 7+
- **Storefront**: Next.js 15+ (App Router), React 19, TypeScript strict
- **Styling**: Tailwind CSS 3; design tokens injected as CSS custom properties via Tweaks system
- **UI primitives**: Radix UI (`@radix-ui/react-accordion`), Headless UI
- **Payment**: Stripe (`@stripe/react-stripe-js`, `@stripe/stripe-js`)
- **Authentication**: Email/password + Google OAuth (via `@medusajs/medusa/auth-google`)
- **Deployment**: Railway via `mcp__railway__*` MCP tools (§ VI)
- **Local infrastructure**: Docker CLI only — `make postgres`, `make redis`; docker-compose is FORBIDDEN (§ VIII)
- **Testing**: Playwright e2e in `apps/test/e2e/` + Python contract in `apps/test/contract/` (§ XI); Jest for backend unit/integration
- **Seed/migrations**: scripts in `apps/backend/src/migration-scripts/`
- **CI/CD entry point**: `make` (§ IX)

No dependency may be added to `apps/storefront` or `apps/backend` without an explicit
requirement in the feature specification.

## Data Domain Model

The bookstore maps Spanish-language literary catalogue concepts to Medusa primitives:

| Domain concept | Medusa primitive | Key metadata fields |
|---|---|---|
| Book | Product | `author`, `authorSlug`, `publisher`, `year`, `country`, `pages`, `isbn`, `format`, `language` |
| Author | Product Category | `country`, `born`, `died`, `bio`; `thumbnail` (author image) |
| Book→Author | Product in Category | category `handle` = author slug |
| Genre/Category | Product Category | standard Medusa categories |

Authors serve as both catalogue navigators (author pages at `/autor/[slug]`) and Medusa
product categories, enabling native image association via the category `thumbnail` field.
All data functions in `src/modules/literaria/lib/data.ts` follow the Resilience principle
(§ VII) with local fallback to `src/modules/literaria/data/books.ts`.

## Development Workflow

1. Every feature starts from a `/speckit-specify` spec with acceptance scenarios.
2. Open a GitHub Issue with `gh issue create` before starting any work (§ XVI).
3. Implementation MUST NOT begin until the spec is approved.
4. Branch names follow the pattern `###-kebab-feature-name` created by `/speckit-git-feature` (§ XIV).
5. Each task in `tasks.md` is committed individually; commits reference the task ID.
6. The storefront MUST be visually verified in a browser (dev server) before marking a
   UI task complete. TypeScript build success alone is insufficient.
7. PRs are opened with `gh pr create` and merged with `gh pr merge --squash --delete-branch` (§ XV).
8. Before deploying to Railway, run `npm run build` locally to confirm the build passes.
9. Deployments use `mcp__railway__deploy`; update `NEXT_PUBLIC_MEDUSA_BACKEND_URL` in the
   storefront Railway service after each backend deployment (§ VI).
10. Local PostgreSQL and Redis run via `make postgres` / `make redis` (bare Docker CLI) — never via
    docker-compose (§ VIII).

## Governance

This constitution supersedes all other project conventions. Amendments require:
1. A written rationale explaining what changed and why.
2. An updated version number (MAJOR for principle removal/redefinition, MINOR for new
   principle or section, PATCH for clarifications).
3. A propagation check of all `.specify/templates/` files for outdated references.

All PR reviews MUST verify compliance with Type Safety (§ II) and Design Fidelity (§ I)
gates. Complexity violations not recorded in the Complexity Tracking table of `plan.md`
are grounds for rejection.

Runtime development guidance: `CLAUDE.md` (project root).

**Version**: 3.0.2 | **Ratified**: 2026-06-04 | **Last Amended**: 2026-06-25

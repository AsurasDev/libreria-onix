# Tasks: Store Metadata Texts

**Input**: Design documents from `specs/005-store-metadata-texts/`

**Prerequisites**: plan.md ✅ · spec.md ✅ · research.md ✅ · data-model.md ✅ · contracts/store-api.md ✅ · quickstart.md ✅

**Tests**: Manual validation per quickstart.md — no automated test suite (spec specifies "validación manual en dev + build TypeScript sin errores").

**Organization**: Tasks grouped by user story for independent implementation and testing of each story.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies between marked tasks)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Exact file paths included in every task description

---

## Phase 1: Setup

**Purpose**: Locate exact hardcoded string positions before modifying templates

- [X] T001 Audit exact line positions of the 9 hardcoded strings to be replaced in `frontends/literaria/src/modules/literaria/templates/home/Hero.tsx`, `Manifesto.tsx`, and `Newsletter.tsx`

**Checkpoint**: Know exactly which lines to change in each template before writing any code

---

## Phase 2: Foundational (Blocking Prerequisite)

**Purpose**: Create the `store-texts.ts` module — all user story phases depend on this interface being defined

**⚠️ CRITICAL**: No user story work can begin until this phase is complete (templates must import `StoreTexts` from this module)

- [X] T002 Create `frontends/literaria/src/modules/literaria/data/store-texts.ts` with the `StoreTexts` interface (9 fields, all `string`) and the `DEFAULT_TEXTS` constant (all 9 values matching current hardcoded strings in Hero, Manifesto, Newsletter)
- [X] T003 Implement `getStoreTexts(): Promise<StoreTexts>` in `frontends/literaria/src/modules/literaria/data/store-texts.ts` — `GET /store?fields=+metadata` with `cache: 'force-cache'`; cast `metadata` as `Record<string, unknown>` (Medusa SDK types it as `unknown` — comment required per Constitution §II); extract `ui_texts`; merge with empty/null guard: for each key in `DEFAULT_TEXTS`, use `ui_texts[key] || DEFAULT_TEXTS[key]` so empty strings `""` and `null` fall back to the default (not just missing keys); `catch` → `console.warn` + return `DEFAULT_TEXTS`

**Checkpoint**: Foundation ready — `StoreTexts` interface is importable and `getStoreTexts()` is callable

---

## Phase 3: User Story 1 — Editar textos desde el admin y verlos en producción tras redeploy (Priority: P1) 🎯 MVP

**Goal**: Wires `getStoreTexts()` into the home page and replaces all 9 hardcoded strings in Hero, Manifesto, and Newsletter with dynamic values from Medusa store metadata

**Independent Test**: Edit one `ui_texts` field in Medusa Admin (Settings → Store → Metadata), restart dev server, verify the new text appears in the correct section of the home page at `http://localhost:8000/dk/`

### Implementation for User Story 1

- [X] T004 [P] [US1] Refactor `frontends/literaria/src/modules/literaria/templates/home/Hero.tsx` to accept `texts: StoreTexts` prop (import from `../../data/store-texts`) and replace all 6 hardcoded hero strings with `texts.hero_location`, `texts.hero_tagline`, `texts.hero_season`, `texts.hero_subtitle`, `texts.hero_shipping`, `texts.hero_pickup`
- [X] T005 [P] [US1] Refactor `frontends/literaria/src/modules/literaria/templates/home/Manifesto.tsx` to accept `text: string` prop and replace the hardcoded manifesto paragraph with `{text}`
- [X] T006 [P] [US1] Refactor `frontends/literaria/src/modules/literaria/templates/home/Newsletter.tsx` to accept `heading: string` and `note: string` props and replace the 2 hardcoded strings with `{heading}` and `{note}`
- [X] T007 [US1] Update `frontends/literaria/src/app/[countryCode]/(main)/page.tsx` to call `await getStoreTexts()` (import from `@/modules/literaria/data/store-texts`) and pass `texts={texts}` to `<Hero>`, `text={texts.manifesto_text}` to `<Manifesto>`, and `heading={texts.newsletter_heading} note={texts.newsletter_note}` to `<Newsletter>`

**Checkpoint**: Home page renders all 9 texts dynamically from Medusa metadata; `getStoreTexts()` is the single fetch point

---

## Phase 4: User Story 2 — Fallback a textos por defecto si la metadata no está disponible (Priority: P2)

**Goal**: Validates that the build never fails when Medusa backend is unreachable and that partial metadata is merged correctly with `DEFAULT_TEXTS`

**Independent Test**: Stop the Medusa backend, restart the Next.js dev server, confirm: (1) server starts without errors, (2) home page renders `DEFAULT_TEXTS` values, (3) build logs show the `console.warn` from `getStoreTexts()`

### Implementation for User Story 2

- [X] T008 [US2] Run quickstart.md **Scenario 3** (Fallback when backend unavailable): stop backend → restart dev server → verify home page renders `DEFAULT_TEXTS.hero_season` ("Vol. 07 — Otoño 2026") and build logs emit the `console.warn` — fix `getStoreTexts()` if the warning is missing or build throws
- [ ] T009 [US2] Run quickstart.md **Scenario 2** (partial metadata merge): set only `ui_texts.hero_season` to `"Vol. TEST — Verificación 2026"` in Medusa Admin → restart dev server → verify hero shows the overridden value AND all other fields show `DEFAULT_TEXTS` values (not empty or undefined)

**Checkpoint**: US1 and US2 both work independently; build never fails regardless of backend availability

---

## Phase 5: User Story 3 — Organización de textos por secciones en la metadata (Priority: P3)

**Goal**: Ensures each metadata key is self-documenting so an admin can identify exactly which field maps to which UI section without reading the source code

**Independent Test**: Set `ui_texts.hero_location`, `ui_texts.manifesto_text`, and `ui_texts.newsletter_heading` to distinct sentinel values in Medusa Admin; restart dev server; verify each sentinel value appears in its corresponding section (Hero top line, Manifesto paragraph, Newsletter heading) — not in any other section

### Implementation for User Story 3

- [X] T010 [P] [US3] Add inline JSDoc comment to each field in the `StoreTexts` interface in `frontends/literaria/src/modules/literaria/data/store-texts.ts` documenting: its admin metadata key path (e.g. `ui_texts.hero_location`), the site section it appears in, and example value
- [ ] T011 [US3] Run quickstart.md **Scenario 2** end-to-end for all 9 fields: configure each in Medusa Admin, restart dev server, confirm each field renders in its correct UI section — document any mismatch as a bug

**Checkpoint**: All 9 fields are independently addressable by an admin; naming convention (`{section}_{field}`) is consistently documented and verified

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: TypeScript integrity, content security, and static generation verification

- [X] T012 [P] Run `cd frontends/literaria && npx tsc --noEmit` and fix any TypeScript errors introduced by the prop changes in Hero, Manifesto, Newsletter, and page.tsx
- [X] T013 [P] Verify FR-004 (content escaping): confirm Hero, Manifesto, and Newsletter render `texts.*` values as React JSX text nodes — no `dangerouslySetInnerHTML` usage — so React's built-in escaping protects against injected HTML
- [X] T014 Run quickstart.md **Scenario 4** (full build): `cd frontends/literaria && npx next build` with backend running and `ui_texts` configured — confirm build completes, home page is listed as static (`○`), and `.next/server/app/dk/page.html` contains the configured text value
- [ ] T015 Run quickstart.md **Scenario 1** (no runtime requests): load home page in browser with DevTools → Network tab → confirm zero requests to `/store` after initial page load

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Phase 1 — BLOCKS all user stories
- **User Stories (Phases 3–5)**: All depend on Phase 2 completion
  - US1 (Phase 3) must complete before US2 (Phase 4) and US3 (Phase 5) are meaningfully testable
  - US2 and US3 can proceed in parallel once US1 is done
- **Polish (Phase 6)**: Depends on all user story phases being complete

### User Story Dependencies

- **US1 (P1)**: Starts after Phase 2 — no dependency on US2 or US3
- **US2 (P2)**: Starts after Phase 3 (US1 must be wired before resilience can be tested end-to-end)
- **US3 (P3)**: Starts after Phase 3 (US1 must render texts before section mapping can be verified)

### Within Each Phase

- T002 before T003 (interface must exist before the function is typed)
- T004, T005, T006 are parallel (different files, no intra-task dependency)
- T007 depends on T004–T006 (page.tsx must type-check against updated component signatures)
- T012 and T013 are parallel (independent checks)
- T014 depends on T012 and T013 (build should be clean before running)
- T015 depends on T014 (static build must exist first)

---

## Parallel Example: User Story 1

```bash
# All three template updates can launch simultaneously:
Task T004: Refactor Hero.tsx — frontends/literaria/src/modules/literaria/templates/home/Hero.tsx
Task T005: Refactor Manifesto.tsx — frontends/literaria/src/modules/literaria/templates/home/Manifesto.tsx
Task T006: Refactor Newsletter.tsx — frontends/literaria/src/modules/literaria/templates/home/Newsletter.tsx

# Then, once all three templates accept the new props:
Task T007: Update page.tsx — frontends/literaria/src/app/[countryCode]/(main)/page.tsx
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001)
2. Complete Phase 2: Foundational (T002, T003) — **CRITICAL GATE**
3. Complete Phase 3: User Story 1 (T004–T007)
4. **STOP and VALIDATE**: Edit a text in Medusa Admin → restart dev server → verify new text appears in browser
5. Run `tsc --noEmit` (T012) to confirm zero TypeScript errors

### Incremental Delivery

1. Phases 1+2 → Foundation ready (store-texts.ts created)
2. Phase 3 → US1 complete → texts editable from admin **[MVP milestone]**
3. Phase 4 → US2 complete → build is resilient without backend
4. Phase 5 → US3 complete → admin documentation and naming verified
5. Phase 6 → Polish → TypeScript clean, build static, no runtime requests

### Scope Boundaries (per constitution Principle V — YAGNI)

Fields NOT included in this iteration (out of scope):
- Headings on internal pages (autor/page.tsx, editorial/page.tsx)
- Checkout/cart texts (bolsa/page.tsx)
- SEO metadata / layout.tsx
- Navigation texts (nav/index.tsx)

---

## Notes

- `[P]` tasks target different files and have no dependency on each other within their phase
- Each user story phase is independently testable via quickstart.md scenarios
- No new npm packages — Zero dependency additions (Principle V)
- No changes to `backend` — storefront-only feature
- TypeScript strict mode: all new types must be non-nullable (all `StoreTexts` fields are `string`, never `undefined`)
- Constitution compliance verified in plan.md: all 7 principles pass

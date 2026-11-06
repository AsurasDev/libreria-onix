# Tasks: Fix Storefront Bugs

**Input**: Design documents from `specs/001-fix-storefront-bugs/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, quickstart.md ✅

**Tests**: Not requested — validation is via browser quickstart scenarios in `quickstart.md`.

**Organization**: Tasks are grouped by user story, ordered by priority (P1 → P4), to enable independent implementation and testing of each story.

---

## Phase 1: Setup

**Purpose**: Confirm baseline is clean before modifying files.

- [X] T001 Verify TypeScript compiles with zero errors: `cd frontends/literaria && npx tsc --noEmit`

---

## Phase 2: Foundational — Book Type & Adapter (blocks US1 and US5)

**Purpose**: The `Book` type and adapter changes are shared prerequisites for the cart fix (US1) and description improvements (US5). Must complete before either story begins.

**⚠️ CRITICAL**: US1 (add-to-cart) and US5 (book descriptions) cannot be implemented until this phase is complete.

- [X] T002 [P] Add `variantId?: string` and `description?: string` fields to the `Book` type in `frontends/literaria/src/modules/literaria/data/books.ts`
- [X] T003 [P] Populate `variantId` (from `variant?.id`) and `description` (from `p.description ?? undefined`) in `productToBook` in `frontends/literaria/src/modules/literaria/lib/book-adapter.ts`

**Checkpoint**: `Book` type has `variantId` and `description`; adapter populates them from Medusa data.

---

## Phase 3: User Story 1 — Cart Works End-to-End (Priority: P1) 🎯 MVP

**Goal**: Clicking "Añadir" on any book PDP creates or reuses a Medusa cart and adds the book. Failure shows a Spanish error; static fallback books (no variantId) disable the button.

**Independent Test**: Navigate to `/co/producto/pedro-paramo`, click "Añadir — $48.000", verify `_medusa_cart_id` cookie appears and cart counter updates.

- [X] T004 [US1] Rewrite `frontends/literaria/src/modules/literaria/templates/pdp/AddToCart.tsx`: add `countryCode: string` prop; call `addToCart` from `@lib/data/cart` via a server action wrapper or form action; disable button when `!book.variantId`; show Spanish error "No se pudo añadir el libro. Intenta de nuevo." on failure; keep the existing quantity +/– UI
- [X] T005 [US1] Update `frontends/literaria/src/app/[countryCode]/(main)/producto/[slug]/page.tsx`: pass `countryCode={countryCode}` to `<AddToCart book={book} countryCode={countryCode} />`

**Checkpoint**: Add-to-cart flow is functional end-to-end; cart cookie is set; errors surface in Spanish.

---

## Phase 4: User Story 2 — Navigation Links Point to Listing Pages (Priority: P2)

**Goal**: CATÁLOGO, AUTORES, EDITORIALES, and NOVEDADES all lead to listing pages, not hardcoded single items.

**Independent Test**: Click each of the four links; verify each lands on a page showing multiple items without a 404.

- [X] T006 [P] [US2] Update `frontends/literaria/src/modules/literaria/components/Nav.tsx`: change Catálogo href to `/${cc}/store`, Autores href to `/${cc}/autor`, Editoriales href to `/${cc}/editorial`
- [X] T007 [P] [US2] Update `frontends/literaria/src/modules/literaria/components/Footer.tsx`: change "Catálogo" link href from `/${cc}/coleccion/ficcion` to `/${cc}/store`
- [X] T008 [US2] Create `frontends/literaria/src/app/[countryCode]/(main)/autor/page.tsx`: server component that calls `getAllAuthors()`, renders an alphabetically sorted list of author links (`/${cc}/autor/${a.slug}`) using Literaria CSS classes (`page-autores`, `autores-grid` or similar structural class from Shell)
- [X] T009 [US2] Create `frontends/literaria/src/app/[countryCode]/(main)/editorial/page.tsx`: server component that imports `PUBLISHERS` from `@modules/literaria/data/books`, renders a sorted list of publisher links (`/${cc}/editorial/${p.slug}`) using matching Literaria CSS classes

**Checkpoint**: All four nav links work; authors listing page and publishers listing page exist.

---

## Phase 5: User Story 3 — Checkout Branding and Spanish (Priority: P2)

**Goal**: Checkout header shows "Librería Medusa" and all text is in Spanish.

**Independent Test**: Add a book to cart, proceed to checkout; the nav bar shows "Librería Medusa" and "Volver al carrito"; no English strings visible.

- [X] T010 [US3] Update `frontends/literaria/src/app/[countryCode]/(checkout)/layout.tsx`: replace "Medusa Store" → "Librería Medusa" in the `data-testid="store-link"` link; replace "Back to shopping cart" → "Volver al carrito"; replace "Back" → "Volver"

**Checkpoint**: Checkout page contains zero instances of "MEDUSA STORE" or "Back to".

---

## Phase 6: User Story 4 — Pagination Works on Listing Pages (Priority: P3)

**Goal**: Category/collection listing pages show the correct page count and clicking a page button changes the URL and displayed books.

**Independent Test**: Navigate to `/co/coleccion/ficcion`; verify pagination shows > 1 page; click page 2; URL updates to `?page=2` and different books appear.

- [X] T011 [US4] Update `frontends/literaria/src/app/[countryCode]/(main)/coleccion/[slug]/page.tsx`: accept `searchParams: Promise<{ page?: string }>` param; compute `PAGE_SIZE = 24`, `currentPage = parseInt(searchParams.page ?? "1", 10)`, `totalPages = Math.max(1, Math.ceil(books.length / PAGE_SIZE))`; slice books as `books.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)` before passing to `CollectionView`; pass `currentPage` and `totalPages` as new props
- [X] T012 [US4] Update `frontends/literaria/src/modules/literaria/templates/collection/CollectionView.tsx`: add `currentPage: number` and `totalPages: number` to Props; import `Pagination` from `@modules/store/components/pagination`; replace the hardcoded `<div className="col-pager">` block with `<Pagination page={currentPage} totalPages={totalPages} data-testid="collection-pagination" />`

**Checkpoint**: Pagination renders correctly; clicking page 2 changes URL and shows a different set of books.

---

## Phase 7: User Story 5 — Content Accuracy Across Catalogue Pages (Priority: P3)

**Goal**: Tile counts, breadcrumbs, search headers, author stats, and book descriptions all reflect real data.

**Independent Test**: Verify each sub-scenario from quickstart.md US5 scenarios A–E.

- [X] T013 [P] [US5] Fix PDP breadcrumb in `frontends/literaria/src/app/[countryCode]/(main)/producto/[slug]/page.tsx`: change the collection breadcrumb link from `href={/${countryCode}/coleccion/${book.collection}}` to `href={/${countryCode}/coleccion/${slugify(book.genre)}}`; `slugify` is already imported from `@modules/literaria/lib/util`
- [X] T014 [P] [US5] Expand `frontends/literaria/src/modules/literaria/data/synopses.ts`: add real synopses for the 15 books that currently fall through to `DEFAULT_SYN` (rayuela, ficciones, los-detectives-salvajes, distancia-de-rescate, temporada-de-huracanes, poeta-chileno, antologia-poetica-fuertes, el-laberinto-de-la-soledad, los-recuerdos-del-porvenir, casas-vacias, la-perra, el-ruido-de-las-cosas-al-caer, trilogia-de-la-guerra, crematorio, antagonia, poesia-reunida-pizarnik, cronicas-de-la-india, no-derrames-tus-lagrimas); update `DEFAULT_SYN` to "Consulta disponibilidad y detalles en tienda o escríbenos."
- [X] T015 [US5] Update `frontends/literaria/src/app/[countryCode]/(main)/producto/[slug]/page.tsx`: prefer `book.description` over `SYNOPSES[book.slug]` when non-empty — change `const synopsis = SYNOPSES[book.slug] || DEFAULT_SYN` to `const synopsis = book.description || SYNOPSES[book.slug] || DEFAULT_SYN`
- [X] T016 [P] [US5] Update `frontends/literaria/src/modules/literaria/templates/search/SearchView.tsx`: change the eyebrow stats span to only appear when `!term` (catalog overview state); when `term` is active the eyebrow span is hidden (the `bus-summary` section already shows query-specific counts)
- [X] T017 [US5] Update `frontends/literaria/src/app/[countryCode]/(main)/autor/[slug]/page.tsx`: in the `profile-stats` section, change the "Páginas en total" cell label to "Páginas de lectura" and wrap the value with a conditional: show the number only when `> 0`, otherwise show `"—"`
- [X] T018 [US5] Update `frontends/literaria/src/modules/literaria/templates/home/Collections.tsx` to accept `liveCounts?: Record<string, number>` prop and use it: `c.liveCounts?.[c.slug] ?? c.count`; update the home page at `frontends/literaria/src/app/[countryCode]/(main)/page.tsx` to fetch all books, compute per-collection counts `Object.fromEntries(COLLECTIONS.map(c => [c.slug, books.filter(b => b.collection === c.slug).length]))`, and pass as `liveCounts` to the `<Collections>` component

**Checkpoint**: Homepage tile counts match Medusa data; breadcrumb on Mandíbula goes to the correct genre collection; search results show query-specific counts; author "Páginas de lectura" is non-zero (or "—"); books show real synopses.

---

## Phase 8: User Story 6 — Literaria Branding and Spanish on All Pages (Priority: P3)

**Goal**: 404 page and account/login page are in Spanish with Literaria styling.

**Independent Test**: Navigate to a non-existent URL and `/co/account`; verify Spanish text and Literaria nav/footer visible.

- [X] T019 [P] [US6] Translate `frontends/literaria/src/modules/account/components/login/index.tsx`: "Welcome back" → "Bienvenido de vuelta", "Sign in to access an enhanced shopping experience." → "Inicia sesión para disfrutar de una experiencia de compra personalizada.", label "Email" → "Correo electrónico", label "Password" → "Contraseña", button "Sign in" → "Iniciar sesión", "Not a member?" → "¿Aún no tienes cuenta?", "Join us" → "Regístrate"
- [X] T020 [P] [US6] Translate `frontends/literaria/src/modules/account/components/register/index.tsx`: find and translate all English-language strings (headings, labels, button text, helper text) to Spanish
- [X] T021 [P] [US6] Update `frontends/literaria/src/app/[countryCode]/(main)/account/@login/page.tsx` metadata: `title: "Iniciar sesión"`, `description: "Inicia sesión en tu cuenta de Librería Medusa."`
- [X] T022 [US6] Update `frontends/literaria/src/app/[countryCode]/(main)/not-found.tsx`: replace `<h1>Page not found</h1>` with `<h1>Página no encontrada</h1>`; replace body text with "La página que buscas no existe."; replace "Go to frontpage" link text with "Volver al inicio"; update metadata `title: "404 — Página no encontrada"`, `description: "Esta página no existe."`
- [X] T023 [US6] Update `frontends/literaria/src/app/not-found.tsx`: same translations as T022 for the root 404 (title, h1, body, link text)

**Checkpoint**: Both 404 pages show Spanish text; account login page is fully in Spanish.

---

## Phase 9: User Story 7 — Polish (Priority: P4)

**Goal**: Typo "Probá con" → "Prueba con" fixed; stale localStorage keys removed on mount.

**Independent Test**: Search page shows "Prueba con"; DevTools LocalStorage shows no deprecated Tweaks keys after page load.

- [X] T024 [P] [US7] Fix typo in `frontends/literaria/src/modules/literaria/templates/search/SearchView.tsx`: change `Probá con` → `Prueba con`
- [X] T025 [P] [US7] Add stale key cleanup to `frontends/literaria/src/modules/literaria/components/TweaksPanel.tsx`: in the mount `useEffect` (the one that reads localStorage), prepend cleanup of `["literaria-tweaks", "literaria-tweaks-v1", "literaria-tweaks-v2"]` via `localStorage.removeItem(k)` inside the existing `try` block, before reading `STORAGE_KEY`

**Checkpoint**: "Prueba con" visible in SearchView; old localStorage keys removed on mount.

---

## Phase 10: Final Validation

**Purpose**: Confirm TypeScript compiles and browser scenarios from quickstart.md all pass.

- [X] T026 Run TypeScript type check: `cd frontends/literaria && npx tsc --noEmit` — must pass with zero errors
- [ ] T027 [P] Browser-validate all quickstart scenarios: US1 (cart), US2 (nav links), US3 (checkout), US4 (pagination), US5 (content accuracy), US6 (branding), US7 (typo + localStorage)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS US1 (cart) and US5 (descriptions)**
- **US1 (Phase 3)**: Depends on Foundational (needs `variantId` on `Book`)
- **US2 (Phase 4)**: No dependency on other stories — can start after Setup
- **US3 (Phase 5)**: No dependency on other stories — can start after Setup
- **US4 (Phase 6)**: No dependency on other stories — can start after Setup
- **US5 (Phase 7)**: Depends on Foundational (needs `description` on `Book`)
- **US6 (Phase 8)**: No dependency on other stories — can start after Setup
- **US7 (Phase 9)**: No dependency on other stories — can start after Setup
- **Validation (Phase 10)**: Depends on ALL phases complete

### User Story Dependencies

- **US1 (P1)**: Requires Foundational (T002, T003) first
- **US2, US3, US4, US6, US7 (P2–P4)**: Independent — can run in parallel after Phase 1
- **US5 (P3)**: Requires Foundational (T002, T003) first

### Within Each User Story

- T004 requires T002 and T003 (variantId must be on Book type)
- T005 requires T004 (AddToCart must accept countryCode prop)
- T008 and T009 can run in parallel with each other (different files)
- T011 before T012 (server component passes props to CollectionView)
- T015 requires T003 (description field on Book from adapter)
- T018 (home page liveCounts) can run after T002 (needs Book.collection field — already present)

### Parallel Opportunities

```
# After Phase 1 (T001), these can all run in parallel:
T002  Book type — variantId + description
T003  Adapter — populate new fields
T006  Nav hrefs fix
T007  Footer hrefs fix
T010  Checkout branding
T024  Typo fix
T025  TweaksPanel localStorage
T019  Login component translations
T020  Register component translations
T021  Login page metadata
T022  (main)/not-found translations
T023  Root not-found translations
```

---

## Implementation Strategy

### MVP (User Story 1 Only)

1. Complete T001 — Setup
2. Complete T002, T003 — Foundational
3. Complete T004, T005 — US1 (cart)
4. **STOP and VALIDATE**: Add a book to cart, confirm cookie appears
5. This alone unblocks the revenue-critical path

### Incremental Delivery

1. Foundation (T001–T003) → basis for cart and descriptions
2. US1 (T004–T005) → cart works → critical bug resolved
3. US2 + US3 in parallel (T006–T010) → navigation and checkout fixed
4. US4 (T011–T012) → pagination works
5. US5 (T013–T018) → content accuracy
6. US6 (T023 parallel group) → branding consistency
7. US7 (T024–T025) → polish
8. Validation (T026–T027) → ship

### Parallel Team Strategy

With two developers:

- **Dev A**: Foundation → US1 → US5 (sequential, share Book type changes)
- **Dev B**: US2 → US3 → US4 → US6 → US7 (all independent, file-safe)

---

## Notes

- All [P] tasks touch different files — safe to run concurrently
- No tests were requested; validation is manual via `quickstart.md`
- T008 and T009 (new listing pages) should use existing Literaria CSS variable/class patterns — no new CSS files needed
- T018 (homepage live counts) changes a server page; ensure Server Component vs Client Component boundary is respected in `Collections.tsx`
- `addToCart` in `@lib/data/cart` is a `"use server"` function — T004 must use it via a form action or `startTransition` with a thin wrapper server action, not by importing it directly into the client component

# Research: Fix Storefront Bugs

## Bug-by-Bug Root Cause Analysis

---

### Bug 1 — Add-to-Cart Silent Failure

**Root cause**: `frontends/literaria/src/modules/literaria/templates/pdp/AddToCart.tsx` only updates local React state (`setAdded(true)`) and never calls any Medusa API. The real `addToCart` server action in `frontends/literaria/src/lib/data/cart.ts` is not imported or used anywhere in the Literaria PDP flow.

**Decision**: Wire `AddToCart` to the existing `addToCart` server action. The action requires a `variantId` (the Medusa variant ID). The `productToBook` adapter in `frontends/literaria/src/modules/literaria/lib/book-adapter.ts` does read `p.variants?.[0]` but never includes `variant.id` in the returned `Book`. The `Book` type lacks a `variantId` field.

**Fix path**:
1. Add `variantId?: string` to the `Book` type in `books.ts`.
2. Update `productToBook` adapter to populate `variantId: variant?.id`.
3. Update `AddToCart.tsx` to call `addToCart({ variantId, quantity, countryCode })` via a `<form action>` or `startTransition`. Show Spanish error message on failure. Disable button when `variantId` is missing (static fallback book with no Medusa variant).

**Rationale**: Static local books have no Medusa variantId; the button should be disabled for those. Books fetched from Medusa will have variantIds and can be added to cart.

---

### Bug 2–4 — Nav Links Hardcoded

**Root cause**: `frontends/literaria/src/modules/literaria/components/Nav.tsx` hardcodes:
- Catálogo → `/${cc}/coleccion/ficcion` (single genre, not a catalog listing)
- Autores → `/${cc}/autor/monica-ojeda` (single author page)
- Editoriales → `/${cc}/editorial/anagrama` (single publisher page)

**Existing routes**: `/[countryCode]/(main)/store/page.tsx` (Medusa product listing), `/[countryCode]/(main)/autor/[slug]/page.tsx` (single author), `/[countryCode]/(main)/editorial/[slug]/page.tsx` (single publisher). There is NO index page for `/autor/` or `/editorial/`.

**Decision**:
- Catálogo → change to `/${cc}/store` (existing Medusa store listing page).
- Autores → create `frontends/literaria/src/app/[countryCode]/(main)/autor/page.tsx` listing all authors from `getAllAuthors()`.
- Editoriales → create `frontends/literaria/src/app/[countryCode]/(main)/editorial/page.tsx` listing all publishers from `PUBLISHERS` static data.
- Also fix Footer.tsx (`/${cc}/coleccion/ficcion` → `/${cc}/store`).

**Rationale**: `/store` already exists and shows all products with sorting/pagination. Creating minimal listing pages for authors and publishers is the simplest approach — they render a `<ul>` of links from existing data functions.

---

### Bug 5 — NOVEDADES Footer Link 404

**Root cause**: Footer links to `/${cc}/coleccion/nuevos`. The `nuevos` slug exists in static `COLLECTIONS` data so `findCollection("nuevos")` returns non-null. The 404 on the live site was likely caused by a Medusa API error from `listBooksByCategory("nuevos")` which is caught, but the fallback `listAllBooks` may also fail, returning `[]`. With `books.length === 0`, CollectionView renders with no books (not a 404). So the live 404 may have been a transient issue OR the collection page had an older code path.

**Decision**: The footer link `/${cc}/coleccion/nuevos` is correct. Verify static data has `nuevos`. Also rename footer link label from "Novedades" to "Novedades" (already correct). No code change needed for this specific route — the fix is confirming the route works and the footer label is consistent.

**Alternatives considered**: Redirecting NOVEDADES to `/${cc}/store?sortBy=created_at` was considered but the dedicated collection page provides better curation context.

---

### Bug 6 — Pagination Non-Functional

**Root cause**: `CollectionView.tsx` has a `<div className="col-pager">` with hardcoded page buttons (pages 1, 2, 3, `Math.max(8, ...)`) that have **no onClick handlers**. The existing `Pagination` component at `frontends/literaria/src/modules/store/components/pagination/index.tsx` correctly handles URL `?page=N` routing via `router.push`.

**Decision**: Replace the hardcoded `col-pager` with proper pagination:
1. `CollectionPage` (server component) reads `searchParams.page` and computes `PAGE_SIZE = 24`, `totalPages`.
2. Slice `books` array server-side before passing to `CollectionView`.
3. In `CollectionView`, add a `currentPage` and `totalPages` prop and render the existing `Pagination` component.

**Alternatives**: Making CollectionView a server component was rejected because it needs client-side sort/view controls.

---

### Bug 7 — Checkout Branding English/Wrong

**Root cause**: `frontends/literaria/src/app/[countryCode]/(checkout)/layout.tsx` contains:
- "Medusa Store" store link label
- "Back to shopping cart" link text
- "Back" mobile fallback text

**Decision**: Direct string replacement:
- "Medusa Store" → "Librería Medusa"
- "Back to shopping cart" → "Volver al carrito"
- "Back" → "Volver"

---

### Bug 8 — Homepage Collection Tile Counts Hardcoded

**Root cause**: `Collections.tsx` renders `c.count` from static `COLLECTIONS` data which has hardcoded values (ficcion: 184, poesia: 96, etc.). These numbers don't reflect actual Medusa product counts.

**Decision**: Compute live counts on the server. The home page already calls data functions. Update the home `page.tsx` (or a wrapper) to fetch all books, compute per-collection counts, and pass an override map to `Collections`. `Collections` merges the override map with the static fallback.

**Complexity**: `Collections.tsx` is a pure client component. The simplest fix is to convert it to accept a `liveCounts?: Record<string, number>` prop and merge with static counts. The parent server page fetches live counts once.

---

### Bug 9 — Breadcrumb Wrong Collection

**Root cause**: `producto/[slug]/page.tsx` breadcrumb uses `book.collection` for the href: `/${countryCode}/coleccion/${book.collection}`. The `productToBook` adapter maps `collection: str(meta.collection_slug, "ficcion")`. When a book doesn't have `meta.collection_slug` in Medusa, it defaults to `"ficcion"`. So breadcrumb for Mandíbula (collection: "nuevos" in static data) might link to `/coleccion/ficcion`.

**Decision**: The fix is two-part:
1. Ensure `books-products-seed.ts` sets `metadata.collection_slug` correctly for each book.
2. In `product page.tsx` breadcrumb, fallback more gracefully: if `book.collection` is `"ficcion"` but `book.genre` suggests another collection, prefer the genre. Or use `book.genre` slugified for the breadcrumb link.

**Simpler path**: Change breadcrumb to link to `/${countryCode}/coleccion/${slugify(book.genre)}` using the book's genre. This is reliable because `book.genre` is always populated (from metadata or from static data).

---

### Bug 10 — Search Header Shows Total Catalog Stats

**Root cause**: `SearchView.tsx` eyebrow always shows `{BOOKS.length} títulos · {AUTHORS.length} autores · {PUBLISHERS.length} editoriales` — these are totals from the catalog, not query results. `AUTHORS` and `PUBLISHERS` here are imported from static mock data and don't update with live Medusa data.

**Decision**: Change the eyebrow to show dynamic counts only when a query is active. When there's no query, show a static "Busca en todo nuestro catálogo" message without false-precision numbers. When a query IS active, the `bus-summary` section already shows correct query counts — so just hide the static totals from the eyebrow during active search.

**Alternative**: Update the eyebrow counts to use live `books` prop length (already dynamic for books) but keep static author/publisher counts. Rejected: author and publisher counts from static data would still be inaccurate for a live Medusa store.

---

### Bug 11 — Author Page Wrong Total Page Count

**Root cause**: `AuthorPage` renders `books.reduce((s, b) => s + b.pages, 0)` as "Páginas en total". When books come from Medusa and `metadata.pages` is 0 or unset, the total will be 0 or unrealistically small.

**Decision**: Conditionally render the stat. If `totalPages === 0`, show "—" instead. Also, the label "Páginas en total" is slightly ambiguous (could mean pagination pages). Rename to "Páginas de lectura" for clarity.

---

### Bug 12 — Account/Login Page in English

**Root cause**: `frontends/literaria/src/modules/account/components/login/index.tsx` contains all English text: "Welcome back", "Sign in to access an enhanced shopping experience.", "Email", "Password", "Sign in", "Not a member?", "Join us". Similarly the Register component likely has English text.

**Decision**: Translate all user-facing strings to Spanish in both login and register components. "Email" and "Password" field labels stay as "Correo electrónico" and "Contraseña". Buttons: "Iniciar sesión", "Registrarse". Also update `frontends/literaria/src/app/[countryCode]/(main)/account/@login/page.tsx` metadata title "Sign in" → "Iniciar sesión".

---

### Bug 13 — 404 Page No Literaria Branding

**Root cause**: Both `frontends/literaria/src/app/not-found.tsx` and `frontends/literaria/src/app/[countryCode]/(main)/not-found.tsx` show "Page not found" / "Go to frontpage" in English with no Literaria styling. Not-found pages in Next.js App Router are special — they render outside normal layout unless the not-found is inside a group that has a `layout.tsx`.

**Decision**: The `(main)/not-found.tsx` is inside the `(main)` route group which has a layout. It should inherit the Literaria Shell automatically. The fix is to:
1. Replace English text with Spanish in `(main)/not-found.tsx`
2. Add minimal Literaria CSS classes for correct styling
3. Update root `not-found.tsx` similarly (this one won't have the full Shell, but can at least be in Spanish)

---

### Bug 14 — Placeholder Book Descriptions

**Root cause**: `SYNOPSES` in `frontends/literaria/src/modules/literaria/data/synopses.ts` only has 5 books. All other books fall through to `DEFAULT_SYN` = "Un libro que recomendamos sin pedir disculpas. Pasá por la tienda...". This is a store pitch, not a synopsis.

**Decision**: 
1. Add real synopses for the remaining 15 books in `SYNOPSES`.
2. Change `DEFAULT_SYN` to something more neutral when a specific synopsis isn't available: "Disponemos de este título en nuestra tienda. Pásate a ojearlo o consúltanos si quieres más información."
3. Bonus: if `book.description` from Medusa is non-empty, prefer it over the static `SYNOPSES` entry. Add `description?: string` to the `Book` type and populate it in the adapter from `p.description`.

---

### Bug 15 — Typo "Probá con"

**Root cause**: `SearchView.tsx` line: `<span className="footer-find__chips-label">Probá con</span>`. "Probá" is Rioplatense voseo Spanish; Colombia uses tuteo: "Prueba".

**Decision**: Change "Probá con" → "Prueba con". One-line fix.

---

### Bug 16 — Stale localStorage Keys

**Root cause**: `TweaksPanel.tsx` uses `STORAGE_KEY = "literaria-tweaks-v3"`. Previous versions used keys `"literaria-tweaks"`, `"literaria-tweaks-v1"`, `"literaria-tweaks-v2"`. These accumulate in localStorage across user sessions.

**Decision**: In the mount `useEffect`, remove old keys before reading current:
```ts
["literaria-tweaks", "literaria-tweaks-v1", "literaria-tweaks-v2"].forEach(k => {
  try { localStorage.removeItem(k) } catch {}
})
```

---

## Summary of Decisions

| Bug | File(s) to Change | Approach |
|-----|------------------|----------|
| 1 — Cart | `Book` type, `book-adapter.ts`, `AddToCart.tsx` | Add variantId to Book; call real server action |
| 2–4 — Nav | `Nav.tsx`, `Footer.tsx`, new `autor/page.tsx`, new `editorial/page.tsx` | Fix hrefs; create listing pages |
| 5 — NOVEDADES | No code change needed (route works in current code) | Verify static data correct |
| 6 — Pagination | `coleccion/[slug]/page.tsx`, `CollectionView.tsx` | Add pagination with page slice |
| 7 — Checkout | `checkout/layout.tsx` | Replace English strings |
| 8 — Tile counts | `home/page.tsx`, `Collections.tsx` | Pass live counts from server |
| 9 — Breadcrumb | `producto/[slug]/page.tsx` | Use `slugify(book.genre)` for collection link |
| 10 — Search header | `SearchView.tsx` | Conditionally hide total stats during search |
| 11 — Author pages | `autor/[slug]/page.tsx` | Guard zero total; rename stat label |
| 12 — Account English | `account/components/login`, `register`, `page.tsx` metadata | Translate all strings |
| 13 — 404 English | `not-found.tsx` files | Translate; style with Literaria classes |
| 14 — Descriptions | `synopses.ts`, `book-adapter.ts`, `Book` type | Expand SYNOPSES; add description to adapter |
| 15 — Typo | `SearchView.tsx` | One-line text fix |
| 16 — localStorage | `TweaksPanel.tsx` | Prune old keys on mount |

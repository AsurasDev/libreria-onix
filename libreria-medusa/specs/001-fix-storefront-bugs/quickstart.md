# Quickstart Validation Guide: Fix Storefront Bugs

## Prerequisites

- Storefront dev server running: `cd apps/storefront && npm run dev`
- Backend running: `cd apps/backend && npm run dev`
- Browser opened to `http://localhost:8000/co`
- Browser DevTools open (Application tab for cookies/localStorage, Console for errors)

## Validation Scenarios

---

### US1 — Cart Works End-to-End

**Scenario A: First add-to-cart creates cart**
1. Open DevTools → Application → Cookies → clear `_medusa_cart_id` if present
2. Navigate to any book product page, e.g. `http://localhost:8000/co/producto/pedro-paramo`
3. Click "Añadir — $48.000"
4. **Expected**: Cart counter in nav updates to 1; `_medusa_cart_id` cookie appears in DevTools

**Scenario B: Error state shown in Spanish**
1. Stop the backend dev server
2. Repeat Scenario A
3. **Expected**: Spanish error message appears near the button (e.g. "No se pudo añadir el libro. Intenta de nuevo.")

**Scenario C: Static book (no Medusa variant) disables button**
1. If the book has no Medusa variant, the "Añadir" button must be disabled or absent
2. Check Console — no uncaught errors

---

### US2 — Navigation Links Point to Listing Pages

**Scenario A: Catálogo nav link**
1. Click "Catálogo" in the main nav
2. **Expected**: Navigates to `/co/store` showing multiple books with sort and pagination

**Scenario B: Autores nav link**
1. Click "Autores" in the main nav
2. **Expected**: Navigates to `/co/autor` showing a list of all authors with links

**Scenario C: Editoriales nav link**
1. Click "Editoriales" in the main nav
2. **Expected**: Navigates to `/co/editorial` showing a list of all publishers with links

**Scenario D: Footer NOVEDADES link**
1. Scroll to footer, click "Novedades"
2. **Expected**: Navigates to `/co/coleccion/nuevos` — no 404, shows books in the Nuevos autores collection

---

### US3 — Checkout Uses Literaria Branding and Spanish

**Scenario A: Checkout header text**
1. Add any book to cart, navigate to `/co/bolsa`, click "Pagar" or proceed to checkout
2. **Expected**: Checkout nav shows "Librería Medusa" (not "MEDUSA STORE") and "Volver al carrito" (not "Back to shopping cart")
3. Inspect rendered HTML: no instances of the string "MEDUSA STORE"

---

### US4 — Pagination Works on Listing Pages

**Scenario A: Collection page with >24 books**
1. Navigate to `/co/coleccion/ficcion`
2. **Expected**: Pagination shows correct page count (total books ÷ 24, rounded up); page 1 active
3. Click page 2
4. **Expected**: URL becomes `/co/coleccion/ficcion?page=2`; different set of books shown

**Scenario B: Navigating back to page 1**
1. While on page 2, click page 1
2. **Expected**: URL returns to `/co/coleccion/ficcion` (or `?page=1`); first set of books shown

---

### US5 — Content Accuracy Across Catalogue Pages

**Scenario A: Homepage collection tile counts**
1. Navigate to `http://localhost:8000/co`
2. Scroll to "Colecciones" section
3. **Expected**: Each tile's count reflects the actual number of books in that collection per the API (not hardcoded 184, 96, etc.)

**Scenario B: PDP breadcrumb**
1. Navigate to `/co/producto/mandibula`
2. **Expected**: Breadcrumb shows "Inicio · Ficción · Mandíbula" and the "Ficción" link goes to `/co/coleccion/ficcion` (or the genre's correct collection)

**Scenario C: Search header shows query counts**
1. Navigate to `/co/busqueda`
2. Type "Bolaño" and press Enter
3. **Expected**: Results header shows e.g. "2 resultados para «Bolaño»" — not the total catalog size

**Scenario D: Author page total pages**
1. Navigate to `/co/autor/monica-ojeda`
2. **Expected**: "Páginas de lectura" stat shows a non-zero value (or "—" if data unavailable)

**Scenario E: Book with real synopsis**
1. Navigate to a book that previously showed the generic store description
2. **Expected**: Book's own synopsis is shown, not the store pitch text

---

### US6 — Literaria Branding and Spanish on All Pages

**Scenario A: 404 page**
1. Navigate to `http://localhost:8000/co/this-route-does-not-exist`
2. **Expected**: Page shows Literaria navigation and footer; error message in Spanish ("Página no encontrada" or similar)

**Scenario B: Account/login page**
1. Navigate to `http://localhost:8000/co/account`
2. **Expected**: Login form shows "Bienvenido de nuevo" (or similar), "Correo electrónico", "Contraseña", "Iniciar sesión" — no English strings visible

---

### US7 — Polish: Typo and Clean LocalStorage

**Scenario A: Typo fix**
1. Navigate to `/co/busqueda`
2. **Expected**: Suggestion chips label reads "Prueba con" (not "Probá con")

**Scenario B: LocalStorage cleanup**
1. Open DevTools → Application → Local Storage → `http://localhost:8000`
2. Manually add key `literaria-tweaks-v1` with value `{}`
3. Reload the page
4. **Expected**: `literaria-tweaks-v1` key is removed; only `literaria-tweaks-v3` (or current key) remains

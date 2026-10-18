# Feature Specification: Fix Storefront Bugs

**Feature Branch**: `001-fix-storefront-bugs`

**Created**: 2026-06-07

**Status**: Draft

**Input**: User description: "Fix 16 bugs found in Literaria storefront: (1) Add-to-cart silently broken - cart never initialized, no error shown; (2-4) Nav links CATÁLOGO/AUTORES/EDITORIALES hardcoded to specific pages instead of listing pages; (5) NOVEDADES footer link 404; (6) Pagination broken - wrong page count shown, clicking pages doesn't change content or URL; (7) Checkout shows MEDUSA STORE branding and English text; (8) Homepage collection tile counts are hardcoded/wrong; (9) Breadcrumb on Mandíbula links to wrong collection; (10) Search results header shows total catalog stats not query-specific counts; (11) Author page shows wrong total page count; (12) Account/login page entirely in English; (13) 404 page has no Literaria branding; (14) Some books show generic placeholder description instead of real synopsis; (15) Typo PROBA CON should be PRUEBA CON on search page; (16) Stale localStorage tweaks keys accumulate"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cart Works End-to-End (Priority: P1)

A shopper browsing the catalogue clicks "Añadir" on any book detail page and the book is added to their cart. The cart icon updates to reflect the new item count. If an error occurs, the user sees a clear Spanish-language error message rather than silence.

**Why this priority**: This is the single most critical revenue-blocking bug. No purchases can be completed until a Medusa cart is properly initialised. Everything else is cosmetic by comparison.

**Independent Test**: Navigate to any book PDP (e.g. `/co/products/mandibula`), click "Añadir al carrito", and verify the cart sidebar or counter updates with the book. No page reload required.

**Acceptance Scenarios**:

1. **Given** a visitor on a book detail page with no existing cart, **When** they click "Añadir al carrito", **Then** a Medusa cart is created, the book is added, and the cart indicator shows 1 item.
2. **Given** a visitor who already has a cart (cookie `_medusa_cart_id` exists), **When** they click "Añadir al carrito", **Then** the book is added to the existing cart without creating a new one.
3. **Given** a network error during cart creation, **When** the user clicks "Añadir al carrito", **Then** a Spanish-language error message appears (e.g. "No se pudo añadir el libro. Intenta de nuevo.") instead of silent failure.

---

### User Story 2 - Navigation Links Point to Listing Pages (Priority: P2)

A visitor using the main navigation or footer can click CATÁLOGO, AUTORES, EDITORIALES, and NOVEDADES and land on the respective listing pages, not on a hardcoded specific item.

**Why this priority**: Hardcoded nav links and a broken footer link make most of the catalogue unreachable without knowing the URL. This directly reduces discoverability and sessions.

**Independent Test**: Click each nav link and each footer link; verify each lands on a listing page showing multiple items, not a single-author or single-collection page.

**Acceptance Scenarios**:

1. **Given** any page, **When** the user clicks "CATÁLOGO" in the main nav, **Then** they land on `/co/tienda` or the catalogue listing page showing all available books.
2. **Given** any page, **When** the user clicks "AUTORES" in the main nav, **Then** they land on `/co/autores` showing all authors.
3. **Given** any page, **When** the user clicks "EDITORIALES" in the main nav, **Then** they land on `/co/editoriales` showing all publishers.
4. **Given** any page, **When** the user clicks "NOVEDADES" in the footer, **Then** they land on a page showing recent additions (not a 404).

---

### User Story 3 - Checkout Uses Literaria Branding and Spanish (Priority: P2)

A buyer who reaches the Medusa checkout flow sees "Librería Medusa" (or "Literaria") branding throughout, and all text is in Spanish. No "MEDUSA STORE" label or English strings appear.

**Why this priority**: Checkout is the highest-trust moment in a purchase. Foreign branding and English text break trust and increase abandonment.

**Independent Test**: Add any book to cart, proceed to checkout, and visually verify the store name and all UI strings are in Spanish with Literaria branding.

**Acceptance Scenarios**:

1. **Given** a buyer on the checkout page, **When** they view the page header and order summary, **Then** the store name reads "Librería Medusa" (not "MEDUSA STORE").
2. **Given** a buyer on the checkout page, **When** they read any UI label (address form, payment section, button text), **Then** all text is in Spanish.

---

### User Story 4 - Pagination Works on Listing Pages (Priority: P3)

A visitor browsing a category, author, or search results page sees the correct number of pages and can navigate between pages; the content and URL change accordingly.

**Why this priority**: Without working pagination, users with more than one page of results cannot access books beyond the first page.

**Independent Test**: Navigate to a listing page with more than 20 books. Click page 2; verify URL changes (e.g. `?page=2`) and different books are displayed.

**Acceptance Scenarios**:

1. **Given** a category page with 45 books and a page size of 20, **When** the page loads, **Then** pagination shows 3 pages (not an incorrect count).
2. **Given** page 1 of results, **When** the user clicks the "2" page button, **Then** the URL updates to include `?page=2` and the next set of books is displayed.
3. **Given** a search results page, **When** pagination buttons are present, **Then** clicking them changes both the displayed results and the URL consistently.

---

### User Story 5 - Content Accuracy Across Catalogue Pages (Priority: P3)

A visitor sees accurate counts, correct breadcrumbs, and real book synopses everywhere in the catalogue — no hardcoded numbers, wrong collection links, or placeholder descriptions.

**Why this priority**: Inaccurate data (wrong counts, wrong breadcrumbs, placeholder text) damages credibility and confuses navigation.

**Independent Test**: Visit the homepage, a product detail page, a search results page, and an author page; verify all counts and links are computed from live data and all book descriptions are real synopses.

**Acceptance Scenarios**:

1. **Given** the homepage, **When** collection tiles are displayed, **Then** each tile shows the actual number of books in that collection (not a hardcoded value).
2. **Given** the Mandíbula book detail page, **When** the breadcrumb is displayed, **Then** the collection link in the breadcrumb points to the correct genre/collection for that book.
3. **Given** a search results page with a query, **When** the results header is displayed, **Then** it shows the count of results matching that specific query (not the total catalogue size).
4. **Given** an author page with multiple books, **When** the pagination total is displayed, **Then** it reflects the actual number of books by that author.
5. **Given** any book detail page, **When** a description is displayed, **Then** the description is the real synopsis of that book, not a generic placeholder.

---

### User Story 6 - Literaria Branding and Spanish on All Pages (Priority: P3)

Every page in the storefront — including the 404 error page and the account/login page — displays Literaria branding and Spanish-language text.

**Why this priority**: Unbranded or English-language pages create a jarring experience that makes the store feel unfinished or broken to Spanish-speaking customers.

**Independent Test**: Navigate to a non-existent URL (e.g. `/co/this-does-not-exist`) and to `/co/account/login`; verify both show Literaria nav/footer branding and all text is in Spanish.

**Acceptance Scenarios**:

1. **Given** a visitor who navigates to a non-existent URL, **When** the 404 page renders, **Then** the Literaria shell (nav, footer, branding) is present and the error message is in Spanish.
2. **Given** a visitor on the account or login page, **When** they view any form label, button, or instructional text, **Then** all text is in Spanish.

---

### User Story 7 - Polish: Typo Fix and Clean Local Storage (Priority: P4)

The search page displays "PRUEBA CON" (not "PROBA CON"), and the Tweaks system cleans up stale localStorage keys so they do not accumulate across sessions.

**Why this priority**: Low-impact polish items. The typo is visible but non-blocking; stale keys are invisible to users but indicate a minor technical debt.

**Independent Test**: Visit the search page with no results and verify the suggestion text reads "PRUEBA CON". Open browser DevTools → Application → Local Storage and verify no obsolete Tweaks keys are present after applying a palette change.

**Acceptance Scenarios**:

1. **Given** a search that returns no results, **When** the empty state is displayed, **Then** the suggestion text reads "PRUEBA CON" (not "PROBA CON").
2. **Given** a visitor who changes the palette via the TweaksPanel, **When** they inspect localStorage, **Then** only the current Tweaks keys are present; no deprecated or orphaned keys remain.

---

### Edge Cases

- What happens when a cart creation call fails due to the Medusa backend being unreachable? The user must see a Spanish error, not a spinner or silence.
- What if a book has no description in the Medusa product record? The UI must show a meaningful fallback (e.g. "Sin descripción disponible") rather than a generic placeholder string.
- What if a listing page has exactly 20 books (boundary of one full page)? Pagination must show 1 page, not 0 or 2.
- What if the NOVEDADES page route does not yet exist? The footer link should point to a route that exists; if a dedicated page is not yet built, it can redirect to the main catalogue.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The storefront MUST initialise a Medusa cart on first add-to-cart interaction when no cart cookie exists, persisting the cart ID in the `_medusa_cart_id` cookie.
- **FR-002**: The "Añadir al carrito" button MUST show a Spanish-language error message when the cart operation fails, not silence.
- **FR-003**: The CATÁLOGO navigation link MUST point to the catalogue listing page (`/[countryCode]/tienda` or equivalent).
- **FR-004**: The AUTORES navigation link MUST point to the authors listing page (`/[countryCode]/autores`).
- **FR-005**: The EDITORIALES navigation link MUST point to the publishers listing page (`/[countryCode]/editoriales`).
- **FR-006**: The NOVEDADES footer link MUST point to an existing page (catalogue, filtered view, or dedicated new-arrivals page).
- **FR-007**: The checkout page MUST display "Librería Medusa" as the store name, replacing any "MEDUSA STORE" placeholder.
- **FR-008**: All text on the checkout page MUST be in Spanish.
- **FR-009**: Pagination on listing pages MUST compute the total page count from the actual number of results divided by the page size.
- **FR-010**: Clicking a page number button MUST update the URL query parameter and re-render the content for that page.
- **FR-011**: Homepage collection tiles MUST display the live book count for each collection, not hardcoded values.
- **FR-012**: The breadcrumb on book detail pages MUST link to the correct collection/category for that specific book.
- **FR-013**: Search results header MUST display the count of items matching the current query, not the total catalogue count.
- **FR-014**: Author page pagination total MUST reflect the actual number of books by that author.
- **FR-015**: Book detail pages MUST display the book's actual synopsis; if none exists, show "Sin descripción disponible".
- **FR-016**: The 404 page MUST render within the Literaria shell (nav + footer) and display a Spanish-language error message.
- **FR-017**: The account/login page MUST display all labels, buttons, and instructional text in Spanish.
- **FR-018**: The search empty-state text MUST read "PRUEBA CON" (correcting the typo "PROBA CON").
- **FR-019**: The Tweaks system MUST remove deprecated or orphaned localStorage keys when initialising, keeping only the current valid set.

### Key Entities

- **Cart**: Medusa cart object, identified by `_medusa_cart_id` cookie; created on first add-to-cart, reused on subsequent interactions.
- **Navigation link**: An anchor in the main nav or footer with a `href` pointing to a listing route.
- **Pagination state**: Derived from total item count ÷ page size; current page reflected in URL query parameter `page`.
- **Book description**: The `description` field on a Medusa product; falls back to "Sin descripción disponible" if empty/null.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can add a book to their cart on first visit (no existing cart) and see the cart item count update — measurable by completing the flow in a browser with cleared cookies.
- **SC-002**: All four navigation links (CATÁLOGO, AUTORES, EDITORIALES, NOVEDADES) lead to listing pages with at least 2 items — measurable by clicking each link and observing the result.
- **SC-003**: The checkout page contains zero instances of the string "MEDUSA STORE" and zero English-language UI strings — measurable by text search on the rendered HTML.
- **SC-004**: Clicking page 2 on any listing page with >20 books loads a different set of books — measurable by comparing book titles on page 1 vs page 2.
- **SC-005**: Homepage collection tile counts match the actual number of books returned by the API for each collection — measurable by comparing UI count to API response.
- **SC-006**: Navigating to a non-existent URL shows a 404 page with Literaria nav and a Spanish error message — measurable by visual inspection.
- **SC-007**: The account/login page contains zero English-language strings — measurable by visual inspection and text search.
- **SC-008**: The search empty state displays "PRUEBA CON" — measurable by triggering a search with no results.

## Assumptions

- The Medusa backend is deployed and reachable from the storefront; cart creation requires a live backend connection.
- The `/[countryCode]/autores` and `/[countryCode]/editoriales` listing routes already exist or will be confirmed to exist during implementation; if not, the nav links will point to the closest existing equivalent.
- "NOVEDADES" can initially point to the main catalogue page filtered by newest products if a dedicated new-arrivals route does not exist.
- The checkout page is rendered by the Medusa checkout module; branding/language changes are made via theme configuration or overrides, not by rewriting the checkout module.
- "Stale localStorage keys" refers to Tweaks system keys whose names no longer match the current schema; the fix is to prune keys with outdated prefixes on TweaksPanel initialisation.
- Country code for the live site is `co` (Colombia), matching `/co/` URL prefix.
- No new dependencies may be added to fix any of these bugs.

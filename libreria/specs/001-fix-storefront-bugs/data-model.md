# Data Model: Fix Storefront Bugs

No new database entities are introduced. This feature only modifies existing types, components, and server actions in the storefront (`frontends/literaria`).

## Modified Types

### `Book` (frontends/literaria/src/modules/literaria/data/books.ts)

Two new optional fields are added:

| Field | Type | Description |
|-------|------|-------------|
| `variantId` | `string \| undefined` | Medusa variant ID — required for add-to-cart; absent for static fallback books |
| `description` | `string \| undefined` | Raw description text from Medusa product — used as synopsis fallback |

Books from static mock data will have neither field. Books from the Medusa API (via `productToBook`) will have both populated.

### `productToBook` adapter (frontends/literaria/src/modules/literaria/lib/book-adapter.ts)

Two additions to the returned object:

```
variantId: variant?.id ?? undefined
description: p.description ?? undefined
```

## Component Prop Changes

### `AddToCart` (frontends/literaria/src/modules/literaria/templates/pdp/AddToCart.tsx)

Existing prop:

| Prop | Type |
|------|------|
| `book` | `Book` |

`book.variantId` and `book.countryCode` (passed from the parent server component) are used internally. The component needs `countryCode` to call `addToCart`. This is added as a new prop:

| New Prop | Type |
|----------|------|
| `countryCode` | `string` |

The parent `producto/[slug]/page.tsx` passes `countryCode` (already in scope from route params).

### `CollectionView` (frontends/literaria/src/modules/literaria/templates/collection/CollectionView.tsx)

Two new props for pagination:

| New Prop | Type | Description |
|----------|------|-------------|
| `currentPage` | `number` | Current page number (1-indexed) |
| `totalPages` | `number` | Total number of pages |

The parent server component (`coleccion/[slug]/page.tsx`) reads `searchParams.page`, paginates the books array, and passes these props.

### `Collections` (frontends/literaria/src/modules/literaria/templates/home/Collections.tsx)

One new optional prop:

| New Prop | Type | Description |
|----------|------|-------------|
| `liveCounts` | `Record<string, number> \| undefined` | Map of collection slug → live book count from Medusa |

When provided, overrides the static `c.count` for each tile.

## Page Route Additions

### `frontends/literaria/src/app/[countryCode]/(main)/autor/page.tsx` (new)

Server component that calls `getAllAuthors()` and renders a Literaria-styled listing of all authors.

### `frontends/literaria/src/app/[countryCode]/(main)/editorial/page.tsx` (new)

Server component that reads `PUBLISHERS` from static data and renders a Literaria-styled listing of all publishers.

## No Changes To

- Medusa backend data model — no new tables, entities, or migrations
- Medusa product/collection schema — existing `metadata` fields are used as-is
- Authentication model
- Cart/order model — the existing `addToCart` server action is called, not modified

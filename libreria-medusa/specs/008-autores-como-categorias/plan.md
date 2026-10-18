# Implementation Plan: Autores como Categorías con Imágenes

**Branch**: `008-autores-como-categorias` | **Date**: 2026-06-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-autores-como-categorias/spec.md`

## Summary

Migrar los autores de Medusa Collections a Product Categories para aprovechar el campo nativo `image_url` del admin de categorías. El cambio implica: (1) un script de migración idempotente que crea categorías de autor bajo un padre `autores` y reasigna los productos, y (2) actualizaciones en la capa de datos del storefront para leer autores desde categorías en lugar de colecciones. Los templates de autor no requieren cambios — el shape del objeto autor normalizado es idéntico.

## Technical Context

**Language/Version**: TypeScript strict (Node.js ≥ 20)

**Primary Dependencies**: Medusa v2 (`@medusajs/medusa` 2.15.x), Next.js 15 App Router, `@medusajs/types` (HttpTypes.StoreProductCategory)

**Storage**: PostgreSQL 15+ vía Medusa module APIs (sin acceso directo a BD)

**Testing**: Validación manual en dev + build TypeScript sin errores (`tsc --noEmit`)

**Target Platform**: Backend → Medusa Cloud; Storefront → Vercel

**Project Type**: E-commerce monorepo (apps/backend + apps/storefront)

**Performance Goals**: Páginas de autor cargan con la misma latencia que antes — el shape del autor normalizado es idéntico, no hay queries adicionales en runtime comparado con el enfoque actual.

**Constraints**: Idempotencia obligatoria en scripts de migración. URLs de autor sin cambios. Fallback resiliente obligatorio (Principio VII). TypeScript estricto sin `as` sin comentario justificativo.

**Scale/Scope**: ~19 autores en catálogo actual. Script de migración puntual.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Estado | Notas |
|---|---|---|
| I. Design Fidelity | ✅ PASS | Sin cambios de templates de UI. `ImageSlot` ya maneja `image` opcional. |
| II. Type Safety | ✅ PASS | Nueva interfaz `AuthorCategory` tipada. Shape del autor normalizado sin cambio. |
| III. Monorepo Architecture | ✅ PASS | Cambios en `apps/backend/src/migration-scripts/` y `apps/storefront/src/modules/literaria/data/`. |
| **IV. Commerce-First Data Model** | ⚠️ **AMENDMENT** | Author cambia de Collection a Product Category. Ver Complexity Tracking. |
| V. Simplicity & YAGNI | ✅ PASS | Sin abstracciones nuevas. El patrón de publishers es el precedente exacto. |
| VI. Medusa Cloud Deployment | ✅ PASS | Script sigue el patrón `pnpm medusa db:seed`. Sin dependencias nuevas. |
| VII. Data Resilience | ✅ PASS | Triple fallback en `listBooksByAuthor`: categoría → colección → nombre. |

**Re-check post-Phase 1**: ✅ PASS — constitución actualizada en `data-model.md` con el nuevo mapping.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Principio IV — Author deja de ser Collection | Las colecciones de Medusa no tienen campo `image_url` nativo en el admin. La imagen de autor requería metadata workaround sin UI de carga. Categories sí tienen campo de imagen editable desde el admin, que es el objetivo central de la feature. | Mantener colecciones + añadir imagen via metadata ya fue implementado en feature 004 y resulta en UX de admin deficiente (campo de texto para URL en lugar de botón de subida de imagen). |

## Project Structure

### Documentation (this feature)

```text
specs/008-autores-como-categorias/
├── plan.md              ← este archivo
├── spec.md
├── research.md          ← hallazgos y decisiones de Phase 0
├── data-model.md        ← modelo de entidades y contratos de datos
├── contracts/
│   └── store-api.md     ← endpoints usados y shapes de respuesta
├── quickstart.md        ← guía de validación end-to-end
└── tasks.md             ← generado por /speckit-tasks (siguiente paso)
```

### Source Code

```text
apps/backend/
└── src/
    └── migration-scripts/
        └── authors-categories-migration.ts   ← NUEVO: migra autores a categorías

apps/storefront/
└── src/
    └── modules/
        └── literaria/
            ├── data/
            │   └── medusa-client.ts           ← MODIFICADO: añadir getAuthorCategories, getAuthorCategoryBySlug
            └── lib/
                └── data.ts                    ← MODIFICADO: getAllAuthors, getAuthor, listBooksByAuthor
```

**Constitution amendment** (fuera del scope de code changes pero documentado aquí):
- `.specify/memory/constitution.md` → actualizar Principio IV, Data Domain Model table, Versión MINOR bump.

**Structure Decision**: Monorepo estándar — sin nuevos packages, sin nuevas apps. Cambios mínimos y localizados.

---

## Phase 0: Research

Completado. Ver [research.md](research.md).

**Resoluciones clave**:
- ✅ Patrón de categorías de publishers (feature 004) es el precedente exacto a seguir
- ✅ `createProductCategoriesWorkflow` + `updateProductsWorkflow` disponibles en `@medusajs/medusa/core-flows`
- ✅ `image_url` es campo nativo de `StoreProductCategory` en Medusa v2
- ✅ Store API soporta `category_id[]` para filtrar productos por categoría
- ✅ Templates de autor ya consumen `author.image` via `ImageSlot` — sin cambios de UI necesarios

---

## Phase 1: Design

### 1A. Script de migración (`authors-categories-migration.ts`)

**Flujo**:
```
1. Obtener todas las categorías existentes (query.graph)
2. Crear padre "Autores" si no existe
3. Para cada autor (lista hardcoded, igual que en authors-collections-seed.ts):
   a. Si ya existe categoría con ese handle → SKIP, log "ya existe"
   b. Si no existe → crear con createProductCategoriesWorkflow (metadata: country, born, died, bio)
4. Obtener todas las colecciones de autor existentes
5. Para cada colección de autor:
   a. Obtener productos de esa colección (query.graph products por collection_id)
   b. Para cada producto: añadir categoría de autor al array categories
      (usando updateProductsWorkflow — preserva categorías existentes del producto)
6. Reportar: N categorías creadas, N categorías existentes, N productos migrados
```

**Idempotencia**: Paso 3a y producto ya en categoría → skip (verificar que `category_id` no está en categories del producto antes de añadir).

### 1B. `medusa-client.ts` — nuevas funciones

```ts
const AUTHOR_PARENT_HANDLE = "autores";

export interface AuthorCategory {
  id: string;
  handle: string;
  name: string;
  image_url?: string;
  metadata?: { country?: string; born?: number; died?: number; bio?: string; image?: string };
}

function categoryToAuthor(c: any): AuthorCategory { ... }

export async function getAuthorCategories(): Promise<AuthorCategory[]> {
  // GET /store/product-categories?parent_category_handle=autores&fields=id,name,handle,image_url,metadata&limit=100
}

export async function getAuthorCategoryBySlug(slug: string): Promise<AuthorCategory | null> {
  // GET /store/product-categories?handle={slug}&fields=id,name,handle,image_url,metadata
}
```

> La interfaz `AuthorCollection` existente NO se elimina todavía — se mantiene para el período de transición.

### 1C. `data.ts` — actualizaciones

**`getAllAuthors()`**:
```
1. try: getAuthorCategories() → si length > 0, mapear a shape normalizado
2. catch/empty: try getAuthors() (colecciones, legacy fallback)
3. catch/empty: return AUTHORS (local static)
```

**`getAuthor(slug)`**:
```
1. try: getAuthorCategoryBySlug(slug) → si existe, mapear a shape normalizado
2. catch/null: try getAuthorBySlug(slug) (colecciones, legacy fallback)
3. catch/null: return findAuthor(slug) (local static)
```

**`listBooksByAuthor(authorSlug, countryCode)`**:
```
1. try: getAuthorCategoryBySlug(authorSlug) → category.id
   → listProducts({ category_id: [category.id] }) → si length > 0, return
2. catch/empty: try listProducts({ collection_handle: authorSlug }) → si length > 0, return (legacy)
3. catch/empty: listAllBooks() → filter by author name (fallback final)
```

**Normalización de imagen** (shape del autor):
```ts
image: category.image_url ?? category.metadata?.image
```

---

## Artifacts generated

| Artifact | Path |
|---|---|
| Research | [research.md](research.md) |
| Data Model | [data-model.md](data-model.md) |
| API Contracts | [contracts/store-api.md](contracts/store-api.md) |
| Quickstart | [quickstart.md](quickstart.md) |

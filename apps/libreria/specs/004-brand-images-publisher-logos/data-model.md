# Phase 1 — Data Model: Imágenes de marca

## Mapeo a primitivas Medusa

| Concepto de dominio | Primitiva Medusa | Identidad | Metadata clave |
|---|---|---|---|
| Editorial (publisher) | **Product Category** (hija de "Editoriales") | `handle = slug` | `logo` (URL, opcional), `city`, `since` (número), `type`, `blurb` |
| Padre de editoriales | **Product Category** | `handle = editoriales`, `name = Editoriales` | — (agrupador) |
| Autor | **Collection** (existente) | `handle = slug` | `country`, `born`, `died`, `bio`, **`image`** (URL, opcional) |
| Libro | **Product** (existente) | `handle = slug` | `publisher` (nombre), `author`, `genre`, … + `category_ids` incluye la categoría de su editorial |

## Entidad: Editorial (publisher)

**Campos** (espejo del `type Publisher` en `data/books.ts`, que actúa como fallback):

| Campo | Tipo | Requerido | Origen | Notas |
|---|---|---|---|---|
| `slug` | string | sí | `category.handle` | identificador estable, kebab-case |
| `name` | string | sí | `category.name` | nombre visible |
| `city` | string | sí | `metadata.city` | p. ej. "Barcelona, ES" |
| `since` | number | sí | `metadata.since` | año de fundación |
| `type` | string | sí | `metadata.type` | p. ej. "Independiente · Narrativa y ensayo" |
| `blurb` | string | sí | `metadata.blurb` | descripción para el perfil |
| `logo` | string | **no** | `metadata.logo` | URL; ausente → placeholder de marca |

**Reglas de validación**:
- `logo` ausente o que falle al cargar → `ImageSlot` muestra placeholder "Logo" (cuadro
  redondeado). Nunca imagen rota (FR-003, SC-002).
- Una editorial presente en datos de productos pero no modelada como categoría → se usa el
  registro estático de `PUBLISHERS` del mismo `slug` (Edge Case).

**Relaciones**:
- Editorial *publica* Libros: un Libro tiene su categoría de editorial en `category_ids`
  (aditivo a género/autor). El listado de libros por editorial en el storefront se resuelve por
  `slugify(book.metadata.publisher) === slug` (camino actual, resiliente).

## Entidad: Autor (cambio incremental)

Se añade un campo opcional a la metadata existente de la colección:

| Campo | Tipo | Requerido | Origen | Notas |
|---|---|---|---|---|
| `image` | string | **no** | `metadata.image` | URL de foto; ausente → placeholder círculo |

Resto de campos sin cambios (`country`, `born`, `died`, `bio`). El adaptador
`getAllAuthors/getAuthor` ya lee `metadata.image`.

## Entidad: Libro (sin cambio de forma)

Sin cambios en el `type Book`. El único cambio de datos es la pertenencia a la categoría de su
editorial (`category_ids`), que **no altera** `metadata.genre` ni la colección de autor (FR-004,
SC-004).

## Estado / ciclo de vida

Sin máquinas de estado. Los datos se crean por seed y luego se editan en el admin. La presencia
o ausencia de `logo`/`image` es un estado normal en producción (Assumptions).

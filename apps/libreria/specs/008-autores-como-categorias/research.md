# Research: Autores como Categorías

**Feature**: 008-autores-como-categorias
**Date**: 2026-06-19

---

## Decision 1: Patrón de categoría padre

**Decision**: Crear una categoría padre `autores` (handle: `autores`) bajo la cual se anidarán todas las categorías de autor, espejando exactamente el patrón de `editoriales` (feature 004).

**Rationale**: El precedente de publishers ya existe en `brand-images-seed.ts` con `createProductCategoriesWorkflow`. Reutilizar el mismo patrón reduce riesgo y mantiene coherencia en el admin (todas las categorías de negocio tienen su padre).

**Alternatives considered**:
- Categorías a nivel raíz (sin padre): descartado, contamina el árbol de categorías de producto con entidades de negocio del mismo nivel que categorías de género.
- Usar un módulo personalizado de Medusa: descartado — añade complejidad no justificada (violación de Principio V — YAGNI).

---

## Decision 2: Enlace libro ↔ autor tras la migración

**Decision**: Los libros se asignan a la categoría de su autor mediante `updateProductsWorkflow` durante el script de migración. La query del storefront cambia de `collection_handle` (colección) a `category_id` (ID de categoría de autor).

**Rationale**: Medusa v2 soporta múltiples categorías por producto a través del campo `categories`. El JS SDK y la Store API soportan `category_id[]` para filtrar productos. Este es el patrón nativo para este tipo de asociación.

**How the storefront fetches books by author (new)**:
1. `getAuthorCategoryBySlug(slug)` → obtiene el ID de la categoría
2. `listProducts({ category_id: [categoryId] })` → filtra productos

**Alternatives considered**:
- Mantener la colección como fuente de verdad y añadir imagen via metadata: ya intentado en feature 004 (solo agrega imagen provisional via metadata, no imagen nativa del admin). Descartado — no resuelve el objetivo de imagen en el admin.
- Guardar el `category_id` del autor en metadata del producto: indirecto y frágil; descartado en favor del vínculo directo vía categories.

---

## Decision 3: Campo de imagen del autor

**Decision**: Usar el campo nativo `image_url` de `StoreProductCategory` de Medusa v2, que el admin panel soporta y expone en la UI de categorías.

**Rationale**: `HttpTypes.StoreProductCategory` incluye `image_url` como campo estándar. La feature 004 almacenaba imagen en `metadata.image` de colecciones porque las colecciones no tienen campo de imagen nativo. Las categorías sí, lo que elimina la necesidad de un workaround en metadata.

**Fallback compatibility**: El storefront también leerá `metadata.image` si `image_url` está vacío, para compatibilidad con datos provisionales de feature 004.

**Alternatives considered**:
- Seguir usando `metadata.image`: funciona pero no aprovecha la UI nativa del admin para subir imágenes. Descartado.

---

## Decision 4: Estrategia de migración (idempotencia)

**Decision**: El script de migración:
1. Verifica existencia de categoría padre `autores` (crea si no existe)
2. Para cada autor: verifica si existe categoría con ese handle (omite si ya existe)
3. Para cada producto en la colección del autor: añade la categoría de autor al producto (usando `updateProductsWorkflow`)
4. Reporta resultado por autor (creado, omitido, productos migrados)

**Rationale**: Mismo patrón idempotente de `brand-images-seed.ts`. El chequeo por handle evita duplicados. Los productos pueden tener múltiples categorías, por lo que añadir la categoría de autor es seguro sin remover otras categorías.

**Alternatives considered**:
- Eliminar colecciones tras migración: descartado por ahora — las colecciones pueden servir como respaldo durante la transición y requieren un paso adicional de verificación.
- Migración en dos scripts separados (uno para categorías, uno para productos): descartado — innecesariamente complejo para el alcance actual.

---

## Decision 5: Compatibilidad del storefront durante transición

**Decision**: `listBooksByAuthor` en `data.ts` intenta primero el nuevo enfoque (por categoría), y si falla, cae de vuelta al enfoque por colección, y si falla, al filtro por nombre. Este patrón de triple fallback es coherente con el Principio VII de la constitución.

**Rationale**: Permite que el storefront funcione tanto antes como después de la migración, y protege contra fallos del backend en producción.

---

## Artefactos revisados durante research

| Archivo | Hallazgo clave |
|---|---|
| `backend/src/migration-scripts/brand-images-seed.ts` | Patrón exacto: `query.graph` + `createProductCategoriesWorkflow`. Reutilizar. |
| `frontends/literaria/src/modules/literaria/data/medusa-client.ts` | `getPublishers()` / `getPublisherBySlug()` son el modelo para las nuevas `getAuthorCategories()` / `getAuthorCategoryBySlug()`. |
| `frontends/literaria/src/modules/literaria/lib/data.ts` | `listBooksByAuthor` usa `collection_handle` — necesita actualización al nuevo patrón. `getAllAuthors` / `getAuthor` necesitan apuntar a categorías. |
| `frontends/literaria/src/lib/data/categories.ts` | `getCategoryByHandle` usa SDK estándar con `handle` filter. Referencia para el cliente de autores. |
| `frontends/literaria/src/app/[countryCode]/(main)/autor/[slug]/page.tsx` | Ya usa `ImageSlot` y `author.image` — ningún cambio de template necesario si la capa de datos devuelve `image`. |

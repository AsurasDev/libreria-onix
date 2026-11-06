# Data Model: Autores como Categorías

**Feature**: 008-autores-como-categorias
**Date**: 2026-06-19

---

## Entidades afectadas

### AuthorCategory (nueva fuente de verdad)

Reemplaza a `AuthorCollection` como representación canónica del autor en Medusa.

| Campo | Origen Medusa | Notas |
|---|---|---|
| `id` | `ProductCategory.id` | ID de categoría Medusa |
| `handle` | `ProductCategory.handle` | Slug del autor (sin cambios de URL) |
| `name` | `ProductCategory.name` | Nombre del autor |
| `image_url` | `ProductCategory.image_url` | Campo nativo de Medusa — editable desde el admin |
| `metadata.country` | `ProductCategory.metadata.country` | ISO 3166-1 alpha-2 (ej. "MX", "AR") |
| `metadata.born` | `ProductCategory.metadata.born` | Año de nacimiento (number) |
| `metadata.died` | `ProductCategory.metadata.died` | Año de fallecimiento (number, opcional) |
| `metadata.bio` | `ProductCategory.metadata.bio` | Texto biográfico corto |
| `metadata.image` | `ProductCategory.metadata.image` | URL de imagen (fallback si `image_url` está vacío) |

**Categoría padre**: `autores` (handle: `autores`, nombre: "Autores")

### Interfaz TypeScript en el storefront

```ts
// frontends/literaria/src/modules/literaria/data/medusa-client.ts
export interface AuthorCategory {
  id: string;
  handle: string;
  name: string;
  image_url?: string;
  metadata?: {
    country?: string;
    born?: number;
    died?: number;
    bio?: string;
    image?: string; // fallback legacy field
  };
}
```

### Forma normalizada del autor en el storefront

La función `getAllAuthors()` en `data.ts` devuelve este shape (sin cambios respecto al contrato actual):

```ts
{
  slug: string;      // desde category.handle
  name: string;      // desde category.name
  country: string;   // desde category.metadata.country ?? "—"
  born: number;      // desde category.metadata.born ?? 0
  died?: number;     // desde category.metadata.died
  bio: string;       // desde category.metadata.bio ?? ""
  image?: string;    // desde category.image_url ?? category.metadata.image
}
```

> El shape del autor normalizado NO cambia — los templates de autor (`/autor/page.tsx`, `/autor/[slug]/page.tsx`) no necesitan modificación.

---

## Jerarquía de categorías (resultado tras migración)

```
(raíz)
├── autores/                    ← nueva categoría padre
│   ├── juan-rulfo/
│   ├── julio-cortazar/
│   ├── jorge-luis-borges/
│   └── ... (19 autores más)
└── editoriales/                ← ya existente (feature 004)
    ├── anagrama/
    ├── sexto-piso/
    └── ...
```

---

## Asociación Libro ↔ Autor (antes y después)

| Aspecto | Antes (Colección) | Después (Categoría) |
|---|---|---|
| Enlace en Medusa | `Product.collection_id` → `Collection.handle = authorSlug` | `Product.categories[]` contiene `Category(handle = authorSlug)` |
| Query en storefront | `collection_handle=authorSlug` | `category_id=[authorCategoryId]` |
| Un libro en múltiples autores | No (un producto solo puede tener una colección) | Sí (un producto puede tener múltiples categorías) |
| Admin UI | Lista de colecciones | Árbol de categorías de producto |

---

## Reglas de validación

- `handle` es único en toda la jerarquía de categorías — la migración verifica por handle antes de crear.
- `metadata.born` es requerido para todos los autores migrados.
- `metadata.country` es requerido para todos los autores migrados.
- `metadata.bio` es requerido para todos los autores migrados.
- `image_url` es opcional — un autor sin imagen es válido.

---

## Cambios al modelo constitucional (Principio IV)

La constitución (`constitution.md`) debe actualizarse:

**Antes**:
> - **Author** → Medusa Collection (`handle` = author slug, `metadata.country`, `metadata.born`, `metadata.died`, `metadata.bio`)
> - **Book ↔ Author link** → product assigned to author's collection

**Después**:
> - **Author** → Medusa Product Category under `autores` parent (`handle` = author slug, `image_url` = author photo, `metadata.country`, `metadata.born`, `metadata.died`, `metadata.bio`)
> - **Book ↔ Author link** → product has author's category in its `categories[]` array

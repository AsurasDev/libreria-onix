# Phase 1 — Contrato de lectura (Store API)

El storefront consume el **Store API** público de Medusa (sin clave de admin). Solo lectura.

## Editoriales — Product Categories hijas de "Editoriales"

**Lectura del índice/perfil de editoriales** (`getPublishers`, `getPublisherBySlug`):

```
GET {BACKEND_URL}/store/product-categories?limit=100&include_descendants_tree=false
```

Filtro aplicado en cliente: categorías cuyo padre tenga `handle = "editoriales"` (o cuyo
`parent_category.handle === "editoriales"`). Para una sola:

```
GET {BACKEND_URL}/store/product-categories?handle={slug}
```

**Forma de respuesta consumida** (campos usados):

```jsonc
{
  "product_categories": [
    {
      "id": "pcat_...",
      "name": "Anagrama",
      "handle": "anagrama",
      "parent_category_id": "pcat_editoriales...",
      "metadata": {
        "logo": "https://.../anagrama.png",   // opcional
        "city": "Barcelona, ES",
        "since": 1969,
        "type": "Independiente · Narrativa y ensayo",
        "blurb": "Catálogo de ensayo y narrativa internacional…"
      }
    }
  ]
}
```

**Mapeo a `Publisher`** (storefront):

| Campo Publisher | Origen |
|---|---|
| `slug` | `handle` |
| `name` | `name` |
| `logo` | `metadata.logo` (puede faltar) |
| `city` | `metadata.city` |
| `since` | `Number(metadata.since)` |
| `type` | `metadata.type` |
| `blurb` | `metadata.blurb` |

**Contrato de resiliencia (VII)**: ante error de red, status ≠ 2xx, o lista vacía → el storefront
devuelve el array estático `PUBLISHERS` (fallback). La función NUNCA lanza hacia la página.

## Autores — Collections (contrato existente, extendido)

Sin cambio de endpoint. Se añade el consumo de `metadata.image`:

```
GET {BACKEND_URL}/store/collections?limit=100
GET {BACKEND_URL}/store/collections/{slug}
```

```jsonc
{ "collection": { "handle": "monica-ojeda", "title": "Mónica Ojeda",
  "metadata": { "country": "EC", "born": 1988, "bio": "…", "image": "https://…" } } }
```

`metadata.image` opcional → ausente cae al placeholder círculo.

## Libros — Products (sin cambio de contrato)

`listProducts(...)` con `FIELDS` existente. La pertenencia a la categoría de editorial es
transparente para el render actual (el listado por editorial se resuelve por `metadata.publisher`).

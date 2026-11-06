# Store API Contracts: Autores como Categorías

No se crean endpoints nuevos. Se usan los endpoints estándar de Medusa v2 Store API.

---

## Endpoints usados (sin cambios al backend)

### GET /store/product-categories

**Uso**: Obtener lista de autores (todas las categorías hijo de `autores`)

**Query params relevantes**:
```
parent_category_handle=autores
fields=id,name,handle,image_url,metadata
limit=100
```

**Response shape** (campo relevante):
```json
{
  "product_categories": [
    {
      "id": "pcat_01...",
      "name": "Juan Rulfo",
      "handle": "juan-rulfo",
      "image_url": "https://...",
      "metadata": {
        "country": "MX",
        "born": 1917,
        "died": 1986,
        "bio": "Novelista y fotógrafo mexicano..."
      }
    }
  ]
}
```

### GET /store/product-categories?handle={slug}

**Uso**: Obtener un autor específico por su slug

**Response**: Array con 0 o 1 elementos del mismo shape anterior.

### GET /store/products?category_id[]={categoryId}

**Uso**: Obtener libros de un autor específico (reemplaza `?collection_handle={slug}`)

**Headers requeridos**: `x-publishable-api-key`

**Response**: Standard `StoreProduct[]` — sin cambios al adapter `productToBook`.

---

## Contratos del storefront (interfaz interna)

### `getAuthorCategories()` → `AuthorCategory[]`
Fuente: `/store/product-categories?parent_category_handle=autores`
Fallback: array vacío (data.ts usa `AUTHORS` local)

### `getAuthorCategoryBySlug(slug)` → `AuthorCategory | null`
Fuente: `/store/product-categories?handle={slug}`
Fallback: `null` (data.ts usa `findAuthor(slug)` local)

### `listBooksByAuthor(authorSlug, countryCode)` → `Book[]`
Flujo:
1. `getAuthorCategoryBySlug(authorSlug)` → obtiene `category.id`
2. `listProducts({ category_id: [category.id] })` → filtra libros
3. Fallback: `collection_handle=authorSlug` (legacy)
4. Fallback final: filtro por nombre de autor en todos los libros

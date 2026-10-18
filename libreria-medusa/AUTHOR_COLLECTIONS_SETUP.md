# Author Collections Setup

Este documento describe cómo se han configurado los autores como colecciones en Medusa.

## Cambios Realizados

### Backend (apps/backend)

Se crearon 3 scripts de migración para gestionar autores como colecciones:

1. **`src/migration-scripts/authors-collections-seed.ts`**
   - Crea una colección para cada autor
   - Almacena información del autor en metadata: país, año de nacimiento, año de muerte, biografía

2. **`src/migration-scripts/books-products-seed.ts`**
   - Crea todos los libros como productos en Medusa
   - Almacena información del libro en metadata: autor, editorial, año, país, páginas, ISBN, etc.

3. **`src/migration-scripts/link-books-to-authors.ts`**
   - Vincula cada libro con la colección de su autor
   - Usa el handle del producto para identificar al autor correspondiente

### Frontend (apps/storefront)

Se crearon/actualizaron los siguientes archivos:

1. **`src/modules/literaria/data/medusa-client.ts`**
   - Cliente para consultar autores (colecciones) desde la API de Medusa
   - Funciones: `getAuthors()`, `getAuthorBySlug()`, `getBooksByAuthor()`

2. **`src/modules/literaria/lib/data.ts`**
   - Nuevas funciones: `getAllAuthors()`, `getAuthor()`
   - `listBooksByAuthor()` ahora consulta colecciones de Medusa con fallback a filtro por nombre
   - Todas las funciones tienen fallback a datos locales si Medusa no está disponible

3. **`src/app/[countryCode]/(main)/autor/[slug]/page.tsx`**
   - Actualizada para usar `getAllAuthors()` y `getAuthor()` de Medusa
   - Sigue funcionando con datos locales si Medusa no está disponible

## Instalación

### 1. Asegúrate de que el backend esté ejecutándose
```bash
cd apps/backend
pnpm dev
```

### 2. Ejecuta los scripts de migración en orden

#### Crear colecciones de autores
```bash
cd apps/backend
pnpm medusa db:seed -f src/migration-scripts/authors-collections-seed.ts
```

#### Crear libros como productos
```bash
cd apps/backend
pnpm medusa db:seed -f src/migration-scripts/books-products-seed.ts
```

#### Vincular libros con autores
```bash
cd apps/backend
pnpm medusa db:seed -f src/migration-scripts/link-books-to-authors.ts
```

### 3. Inicia el frontend
```bash
cd apps/storefront
pnpm dev
```

## Verificación

1. **En el Admin de Medusa** (`http://localhost:9000/app`):
   - Ir a Products → Collections
   - Deberías ver una colección para cada autor
   - Hacer clic en una colección para ver sus productos (libros)

2. **En el Storefront** (`http://localhost:8000`):
   - Navegar a `/autor/[slug]` (ej: `/autor/monica-ojeda`)
   - Los datos pueden venir de Medusa o del fallback local

## Estructura de Datos

### Colección de Autor (en Medusa)
```json
{
  "id": "col_...",
  "handle": "monica-ojeda",
  "title": "Mónica Ojeda",
  "metadata": {
    "country": "EC",
    "born": 1988,
    "died": null,
    "bio": "Narradora ecuatoriana..."
  }
}
```

### Producto Libro (en Medusa)
```json
{
  "id": "prod_...",
  "handle": "mandibula",
  "title": "Mandíbula",
  "metadata": {
    "author": "Mónica Ojeda",
    "authorSlug": "monica-ojeda",
    "publisher": "Páginas de Espuma",
    "year": 2018,
    "country": "EC",
    "pages": 280,
    "genre": "Ficción",
    "isbn": "978-84-8393-242-8",
    "format": "Tapa blanda",
    "language": "Español"
  }
}
```

## Fallback a Datos Locales

Las funciones están diseñadas para tener fallback a datos locales (`src/modules/literaria/data/books.ts`) si:
- Medusa no está disponible
- Las colecciones o productos no se han sincronizado
- Hay errores en la API

Esto asegura que el sitio siga funcionando incluso si hay problemas con el backend.

## Próximos Pasos

- [ ] Agregar interfaz admin para crear/editar autores directamente en el dashboard
- [ ] Sincronizar automáticamente nuevos autores y libros
- [ ] Implementar búsqueda y filtrado por autor
- [ ] Agregar estadísticas de autores (cantidad de libros, etc.)

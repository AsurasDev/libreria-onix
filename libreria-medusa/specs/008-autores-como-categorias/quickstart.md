# Quickstart: Validación de Autores como Categorías

**Feature**: 008-autores-como-categorias
**Date**: 2026-06-19

---

## Prerequisitos

- Backend Medusa corriendo en `http://localhost:9000`
- Storefront corriendo en `http://localhost:8000`
- Autores previamente en colecciones (seed `authors-collections-seed.ts` ejecutado)
- Variables de entorno configuradas: `NEXT_PUBLIC_MEDUSA_BACKEND_URL`, `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`

---

## Escenario 1: Migración ejecutada correctamente

### Setup
```bash
# Ejecutar desde apps/backend
pnpm medusa db:seed -f src/migration-scripts/authors-categories-migration.ts
```

### Verificación backend
```bash
curl -s "http://localhost:9000/store/product-categories?parent_category_handle=autores&fields=id,name,handle&limit=30" \
  -H "x-publishable-api-key: $PUB_KEY" | jq '.product_categories | length'
# Esperado: ≥ 19 (todos los autores migrados)
```

```bash
curl -s "http://localhost:9000/store/product-categories?handle=juan-rulfo&fields=id,name,handle,image_url,metadata" \
  -H "x-publishable-api-key: $PUB_KEY" | jq '.product_categories[0]'
# Esperado: objeto con name="Juan Rulfo", metadata.country="MX", metadata.born=1917
```

### Verificación de libros por autor
```bash
# Primero obtener el ID de la categoría
CAT_ID=$(curl -s "http://localhost:9000/store/product-categories?handle=roberto-bolano&fields=id" \
  -H "x-publishable-api-key: $PUB_KEY" | jq -r '.product_categories[0].id')

curl -s "http://localhost:9000/store/products?category_id[]=$CAT_ID&fields=id,title&limit=10" \
  -H "x-publishable-api-key: $PUB_KEY" | jq '.products | map(.title)'
# Esperado: array con los libros de Bolaño
```

---

## Escenario 2: Storefront muestra autores con imagen

### Prerequisito adicional
Un autor debe tener `image_url` configurado (puede ser vía admin panel o via metadata).

### Pasos
1. Ir a `http://localhost:8000/co/autor`
2. Verificar: grid de autores con fotos donde existan
3. Ir a `http://localhost:8000/co/autor/roberto-bolano`
4. Verificar: página de autor carga correctamente con bio, libros, y foto (si está configurada)

### Pasos con imagen ausente
1. Ir a `http://localhost:8000/co/autor/juan-rulfo` (asumiendo sin imagen)
2. Verificar: placeholder o ausencia elegante — sin elementos rotos, sin errores en consola

---

## Escenario 3: Idempotencia del script de migración

```bash
# Ejecutar el script dos veces seguidas
pnpm medusa db:seed -f src/migration-scripts/authors-categories-migration.ts
pnpm medusa db:seed -f src/migration-scripts/authors-categories-migration.ts
# Esperado: segunda ejecución reporta "ya existe; omitido" para cada autor
# Sin duplicados en categories API
```

---

## Escenario 4: Fallback cuando backend no disponible

1. Detener el backend
2. Recargar `http://localhost:8000/co/autor`
3. Esperado: página carga con autores del fallback local (`AUTHORS` en `books.ts`)
4. Sin error 500, sin página en blanco

---

## Verificación de URLs sin cambios

Los slugs de autor NO deben cambiar. Verificar que estas URLs siguen funcionando:
- `/co/autor/juan-rulfo`
- `/co/autor/jorge-luis-borges`
- `/co/autor/monica-ojeda`

---

## Señales de éxito

| Verificación | Señal de éxito |
|---|---|
| Script de migración | Log: "Migrated N authors to categories. N products updated." |
| Backend API | `GET /store/product-categories?parent_category_handle=autores` retorna ≥19 categorías |
| Storefront autores | Página `/autor` carga lista de autores sin errores |
| Storefront autor individual | Página `/autor/[slug]` muestra bio + libros del autor |
| Imagen de autor | `ImageSlot` muestra imagen cuando `image_url` o `metadata.image` está presente |
| Idempotencia | Segunda ejecución del script no crea duplicados |
| Fallback resiliente | Storefront funciona sin backend usando datos locales |

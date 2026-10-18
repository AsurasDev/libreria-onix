# Phase 1 — Quickstart: validación end-to-end

Guía para validar la feature tras implementar. No contiene código de implementación.

## Prerrequisitos

- Backend Medusa corriendo (local: `npm run dev -w apps/backend`; o cloud desplegado).
- Storefront corriendo (`npm run dev -w apps/storefront`) con
  `NEXT_PUBLIC_MEDUSA_BACKEND_URL` apuntando al backend correcto.
- `tsc --noEmit` limpio en ambos apps (constitución §II).

## Paso 1 — Sembrar datos (backend)

```bash
# desde apps/backend
npx medusa db:seed -f ./src/migration-scripts/publishers-categories-seed.ts
npx medusa db:seed -f ./src/migration-scripts/authors-collections-seed.ts   # ahora con image
```

Esperado: log "Created N publisher categories under 'Editoriales'" y autores con `image`.
El script de editoriales es idempotente: si "Editoriales" ya existe, no la duplica.

## Paso 2 — Verificar el camino de datos (Store API)

```bash
curl -s "$BACKEND_URL/store/product-categories?handle=anagrama" | jq '.product_categories[0].metadata'
# → { logo, city, since, type, blurb }
curl -s "$BACKEND_URL/store/collections/monica-ojeda" | jq '.collection.metadata.image'
# → URL de la foto
```

## Paso 3 — Validación visual en navegador

Recorrer y comprobar (SC-001..SC-003, SC-006):

| Vista | Ruta | Qué verificar |
|---|---|---|
| Home destacada | `/co` (#destacado) | Logo de la editorial del libro destacado y foto del autor; placeholder donde no haya dato |
| Índice editoriales | `/co/editorial` | Logos en la grilla; placeholder cuadrado donde falte |
| Perfil editorial | `/co/editorial/anagrama` | Ficha (ciudad, año, tipo, blurb) + grilla "otras editoriales" con logos |
| Índice autores | `/co/autor` | Fotos en la grilla; placeholder círculo donde falte |
| Perfil autor | `/co/autor/monica-ojeda` | Foto + grilla "otros autores" |

Criterio: 0 imágenes rotas; donde hay dato se ve la imagen, donde no, el placeholder de marca.

## Paso 4 — Resiliencia (SC-005)

Detener el backend y recargar `/co/editorial` y `/co/autor`: las páginas siguen navegables con
datos de respaldo y placeholders, sin error visible.

## Paso 5 — Despliegue a Medusa Cloud (principio VI, FR-010)

```bash
npm run build                       # confirmar build verde local (ambos apps)
mcloud deploy --app backend         # desplegar backend
mcloud status                       # salud del deploy
mcloud logs --app backend           # confirmar arranque sin errores
# ejecutar los seeds del Paso 1 contra la BD de producción
```

Tras desplegar: confirmar que `NEXT_PUBLIC_MEDUSA_BACKEND_URL` del storefront apunta al backend
cloud y repetir el Paso 3 contra el entorno desplegado.

## Definición de hecho

- [ ] `tsc --noEmit` limpio en backend y storefront.
- [ ] Logos de editorial visibles en las 4 vistas donde hay dato; placeholder donde no.
- [ ] Fotos de autor visibles en las 3 vistas donde hay dato; placeholder donde no.
- [ ] Filtrado por género sin cambios (SC-004).
- [ ] Vistas navegables con backend caído (SC-005).
- [ ] Backend desplegado con `mcloud` y validado en navegador.

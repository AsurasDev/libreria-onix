# Research: Store Metadata Texts

**Feature**: 005-store-metadata-texts | **Date**: 2026-06-20

---

## Pregunta 1: ¿Expone la store API de Medusa v2 el campo `metadata`?

**Decision**: Usar `GET /store?fields=+metadata` con el publishable key existente.

**Rationale**: Medusa v2 usa un sistema de field selectors donde el prefijo `+` añade campos no incluidos por defecto. El mismo patrón ya se usa en este proyecto para product categories (`?fields=id,name,handle,metadata,...`). El endpoint `/store` soporta el mismo mecanismo — basta añadir `+metadata` a los campos solicitados.

**Verification**: Confirmar durante implementación con:
```bash
PUB_KEY=$(grep NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY apps/storefront/.env.local | cut -d= -f2)
curl -s "http://localhost:9000/store?fields=+metadata" \
  -H "x-publishable-api-key: $PUB_KEY" | jq '.store.metadata'
```

**Alternatives considered**:
- Admin API (`GET /admin/store`) con `MEDUSA_API_TOKEN` — rechazado porque requiere una nueva variable de entorno secreta y la store API es suficiente para este caso.
- Variables de entorno build-time (`NEXT_PUBLIC_*`) — rechazado porque elimina la capacidad de editar desde el admin sin redeploy del código (pierde el objetivo del feature).

---

## Pregunta 2: ¿Cómo garantizar fetch en build-time (no por request) en Next.js 15 App Router?

**Decision**: `fetch(..., { cache: 'force-cache' })` en un Server Component.

**Rationale**: En Next.js 15 App Router, el comportamiento por defecto de `fetch` es `no-store` (sin caché). Con `cache: 'force-cache'`, Next.js cachea el resultado indefinidamente durante el build. Para páginas estáticas (sin params dinámicos no estáticos), esto equivale a fetching en build time — el HTML se genera una vez y se sirve como estático. Cuando Vercel hace un redeploy, el build se re-ejecuta y el fetch obtiene los valores actualizados de Medusa.

**Alternatives considered**:
- `unstable_cache` de Next.js — más control pero más verboso; `force-cache` es suficiente aquí.
- `generateStaticParams` en el root layout — no aplica al layout global.
- Variables de entorno — mismo rechazo que en Pregunta 1.

---

## Pregunta 3: ¿Qué 9 textos incluir en el MVP?

**Decision**: Hero (6 campos) + Manifesto (1 campo) + Newsletter (2 campos).

**Rationale**: Son los textos que:
1. El administrador tiene mayor probabilidad de querer cambiar (ubicación, temporada, slogan)
2. Son estables en estructura (siempre un string, sin lógica condicional)
3. No son datos de productos/autores/editoriales (que ya tienen su propio modelo en Medusa)

Los textos de páginas internas (Autores, Editoriales, Búsqueda) y los mensajes de la bolsa/checkout son menos probables de cambiar y se dejan para futuras iteraciones.

| Campo | Ubicación actual | Por qué incluirlo |
|---|---|---|
| `hero_location` | Hero.tsx:31 | Cambia si la tienda se muda |
| `hero_tagline` | Hero.tsx:32 | El año "Desde 2018" envejecerá |
| `hero_season` | Hero.tsx:33 | Cambia cada temporada |
| `hero_subtitle` | Hero.tsx:40-43 | Editorial, puede evolucionar |
| `hero_shipping` | Hero.tsx:47 | Puede cambiar con política de envíos |
| `hero_pickup` | Hero.tsx:48 | Puede cambiar con política de recogida |
| `manifesto_text` | Manifesto.tsx:4-9 | Texto editorial de largo plazo |
| `newsletter_heading` | Newsletter.tsx:16 | Identidad del boletín |
| `newsletter_note` | Newsletter.tsx:32-33 | Fine print legal/UX |

---

## Pregunta 4: ¿Requiere cambios en el backend?

**Decision**: No. Cero cambios en `apps/backend`.

**Rationale**: El administrador edita la metadata de la tienda directamente desde el admin panel de Medusa (sección "Settings > Store" → campo "Metadata"). No se necesitan rutas, workflows ni módulos adicionales en el backend. La metadata es un campo JSON libre gestionado nativamente por Medusa.

**How to edit**: En el admin panel, ir a Settings → Store → editar el campo Metadata y añadir:
```json
{
  "ui_texts": {
    "hero_location": "Bogotá · Calle 70a #4-12",
    "hero_season": "Vol. 08 — Primavera 2027"
  }
}
```
Solo se necesitan incluir los campos que difieren de los defaults.

---

## Conclusiones

1. **API**: `GET /store?fields=+metadata` con publishable key — sin nueva dependencia ni secret
2. **Caching**: `fetch` con `cache: 'force-cache'` — un fetch por build, cero en runtime
3. **Scope**: 9 campos, 1 archivo nuevo, 3 archivos modificados — cumple Principio V
4. **Resilience**: `{ ...DEFAULT_TEXTS, ...ui_texts }` — merge con defaults, nunca undefined
5. **Backend**: Sin cambios — el admin panel de Medusa ya permite editar metadata de la tienda

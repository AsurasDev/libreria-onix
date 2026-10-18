# API Contract: Store Metadata

**Feature**: 005-store-metadata-texts

---

## Endpoint usado

### `GET /store?fields=+metadata`

Obtiene la información de la tienda con el campo `metadata` incluido explícitamente vía field selector de Medusa v2.

**Auth**: Header `x-publishable-api-key: {NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY}`

**Cache**: `fetch(..., { cache: 'force-cache' })` — un resultado por build

---

### Request

```http
GET /store?fields=+metadata
Host: {NEXT_PUBLIC_MEDUSA_BACKEND_URL}
x-publishable-api-key: {NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY}
```

---

### Response (success)

```json
{
  "store": {
    "id": "store_01...",
    "name": "Literaria",
    "default_currency_code": "cop",
    "metadata": {
      "ui_texts": {
        "hero_location": "Bogotá · Calle 70a #4-12",
        "hero_tagline": "Librería independiente · Desde 2018",
        "hero_season": "Vol. 07 — Otoño 2026",
        "hero_subtitle": "Una librería sobre lo que se escribe...",
        "hero_shipping": "Envíos a toda Colombia",
        "hero_pickup": "Recogida en tienda — gratis",
        "manifesto_text": "Creemos en los libros que se quedan...",
        "newsletter_heading": "Boletín Literaria: una lectura semanal a tu correo.",
        "newsletter_note": "Una vez por semana · sin spam · Cancelas cuando quieras."
      }
    }
  }
}
```

**Nota**: `metadata` puede ser `null` si la tienda no tiene metadata configurada. `metadata.ui_texts` puede ser un objeto parcial — los campos ausentes se complementan con `DEFAULT_TEXTS`.

---

### Response (error / backend no disponible)

```
Network error, timeout, or non-2xx status
```

**Comportamiento del storefront**: `getStoreTexts()` captura el error, emite un `console.warn` en el log del build, y retorna `DEFAULT_TEXTS`. El build nunca falla.

---

## Contrato interno del módulo `store-texts.ts`

### `getStoreTexts(): Promise<StoreTexts>`

```typescript
// Garantías:
// - Nunca lanza excepción
// - Siempre retorna un objeto StoreTexts completo (sin campos undefined)
// - En caso de fallo: retorna DEFAULT_TEXTS con log de advertencia
// - En caso de campos ausentes en ui_texts: usa DEFAULT_TEXTS para esos campos
```

### `DEFAULT_TEXTS: StoreTexts`

Constante exportada con todos los valores de fallback. Idéntica a los strings actualmente hardcodeados en Hero.tsx, Manifesto.tsx y Newsletter.tsx.

---

## Configuración en el Admin Panel

El administrador edita la metadata de la tienda desde:

**Medusa Admin → Settings → Store → Metadata (JSON field)**

Formato esperado (solo incluir los campos a sobreescribir):

```json
{
  "ui_texts": {
    "hero_season": "Vol. 08 — Primavera 2027"
  }
}
```

Los campos no incluidos usan los valores de `DEFAULT_TEXTS`.

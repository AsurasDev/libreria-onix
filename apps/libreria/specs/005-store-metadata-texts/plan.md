# Implementation Plan: Store Metadata Texts

**Branch**: `005-store-metadata-texts` | **Date**: 2026-06-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-store-metadata-texts/spec.md`

## Summary

Leer un conjunto de textos de la UI desde la metadata de la tienda de Medusa (`metadata.ui_texts.*`) en tiempo de build del storefront, de modo que el administrador pueda cambiarlos desde el admin panel y verlos publicados tras un redeploy — sin tocar el código fuente ni añadir latencia en runtime.

El cambio se limita a `frontends/literaria`: un nuevo módulo `store-texts.ts` (fetch + tipos + fallbacks) y tres templates modificados (Hero, Manifesto, Newsletter) que reciben los textos como props desde la home page.

## Technical Context

**Language/Version**: TypeScript strict (Next.js 15, Node.js ≥ 20)

**Primary Dependencies**: Medusa v2 store API (`GET /store?fields=+metadata`), Next.js 15 App Router Server Components, `fetch` nativo con `cache: 'force-cache'`

**Storage**: Medusa Store metadata (`metadata.ui_texts` object) — escrito desde el admin panel, leído por el storefront

**Testing**: Validación manual en dev + build TypeScript sin errores

**Target Platform**: Storefront → Vercel; backend en Medusa Cloud

**Project Type**: E-commerce monorepo (backend + frontends/literaria)

**Performance Goals**: Cero peticiones al backend en runtime para textos — 100% servidos desde HTML estático generado en build.

**Constraints**: Solo `frontends/literaria` cambia. No nuevas dependencias. Sin acceso directo a BD. TypeScript strict.

**Scale/Scope**: 9 campos de texto en la primera iteración.

## Constitution Check

| Principio | Estado | Notas |
|---|---|---|
| I. Design Fidelity | ✅ PASS | Solo cambia contenido de texto, no layout ni tokens visuales. |
| II. Type Safety | ✅ PASS | Interfaz `StoreTexts` tipada; fallbacks garantizan no-null. |
| III. Monorepo Architecture | ✅ PASS | Solo `frontends/literaria` — ningún cambio en backend. |
| IV. Commerce-First Data Model | ✅ PASS | `metadata` de la tienda es un primitivo nativo de Medusa. |
| V. Simplicity & YAGNI | ✅ PASS | 9 campos, 1 archivo nuevo, 3 archivos modificados. Sin abstracciones especulativas. |
| VI. Medusa Cloud | ✅ PASS | Sin cambios en backend ni variables de entorno nuevas. |
| VII. Data Resilience | ✅ PASS | `DEFAULT_TEXTS` garantiza que el build nunca falle por ausencia de metadata. |

**Re-check post-Phase 1**: ✅ PASS — ninguna enmienda a la constitución necesaria.

## Complexity Tracking

Sin violaciones de principios. No hay tabla de complejidad que registrar.

## Project Structure

### Documentation (this feature)

```text
specs/005-store-metadata-texts/
├── plan.md              ← este archivo
├── spec.md
├── research.md
├── data-model.md
├── contracts/
│   └── store-api.md
├── quickstart.md
└── tasks.md
```

### Source Code (cambios)

```text
frontends/literaria/src/modules/literaria/data/
└── store-texts.ts           ← NUEVO: tipos + fetch + DEFAULT_TEXTS

frontends/literaria/src/modules/literaria/templates/home/
├── Hero.tsx             ← MODIFICADO: recibe StoreTexts como prop
├── Manifesto.tsx        ← MODIFICADO: recibe manifesto_text como prop
└── Newsletter.tsx       ← MODIFICADO: recibe heading/note como props

frontends/literaria/src/app/[countryCode]/(main)/
└── page.tsx             ← MODIFICADO: llama getStoreTexts(), pasa props
```

**Sin cambios en backend.** Los textos se gestionan desde el admin panel de Medusa.

---

## Phase 0: Research

Completado. Ver [research.md](research.md).

**Resoluciones clave**:
- ✅ `GET /store?fields=+metadata` expone `metadata` vía el selector de campos de Medusa v2
- ✅ El `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` existente es suficiente — sin nueva clave de admin
- ✅ Next.js `fetch` con `cache: 'force-cache'` produce comportamiento build-time para páginas estáticas
- ✅ Los 9 campos del MVP cubren Hero (6), Manifesto (1) y Newsletter (2)
- ✅ Los templates existentes ya son Server Components — solo añadir prop, no cambiar arquitectura

---

## Phase 1: Design

### 1A. Módulo `store-texts.ts`

```typescript
export interface StoreTexts {
  hero_location: string;      // "Bogotá · Calle 70a #4-12"
  hero_tagline: string;       // "Librería independiente · Desde 2018"
  hero_season: string;        // "Vol. 07 — Otoño 2026"
  hero_subtitle: string;      // párrafo de misión
  hero_shipping: string;      // "Envíos a toda Colombia"
  hero_pickup: string;        // "Recogida en tienda — gratis"
  manifesto_text: string;     // párrafo del manifiesto
  newsletter_heading: string; // heading de la sección newsletter
  newsletter_note: string;    // nota pequeña bajo el formulario
}

export const DEFAULT_TEXTS: StoreTexts = { /* valores actuales hardcodeados */ }

// Nunca lanza excepción; retorna DEFAULT_TEXTS si el backend falla
export async function getStoreTexts(): Promise<StoreTexts>
```

**Flujo de `getStoreTexts()`:**
```
1. fetch /store?fields=+metadata (cache: 'force-cache', publishable key)
2. extraer store.metadata — castear a Record<string, unknown> con comentario
   (Medusa SDK lo tipifica como unknown; ver Constitución §II — tipo aserción documentada)
3. extraer ui_texts = metadata.ui_texts as Record<string, unknown> | undefined
4. merge con guarda de vacíos: por cada clave de DEFAULT_TEXTS,
   usar ui_texts[key] || DEFAULT_TEXTS[key]
   → cubre: campo ausente, null, y "" (string vacío)
   → { ...DEFAULT_TEXTS, ...ui_texts } NO cubre "" ni null
5. catch → console.warn en build log → return DEFAULT_TEXTS
```

### 1B. Home page — punto de entrada

```typescript
// page.tsx
const texts = await getStoreTexts()
<Hero texts={texts} ... />
<Manifesto text={texts.manifesto_text} ... />
<Newsletter heading={texts.newsletter_heading} note={texts.newsletter_note} ... />
```

### 1C. Templates — cambio de props

**Hero.tsx**: Añadir `texts: StoreTexts`. Reemplazar 6 strings hardcodeados.
**Manifesto.tsx**: Añadir `text: string`. Reemplazar el párrafo del manifiesto.
**Newsletter.tsx**: Añadir `heading: string`, `note: string`. Reemplazar 2 strings.

---

## Artifacts generated

| Artifact | Path |
|---|---|
| Research | [research.md](research.md) |
| Data Model | [data-model.md](data-model.md) |
| API Contracts | [contracts/store-api.md](contracts/store-api.md) |
| Quickstart | [quickstart.md](quickstart.md) |

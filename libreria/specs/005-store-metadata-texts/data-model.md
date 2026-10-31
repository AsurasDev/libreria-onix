# Data Model: Store Metadata Texts

**Feature**: 005-store-metadata-texts

---

## Entidades

### 1. `StoreTexts` (TypeScript interface)

Representa el conjunto de textos configurables expuesto al storefront. Vive en `frontends/literaria/src/modules/literaria/data/store-texts.ts`.

```typescript
export interface StoreTexts {
  // Hero section
  hero_location: string;      // Dirección física de la tienda
  hero_tagline: string;       // Tagline breve con año de fundación
  hero_season: string;        // Indicador de volumen/temporada
  hero_subtitle: string;      // Párrafo de misión/descripción de la tienda
  hero_shipping: string;      // Texto de política de envíos
  hero_pickup: string;        // Texto de política de recogida en tienda

  // Manifesto section
  manifesto_text: string;     // Párrafo completo del manifiesto editorial

  // Newsletter section
  newsletter_heading: string; // Heading de la sección de newsletter
  newsletter_note: string;    // Nota pequeña (frecuencia, spam, cancelación)
}
```

**Invariantes:**
- Todos los campos son `string` — nunca `undefined` ni `null`
- La función `getStoreTexts()` garantiza esto mediante merge con `DEFAULT_TEXTS`

---

### 2. `DEFAULT_TEXTS` (constante)

Fallback que replica exactamente los valores actualmente hardcodeados en los templates. Permite que el build funcione sin backend.

```typescript
export const DEFAULT_TEXTS: StoreTexts = {
  hero_location: "Bogotá · Calle 70a #4-12",
  hero_tagline: "Librería independiente · Desde 2018",
  hero_season: "Vol. 07 — Otoño 2026",
  hero_subtitle: "Una librería sobre lo que se escribe, lo que se piensa y lo que todavía no tiene nombre. Curaduría de ficción, ensayo y poesía contemporánea, con énfasis en voces latinoamericanas.",
  hero_shipping: "Envíos a toda Colombia",
  hero_pickup: "Recogida en tienda — gratis",
  manifesto_text: "Creemos en los libros que se quedan; en los párrafos que se subrayan dos veces; en las librerías que venden recomiendan. Nada se vende sin haberlo leído.",
  newsletter_heading: "Boletín Literaria: una lectura semanal a tu correo.",
  newsletter_note: "Una vez por semana · sin spam · Cancelas cuando quieras.",
}
```

---

### 3. `ui_texts` object (Medusa Store Metadata)

Objeto JSON almacenado en `store.metadata.ui_texts` en la base de datos de Medusa. El administrador lo edita desde el panel de admin.

**Convención de nombres**: todos los campos usan prefijo `{sección}_{campo}` para facilitar la lectura en el admin panel.

**Subset válido**: El admin solo necesita incluir los campos que difieren de los defaults. Campos ausentes se complementan con `DEFAULT_TEXTS`.

**Ejemplo de metadata en Medusa:**
```json
{
  "ui_texts": {
    "hero_season": "Vol. 08 — Primavera 2027",
    "hero_shipping": "Envíos a toda Colombia · 3-5 días hábiles"
  }
}
```

---

## Flujo de datos

```
Admin Panel (Medusa)
  └─ edita store.metadata.ui_texts
       │
       ▼
Medusa Backend (PostgreSQL)
  └─ store.metadata almacena el JSON
       │
       ▼ (en build time, vía fetch con cache: 'force-cache')
getStoreTexts() en store-texts.ts
  └─ GET /store?fields=+metadata
  └─ extrae metadata.ui_texts
  └─ merge { ...DEFAULT_TEXTS, ...ui_texts }
       │
       ▼ (Server Component en tiempo de build)
page.tsx (home)
  └─ pasa StoreTexts como props a:
       ├─ Hero.tsx (6 campos)
       ├─ Manifesto.tsx (1 campo)
       └─ Newsletter.tsx (2 campos)
       │
       ▼
HTML estático servido al visitante (cero peticiones adicionales)
```

---

## Campos no incluidos en esta iteración

Los siguientes textos hardcodeados quedan **fuera del scope** (por Principio V — YAGNI):

| Texto | Ubicación | Razón de exclusión |
|---|---|---|
| Headings de páginas internas ("Quiénes escriben.", etc.) | autor/page.tsx, editorial/page.tsx | Bajo riesgo de cambio; pocas palabras |
| Textos de la bolsa/checkout | bolsa/page.tsx | Pueden tener implicaciones legales; mejor via i18n futuro |
| Trust signals del checkout | bolsa/page.tsx | Relacionados con política de negocio; futuro feature |
| Títulos SEO/metadata | layout.tsx | Candidates para un feature SEO dedicado |
| Textos de navegación | nav/index.tsx | Cambio raro; riesgo de rotura de UX |

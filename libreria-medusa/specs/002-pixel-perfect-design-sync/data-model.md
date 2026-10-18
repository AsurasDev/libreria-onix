# Data Model: Alineación pixel-perfect con el bundle de diseño canónico

**Fase 1** · Branch `002-pixel-perfect-design-sync` · 2026-06-12

Sin cambios de esquema en el backend (Medusa). Solo se extienden tipos del storefront y campos
opcionales de `metadata` (extensión permitida por el principio IV — los autores ya son
Collections con metadata).

## Entidades modificadas

### Tweaks (preferencias de personalización)

| Campo | Tipo | Cambio | Notas |
|---|---|---|---|
| `palette` | clave de paleta | valores nuevos | una de las 12 claves claras; default `cream` |
| `heroLogo` | variante | default cambia | `tinta` (antes `asterisco`); mismas 8 variantes |
| `brandScale` | number 0.8–2.4 | **nuevo** | → `--brand-scale`; default 1 |
| (storage) | localStorage key | `literaria-tweaks-v4` | `v3` pasa a la lista de claves purgadas; valores fuera de catálogo/rango → default |

### Paleta (constante de UI, `TweaksPanel.tsx`)

12 instancias exactas del bundle (`shared.jsx` L93-105). Estructura por instancia:

```ts
{ key: string; colors: [string, string, string, string];   // swatch del panel
  tokens: { bg; fg; "fg-soft"; "fg-muted"; accent; alt; gold } }  // hex exactos
```

Validación: `key` única; los 7 tokens presentes; sin paletas adicionales.

### Author (`data/books.ts` + `AuthorCollection` en `data/medusa-client.ts`)

| Campo | Tipo | Cambio | Fuente |
|---|---|---|---|
| `image` | `string?` (URL) | **nuevo, opcional** | `collection.metadata.image` en Medusa; ausente en datos locales por defecto |

Regla: sin `image` → `ImageSlot` renderiza placeholder rayado con etiqueta "Foto". Nunca un
`<img>` roto.

### Publisher (`data/books.ts`, estático + derivado de `metadata.publisher` de productos)

| Campo | Tipo | Cambio | Fuente |
|---|---|---|---|
| `type` | `string` | **nuevo** | copiado del bundle (`shared.jsx` L61-67), p. ej. "Independiente · Narrativa y ensayo"; alimenta el badge |
| `logo` | `string?` (URL) | **nuevo, opcional** | sin valor por defecto; placeholder "Logo" si falta |

### Book

Sin cambios de campos. `genre`, `publisher` y `format` (ya presentes vía `book-adapter.ts`) pasan
a alimentar los filtros del catálogo; deben estar poblados o derivarse a "—" estable para que el
filtro no produzca categorías fantasma.

## Entidades nuevas

### ImageSlot (componente presentacional, sin persistencia)

```ts
type ImageSlotProps = {
  src?: string          // URL de la imagen; undefined → placeholder rayado
  alt: string
  shape: "circle" | "rounded"   // circle: fotos de personas; rounded (radius 4): logos
  size?: number         // px, default 56 (52–56 en grillas según contexto del prototipo)
  label?: string        // texto del placeholder: "Foto" | "Logo"
}
```

Estados: `con imagen` (cover para circle, contain para rounded) | `placeholder` (franjas
diagonales + etiqueta mono). No hay estado de error: `onError` del `<img>` cae a placeholder.

## Estados y transiciones relevantes

- **Catálogo filtrado**: `(filtros, orden, vista) → lista derivada en memoria`; `visibles`
  arranca en 12, +12 por intersección del sentinel; `visibles ≥ lista.length` → mensaje fin de
  catálogo; cambiar cualquier filtro/orden resetea `visibles` a 12.
- **Pedido (timeline de cuenta)**: presentación de los estados existentes de Medusa mapeados a
  confirmado → despachado → entregado (solo lectura; sin estados nuevos en backend).

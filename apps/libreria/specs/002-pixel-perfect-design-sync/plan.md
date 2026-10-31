# Implementation Plan: Alineación pixel-perfect con el bundle de diseño canónico

**Branch**: `002-pixel-perfect-design-sync` | **Date**: 2026-06-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-pixel-perfect-design-sync/spec.md`

## Summary

Cerrar las 13 brechas entre el storefront actual y el bundle de diseño canónico (constitución
v1.1.1, extraído en `/tmp/design-bundle/librer-a/`): migrar el sistema de paletas a las 12 claras
con Crema por defecto, logo "tinta", nav simplificado no fijo con tweak `brandScale`, scroll
infinito con filtros en catálogo, búsqueda con tabs, image slots con datos reales, y re-skin de
bolsa/checkout y cuenta sin tocar la lógica de Medusa/Stripe. Enfoque: portar valores y patrones
de los prototipos (`shared.jsx`, `styles.css`, `shop.css`) a los componentes y hojas de estilo
existentes del módulo literaria — sin dependencias nuevas ni cambios de backend.

## Technical Context

**Language/Version**: TypeScript 5 strict (ambas apps), Node.js ≥ 20

**Primary Dependencies**: Next.js 15 (App Router), React 19, Tailwind CSS 3 (solo utilidades de
layout), Medusa JS SDK; sin dependencias nuevas

**Storage**: preferencias de tweaks en `localStorage` (bump de clave `literaria-tweaks-v3` →
`literaria-tweaks-v4`); datos de catálogo vía Medusa v2 con fallback estático local

**Testing**: `tsc --noEmit` + `npm run build` (Turborepo) + verificación visual en navegador
contra prototipos del bundle (no hay suite de tests frontend)

**Target Platform**: storefront web (Vercel / Medusa Cloud storefront), navegadores evergreen

**Project Type**: monorepo Turborepo — solo se modifica `frontends/literaria`

**Performance Goals**: sin regresión de carga; scroll infinito carga lotes de 8–12 libros sin
jank; animaciones gobernadas por `--motion` (off/subtle/rich/max)

**Constraints**: pixel-perfect contra los prototipos del bundle (principio I); cero errores TS
(principio II); no tocar server actions de pago/checkout ni módulos de Medusa; primera pintura ya
en paleta Crema (sin FOUC)

**Scale/Scope**: 8 vistas (home, catálogo/colección, producto, autor, editorial, búsqueda, bolsa,
cuenta), ~15 componentes existentes a ajustar, 1 componente nuevo (`ImageSlot`), 2 hojas de
estilo, panel de tweaks

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Estado | Nota |
|---|---|---|
| I. Design Fidelity & Literaria | ✅ PASS | La feature ejecuta el principio: alinea contra el bundle canónico fijado en la constitución; todos los valores salen del Tweaks token set |
| II. Type Safety | ✅ PASS | Solo TS estricto; `tsc --noEmit` y build como gates de cada tarea |
| III. Monorepo Architecture | ✅ PASS | Cambios confinados a `frontends/literaria`; sin paquetes nuevos |
| IV. Commerce-First Data Model | ✅ PASS | Imagen de autor = `metadata.image` de la Collection (extensión de metadata permitida); editoriales siguen siendo datos derivados/estáticos como hoy; sin acceso directo a BD |
| V. Simplicity & YAGNI | ✅ PASS | Un único componente nuevo (`ImageSlot`) exigido por el spec; el resto son ediciones de archivos existentes |
| VI. Medusa Cloud | ✅ PASS | Sin cambios de backend ni de despliegue |
| VII. Data Resilience | ✅ PASS | Se preserva el patrón de fallback en `lib/data.ts`; rutas de compra siguen fallando en voz alta |

**Re-check post-Phase 1**: ✅ PASS — el diseño (research + data-model) no introdujo violaciones;
Complexity Tracking queda vacío.

## Project Structure

### Documentation (this feature)

```text
specs/002-pixel-perfect-design-sync/
├── spec.md              # Especificación (hecha)
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones y patrones extraídos del bundle
├── data-model.md        # Fase 1: entidades y campos nuevos
├── quickstart.md        # Fase 1: guía de validación manual
├── checklists/
│   └── requirements.md  # Checklist de calidad del spec (hecho)
└── tasks.md             # Fase 2 (/speckit-tasks)
```

(Sin `contracts/`: la feature no expone interfaces nuevas — es re-skin de UI sobre las APIs
Medusa existentes.)

### Source Code (repository root)

```text
frontends/literaria/src/
├── styles/
│   ├── literaria.css            # tokens :root → Crema; nav absolute; estilos nuevos de home
│   └── literaria-shop.css       # estilos portados de shop.css: filtros, badges, timeline, checkout
├── modules/literaria/
│   ├── components/
│   │   ├── TweaksPanel.tsx      # 12 paletas claras, DEFAULTS nuevos, brandScale, storage v4
│   │   ├── Nav.tsx              # links Autores·Editoriales + Cuenta; --brand-scale
│   │   ├── Footer.tsx           # FooterSearch → abre overlay
│   │   ├── FooterSearch.tsx     # dispatch literaria:open-search
│   │   ├── Marquee.tsx          # términos enlazados
│   │   ├── Shell.tsx            # escucha literaria:open-search con query inicial
│   │   └── ImageSlot.tsx        # NUEVO: slot visual circle/rounded con placeholder rayado
│   ├── templates/
│   │   ├── home/Featured.tsx    # foto autor + logo editorial enlazados
│   │   ├── collection/CollectionView.tsx  # scroll infinito + filtros + toggle vista
│   │   └── search/SearchView.tsx          # tabs, grupos, placeholders rotativos, vacío
│   ├── lib/
│   │   ├── data.ts              # exponer imagen de autor / tipo y logo de editorial
│   │   └── book-adapter.ts      # sin cambios estructurales (verificar campos)
│   └── data/
│       ├── books.ts             # PUBLISHERS: + type, + logo?; AUTHORS: + image?
│       └── medusa-client.ts     # AuthorCollection.metadata: + image?
└── app/[countryCode]/
    ├── (main)/account/**        # re-skin login + dashboard (resumen, pedidos timeline, direcciones, perfil)
    ├── (main)/bolsa/            # re-skin bolsa (lista items, resumen sticky, vacío)
    └── (checkout)/checkout/     # re-skin visual de secciones; server actions intactas
```

**Structure Decision**: se mantiene la estructura existente del módulo literaria (constitución
III); todo cambio es edición in-place salvo `ImageSlot.tsx`.

## Implementation Phases

1. **P1 — Tokens y chrome global** (US1): paletas/DEFAULTS/brandScale/storage-v4 en
   `TweaksPanel.tsx`; `:root` Crema en `literaria.css`; Nav (links, absolute, Cuenta,
   `--brand-scale`); HeroLogo default `tinta`; Marquee/Featured enlazados; `ImageSlot` +
   integración en Featured. Verificación visual de home.
2. **P2 — Descubrimiento** (US2): CollectionView (scroll infinito, filtros género/editorial/
   formato, orden, toggle grid/lista, fin de catálogo); badges de tipo editorial; ImageSlot en
   perfiles autor/editorial y grillas "otros"; SearchView (tabs, grupos, placeholders rotativos,
   estado vacío); FooterSearch → overlay. Verificación visual por página.
3. **P3 — Bolsa/checkout** (US3): port de clases de `shop.css` del bundle a
   `literaria-shop.css`; re-skin de `/bolsa` y `/checkout` (composición, resumen sticky, estado
   vacío) sin tocar server actions. Checkout de prueba end-to-end.
4. **P4 — Cuenta** (US4): re-skin de `account/@login` y `@dashboard` (resumen, pedidos con
   timeline, direcciones, perfil) con la estética del prototipo `cuenta.html`.
5. **Cierre**: `npm run build` + `tsc --noEmit`; barrido visual completo contra prototipos y
   screenshots; quickstart.md ejecutado.

## Key Design Decisions

Detalladas con alternativas en [research.md](./research.md). Resumen:

- **D1**: tokens `:root` de `literaria.css` pasan a Crema (los valores que el prototipo aplica
  vía `applyTweaks` con `TWEAKS_DEFAULTS`) — evita FOUC sin scripts inline.
- **D2**: storage key `literaria-tweaks-v4` + descarte de valores no reconocidos al hidratar
  (paleta guardada que no exista en las 12 → defaults).
- **D3**: `ImageSlot` es presentacional puro (shape `circle`/`rounded`, `src?`, placeholder
  rayado CSS); los datos llegan por props desde server components — sin drag-and-drop ni
  localStorage (decisión de producto).
- **D4**: scroll infinito client-side sobre la lista ya cargada (el catálogo completo ≤200
  productos ya se trae en una llamada), revelando lotes de 12 con sentinel IntersectionObserver —
  replica el patrón de `coleccion.jsx` sin tocar la capa de datos.
- **D5**: re-skin de cuenta/checkout = sustituir clases y estructura JSX de presentación,
  manteniendo formularios, hooks y server actions de Medusa intactos.

## Complexity Tracking

Sin violaciones constitucionales que justificar.

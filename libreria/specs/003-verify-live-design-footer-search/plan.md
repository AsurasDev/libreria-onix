# Implementation Plan: Verificación pixel-perfect vs diseño en vivo + trigger del buscador del pie

**Branch**: `003-verify-live-design-footer-search` | **Date**: 2026-06-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-verify-live-design-footer-search/spec.md`

## Summary

Cerrar la única brecha visual detectada al verificar el storefront contra el proyecto **en vivo** de
Claude Design "Librería" (conector MCP `claude_design`): portar las reglas
`.footer-find__form--trigger` (y la base `button.footer-find__form`) desde el `styles.css` del diseño
en vivo a `frontends/literaria/src/styles/literaria.css`, para que el botón del buscador universal del pie
de la home se renderice idéntico al prototipo. Corrección ya aplicada en commit `437da58` (PR #2).

## Technical Context

**Language/Version**: TypeScript 5 strict, CSS (sin JS nuevo)

**Primary Dependencies**: Next.js 15 App Router, React 19, Tailwind CSS 3 (solo layout); sin
dependencias nuevas

**Storage**: N/A

**Testing**: `npm run build` (Turborepo) + verificación visual en navegador contra el proyecto en vivo
vía conector MCP `claude_design`

**Target Platform**: storefront web (Vercel / Medusa Cloud storefront)

**Project Type**: monorepo Turborepo — solo `frontends/literaria`

**Performance Goals**: sin impacto (solo se añaden reglas CSS estáticas)

**Constraints**: pixel-perfect contra el diseño en vivo (principio I); cero errores de build (principio
II); brecha única — no tocar otras vistas ni lógica

**Scale/Scope**: 1 archivo CSS, ~6 reglas portadas literalmente del `styles.css` en vivo

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Estado | Nota |
|---|---|---|
| I. Design Fidelity & Literaria | ✅ PASS | Ejecuta el principio: cierra la última diferencia contra la fuente canónica (ahora la versión en vivo); valores tomados del `styles.css` en vivo |
| II. Type Safety | ✅ PASS | Solo CSS; `npm run build` como gate |
| III. Monorepo Architecture | ✅ PASS | Confinado a `frontends/literaria` |
| IV. Commerce-First Data Model | ✅ PASS | Sin datos ni Medusa |
| V. Simplicity & YAGNI | ✅ PASS | Cambio mínimo, sin abstracciones |
| VI. Medusa Cloud | ✅ PASS | Sin backend |
| VII. Data Resilience | ✅ PASS | No aplica (solo presentación) |

**Re-check post-Phase 1**: ✅ PASS — sin entidades nuevas, sin contratos; Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/003-verify-live-design-footer-search/
├── spec.md              # Especificación (hecha)
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisión y fuente de las reglas
├── quickstart.md        # Fase 1: validación visual
├── checklists/
│   └── requirements.md  # Checklist de calidad del spec (hecho)
└── tasks.md             # Fase 2 (/speckit-tasks)
```

Sin `data-model.md` (no hay entidades de datos) ni `contracts/` (no expone interfaces nuevas): es un
ajuste de presentación CSS.

### Source Code (repository root)

```text
frontends/literaria/src/styles/literaria.css   # reglas .footer-find__form--trigger + button.footer-find__form
```

Componente consumidor (sin cambios): `frontends/literaria/src/modules/literaria/components/FooterSearch.tsx`
(ya usa la clase `footer-find__form--trigger` en modo trigger).

**Structure Decision**: edición in-place de la hoja de estilos existente; ningún archivo nuevo.

## Implementation Phases

1. **P1 — Cierre de la brecha** (US1): añadir a `literaria.css`, junto a `.footer-find__form`, las
   reglas portadas del `styles.css` en vivo: base `button.footer-find__form, .footer-find__form--trigger`
   (ancho completo, fondo transparente, sin bordes laterales, alineación a la izquierda, cursor pointer);
   `.footer-find__form--trigger .footer-find__inputwrap` (min-height escalado por `--find-scale`);
   `.footer-find__form--trigger .footer-find__ghost` (position static, width 100%); hover
   `.footer-find__form--trigger:hover .footer-find__go` (translate + acento) y su `.dot`. **Ya aplicado
   en commit `437da58`.**
2. **Cierre**: `npm run build` y comparación visual del pie de la home contra el proyecto en vivo.

## Key Design Decisions

Detalladas en [research.md](./research.md). Resumen:

- **D1**: las reglas se copian literalmente del `styles.css` del proyecto en vivo (fuente canónica),
  sin reinterpretación de valores.
- **D2**: se insertan junto a `.footer-find__form` para mantener la cohesión del bloque footer-find y
  no duplicar selectores.
- **D3**: sin cambios en `FooterSearch.tsx` ni en ninguna otra vista — la clase ya estaba referenciada;
  solo faltaban sus reglas.

## Complexity Tracking

Sin violaciones constitucionales que justificar.

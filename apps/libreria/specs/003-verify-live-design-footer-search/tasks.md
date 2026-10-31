# Tasks: Verificación pixel-perfect vs diseño en vivo + trigger del buscador del pie

**Input**: Design documents from `/specs/003-verify-live-design-footer-search/`

**Prerequisites**: plan.md, spec.md, research.md, quickstart.md

**Tests**: No se generan tareas de test automatizado (sin suite frontend; verificación = build + revisión
visual contra el proyecto en vivo).

**Organization**: Historia única (P1). La corrección ya fue aplicada en el commit `437da58` (PR #2); las
tareas se marcan cumplidas. Rutas relativas a la raíz del repo.

## Phase 1: Setup

- [X] T001 Verificar paridad del storefront contra el proyecto en vivo "Librería" (conector MCP `claude_design`, projectId 019e2912-e7b5-7656-8e52-62b855bf1765): cobertura de selectores de `shop.css`/`styles.css` contra `frontends/literaria/src/styles/literaria-shop.css` y `literaria.css`; resultado: única brecha = reglas `.footer-find__form--trigger` ausentes

---

## Phase 2: Foundational

Sin prerequisitos bloqueantes (es un único ajuste CSS aislado).

---

## Phase 3: User Story 1 - El buscador universal del pie se ve idéntico al diseño (Priority: P1) 🎯 MVP

**Goal**: portar las reglas del trigger del buscador del pie desde el `styles.css` en vivo para que el
botón se renderice idéntico al prototipo (ancho completo, fondo transparente, alineación izquierda,
hover del botón "Buscar.").

**Independent Test**: quickstart.md escenarios 1–3 (reposo, hover, comportamiento) contra el render del
proyecto en vivo.

### Implementation for User Story 1

- [X] T002 [US1] En `frontends/literaria/src/styles/literaria.css`, junto a `.footer-find__form`, añadir la base `button.footer-find__form, .footer-find__form--trigger` (width:100%, background:transparent, color var(--fg), border-left/right:0, text-align:left, font:inherit, cursor:pointer) — literal del `styles.css` en vivo
- [X] T003 [US1] En `frontends/literaria/src/styles/literaria.css`, añadir `.footer-find__form--trigger .footer-find__inputwrap` con `min-height: calc(clamp(48px, 9.4vw, 168px) * var(--find-scale, 1) * 0.92)` y `.footer-find__form--trigger .footer-find__ghost` con `position: static; inset: auto; width: 100%`
- [X] T004 [US1] En `frontends/literaria/src/styles/literaria.css`, añadir el hover `.footer-find__form--trigger:hover .footer-find__go` (transform translate(-3px,-3px), background var(--accent), color var(--bg)) y `.footer-find__form--trigger:hover .footer-find__go .dot { color: var(--bg); }`
- [X] T005 [US1] Checkpoint US1: `npm run build` sin errores y comparación visual del bloque del buscador del pie de la home (reposo + hover) contra el proyecto en vivo — quickstart.md escenarios 1–3

**Checkpoint**: buscador universal del pie pixel-perfect; sin cambios en `FooterSearch.tsx` ni otras vistas

---

## Phase 4: Polish & Cross-Cutting Concerns

- [X] T006 Confirmar sin regresiones (FR-005): recorrido breve de home, catálogo, producto, autor, editorial, búsqueda, bolsa y cuenta — ninguna otra vista cambió respecto a la feature 002 (quickstart.md escenario 4)

---

## Dependencies & Execution Order

- **Setup (T001)** → **US1 (T002–T005)** → **Polish (T006)**.
- T002, T003 y T004 tocan el mismo archivo (`literaria.css`) → secuenciales (sin `[P]`).
- Sin dependencias entre historias (historia única).

## Implementation Strategy

MVP = US1 completa (T001–T005): cierra la única brecha y entrega el storefront pixel-perfect contra la
fuente en vivo. Todo el trabajo quedó aplicado en el commit `437da58` (PR #2) con build en verde.

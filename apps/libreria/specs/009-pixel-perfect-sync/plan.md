# Implementation Plan: 009 — Pixel-Perfect Sync (ronda 2)

**Branch**: `009-pixel-perfect-sync` | **Date**: 2026-06-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/009-pixel-perfect-sync/spec.md`

## Summary

Auditoría de paridad visual entre el proyecto de diseño vivo Claude Design
(`019e2912-e7b5-7656-8e52-62b855bf1765`) y el storefront Next.js 15.
El diseñador actualizó el proyecto con HTML entry-points por pantalla y 5 screenshots
nuevos que documentan el estado deseado de bolsa, checkout y cuenta.

**Hallazgo clave**: `literaria-shop.css` ya contiene TODAS las clases CSS necesarias
(`.bag__success`, `.account-auth`, `.account`, `.order-card`, `.address-card`,
`.page-checkout`, `.page-cuenta`, etc.). Los deltas son únicamente en los componentes
React/Next.js que aún no aplican esas clases.

Deltas encontrados:
- D-01: PDP — `<dd>` de Autor en specs sin `<Link>` al perfil
- D-02: `/order/[id]/confirmed/` — usa `OrderCompletedTemplate` genérico de Medusa, sin diseño `bag__success`
- D-03: `/account/@login/` — usa `LoginTemplate` de Medusa sin estilos `account-auth`
- D-04: `/account/@dashboard/` — páginas de cuenta sin layout Literaria (`account__layout`, tabs, `OrderCard`, etc.)
- D-05: `/checkout/` — wrapper sin clase `page-checkout` ni `checkout-topbar`

## Technical Context

**Language/Version**: TypeScript strict, Next.js 15 (App Router), React 19

**Primary Dependencies**: Medusa JS SDK (`@medusajs/js-sdk`), Medusa auth hooks
(`retrieveCustomer`, server actions del módulo account), Medusa order API
(`retrieveOrder`)

**Storage**: Medusa backend (PostgreSQL); autenticación y datos de orders/customers
vienen de Medusa Cloud. CSS design tokens en `literaria-shop.css` (ya completo).

**Testing**: TypeScript build (`tsc --noEmit`) + revisión visual en browser (dev server).

**Target Platform**: Next.js 15 App Router, Vercel / Medusa Cloud Storefront

**Project Type**: Web storefront (Next.js)

**Performance Goals**: Server Components donde sea posible; Client Components solo
cuando el estado del usuario lo requiere (login/logout, edición de direcciones, tabs).

**Constraints**: Respetar el flujo de autenticación de Medusa; no duplicar ni reemplazar
la lógica de commerce (cart, checkout real, orders). Solo re-skinear la presentación.

**Scale/Scope**: 5 archivos / páginas afectados; ~4 nuevos componentes de cuenta.

## Constitution Check

| Principio | Estado | Nota |
|-----------|--------|------|
| I. Design Fidelity | ✅ Objetivo de este feature | Re-skinear con clases ya definidas |
| II. Type Safety | ✅ Enforced | TypeScript strict en todos los nuevos componentes |
| III. Monorepo Architecture | ✅ Sin cambio | Solo `frontends/literaria` |
| IV. Commerce-First | ✅ Respetado | Medusa APIs intactas; solo presentación |
| V. YAGNI | ✅ Enforced | No abstracciones extra; cambios mínimos necesarios |
| VI. Medusa Cloud | ✅ Sin impacto | No cambios en backend |
| VII. Data Resilience | ✅ Sin cambio | Lógica de fallback intacta |

**GATE: PASS — todos los principios satisfechos.**

## Project Structure

### Documentation (this feature)

```text
specs/009-pixel-perfect-sync/
├── plan.md              # Este archivo
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (archivos afectados)

```text
frontends/literaria/src/
├── app/[countryCode]/
│   ├── (main)/
│   │   ├── producto/[slug]/page.tsx          # D-01: add author link in specs
│   │   ├── order/[id]/confirmed/page.tsx     # D-02: replace with bag__success view
│   │   └── account/
│   │       ├── @login/page.tsx               # D-03: wrap with page-cuenta
│   │       ├── @dashboard/
│   │       │   ├── page.tsx                  # D-04: Resumen tab
│   │       │   ├── orders/page.tsx           # D-04: Pedidos tab
│   │       │   ├── addresses/page.tsx        # D-04: Direcciones tab (existing, restyle)
│   │       │   └── profile/page.tsx          # D-04: Perfil tab (existing, restyle)
│   │       └── layout.tsx                    # D-04: account__layout wrapper
│   └── (checkout)/
│       └── checkout/page.tsx                 # D-05: add page-checkout class + topbar
└── modules/
    ├── literaria/
    │   └── templates/
    │       ├── order/                        # NEW: OrderConfirmedView
    │       └── account/                      # NEW: Literaria account components
    │           ├── AccountLayout.tsx         # account + account__head + tabs nav
    │           ├── AccountOverview.tsx       # account-stats + last order
    │           ├── AccountOrders.tsx         # order-card list
    │           ├── AccountAddresses.tsx      # address-grid (restyle existing logic)
    │           └── AccountProfile.tsx        # account-profile form
    └── account/
        └── templates/
            └── login-template.tsx           # D-03: add page-cuenta + account-auth wrapper
```

## Complexity Tracking

> No hay violaciones de la constitución. Sin entradas.

---

## Phase 0: Research

### R-01 — Estado actual del `LoginTemplate`

**Decisión**: `LoginTemplate` en `src/modules/account/templates/login-template.tsx`
renderiza los formularios de login/registro de Medusa. No tiene clases Literaria.
Opción A (wrapper) o Opción B (reemplazar).

**Rationale**: Opción A — envolver `LoginTemplate` con `<div className="page-cuenta">`
y reemplazar el hero con `.account-auth__intro`. Mantiene la lógica de autenticación
de Medusa intacta (server actions, cookies, `retrieveCustomer`).

**Alternativas consideradas**: Reescribir LoginTemplate desde cero con Literaria UI.
Rechazado porque la lógica de auth (email/password + Google OAuth) está probada y es
compleja; re-skinear es más seguro.

### R-02 — Estado actual de `account/@dashboard`

**Decisión**: Las páginas de dashboard (`overview`, `orders`, `addresses`, `profile`)
usan componentes Medusa (`AccountNav`, `OrderOverview`, `AddressBook`, etc.) con clases
Tailwind. Necesitan nuevos componentes Literaria que consuman las mismas props.

**Rationale**: Los componentes Medusa son muy específicos de Tailwind UI y no son
compatibles con el sistema de diseño Literaria (sin tokens CSS). Crear wrappers Literaria
que llamen a las mismas server actions y Medusa APIs es el camino correcto.

**Alternativas**: Aplicar overrides CSS globales en `.page-cuenta`. Rechazado porque
los selectores Tailwind son demasiado específicos y el override CSS crearía fragilidad.

### R-03 — Estado actual del `OrderCompletedTemplate`

**Decisión**: `OrderCompletedTemplate` en `src/modules/order/templates/order-completed-template.tsx`
usa Tailwind y componentes Medusa. Necesita un nuevo `OrderConfirmedView` Literaria
usando las clases `.bag__success` ya definidas en CSS.

**Rationale**: La pantalla de confirmación es visualmente la más importante del flujo
de compra. El diseño `bag__success` ya tiene CSS; solo falta el componente React.

### R-04 — Checkout wrapper

**Decisión**: El `/checkout/page.tsx` necesita envolver el contenido existente en
`<div className="page-checkout">` y añadir un `checkout-topbar` (logo + "← Volver a la bolsa").
La lógica de Medusa checkout (`CheckoutForm`, `PaymentWrapper`) no se toca.

**Rationale**: `.page-checkout` en CSS ya aplica los tokens Literaria a los inputs,
labels y botones del formulario de Medusa. Solo falta aplicar la clase wrapper.

**Hallazgo**: El checkout actual usa `grid grid-cols-1 small:grid-cols-[1fr_416px] content-container gap-x-40 py-12` (Tailwind). Mantener el grid Tailwind pero agregar el wrapper `.page-checkout` exterior.

---

## Phase 1: Design & Contracts

### Data Model

No hay nuevas entidades de datos. Todas las pantallas consumen:
- `retrieveCustomer()` — datos del cliente autenticado
- `listOrders()` — pedidos del cliente
- `listCustomerAddresses()` — direcciones del cliente
- `retrieveOrder(id)` — pedido específico para la pantalla de confirmación

Ver [data-model.md](data-model.md) para el mapeo completo.

### Contracts / Interfaces

Ver [contracts/](contracts/) para las interfaces TypeScript de los nuevos componentes.

### Quickstart

Ver [quickstart.md](quickstart.md) para los pasos de validación.

---

## Implementation Strategy

### Orden de implementación (por riesgo/impacto)

**Bloque 1 — Quick wins (D-01, D-05)**
1. PDP: añadir `<Link>` al autor en la fila de specs
2. Checkout: añadir wrapper `.page-checkout` + topbar

**Bloque 2 — Order confirmation (D-02)**
3. Crear `OrderConfirmedView` Literaria con `.bag__success`
4. Reemplazar `OrderCompletedTemplate` en la página

**Bloque 3 — Account (D-03, D-04)**
5. Aplicar `.page-cuenta` + `.account-auth` al login/register
6. Crear `AccountLayout` (header + sidebar nav + tabs)
7. Crear `AccountOverview` (stats + último pedido)
8. Crear `AccountOrders` (lista de OrderCard)
9. Re-skinear `AccountAddresses` con clases Literaria
10. Re-skinear `AccountProfile` con clases Literaria

### Componentes nuevos a crear

| Componente | Ruta | Tipo | Descripción |
|-----------|------|------|-------------|
| `OrderConfirmedView` | `modules/literaria/templates/order/` | Server | `bag__success` screen |
| `AccountLayout` | `modules/literaria/templates/account/` | Client | Layout con tabs |
| `AccountOverview` | `modules/literaria/templates/account/` | Client | Resumen tab |
| `AccountOrders` | `modules/literaria/templates/account/` | Client | Pedidos tab |
| `AccountAddresses` | `modules/literaria/templates/account/` | Client | Direcciones tab |
| `AccountProfile` | `modules/literaria/templates/account/` | Client | Perfil tab |

### Componentes modificados

| Archivo | Cambio |
|---------|--------|
| `producto/[slug]/page.tsx` | `<dd>` autor → `<Link href=...>` |
| `(checkout)/checkout/page.tsx` | Añadir wrapper `page-checkout` + topbar |
| `order/[id]/confirmed/page.tsx` | Usar `OrderConfirmedView` |
| `account/@login/page.tsx` | Añadir `page-cuenta` + `account-auth` classes |
| `account/layout.tsx` | Añadir `page-cuenta` class al wrapper |
| `account/@dashboard/page.tsx` | Usar `AccountLayout` + `AccountOverview` |
| `account/@dashboard/orders/page.tsx` | Usar `AccountOrders` |
| `account/@dashboard/addresses/page.tsx` | Usar `AccountAddresses` |
| `account/@dashboard/profile/page.tsx` | Usar `AccountProfile` |

### CSS — Estado actual

**Todas las clases CSS ya existen en `literaria-shop.css`**. No se necesitan cambios de CSS.
Clases ya disponibles:
- `.page-cuenta`, `.page-checkout`
- `.account-auth`, `.account-auth__intro`, `.account-auth__tabs`, `.account-auth__submit`
- `.account`, `.account__head`, `.account__title`, `.account__logout`
- `.account__layout`, `.account__nav`, `.account__nav-num`, `.account__nav-arrow`
- `.account-overview`, `.account-stats`, `.account-stat`
- `.order-card`, `.order-card__head`, `.order-card__mini`, `.order-card__status`
- `.order-timeline`, `.order-timeline__dot`, `.order-line`
- `.address-grid`, `.address-card`, `.address-card__badge`, `.address-form`
- `.account-profile`, `.account-empty`
- `.bag__success`, `.bag__success-mark`
- `.checkout-topbar`, `.checkout-topbar__back`, `.checkout-topbar__brand`

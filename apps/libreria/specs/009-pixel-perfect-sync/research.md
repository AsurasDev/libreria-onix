# Research: 009 — Pixel-Perfect Sync

## R-01 Estado del LoginTemplate

**Decisión**: Envolver `LoginTemplate` existente con la UI Literaria (`account-auth__intro` + `account-auth__form`), sin reemplazar la lógica de autenticación.

**Rationale**: `LoginTemplate` gestiona flujo email/password + Google OAuth con server actions de Medusa. Cambiar la lógica añade riesgo sin valor.

**Alternativas consideradas**: Reescribir desde cero. Rechazado por riesgo en flujo de autenticación crítico.

## R-02 Estado del Dashboard de Cuenta

**Decisión**: Crear nuevos componentes Literaria que usan las mismas APIs Medusa. Los componentes actuales (`AccountNav`, `OrderOverview`, `AddressBook`, `ProfileBillingAddress`, etc.) usan Tailwind y no pueden re-skinear con overrides CSS fiables.

**Hallazgo**: Las páginas de dashboard en `account/@dashboard/` usan `retrieveCustomer()`, `listOrders()`, `listCustomerAddresses()` — las mismas APIs que necesitamos. Los nuevos componentes Literaria llaman a las mismas funciones.

**Alternativas consideradas**: CSS overrides en `.page-cuenta`. Rechazado porque los selectores Tailwind tienen specificity alta que requeriría overrides frágiles.

## R-03 OrderCompletedTemplate

**Decisión**: Nuevo `OrderConfirmedView` que usa clases `.bag__success`. Reemplaza a `OrderCompletedTemplate` en `order/[id]/confirmed/page.tsx`.

**Hallazgo**: El CSS `.bag__success` ya existe y está listo. El componente actual usa Tailwind con layout genérico de Medusa.

**Data requerida**: `order.id`, `order.email`, `order.display_id`, `order.items` (para mostrar mini covers de libros).

## R-04 Checkout wrapper

**Decisión**: Añadir `<div className="page-checkout">` exterior en `/checkout/page.tsx` + `checkout-topbar` con logo y enlace "← Volver a la bolsa".

**Hallazgo**: El CSS `.page-checkout` ya aplica los tokens Literaria (fuentes, colores, borders) a todos los inputs, labels y botones submit de Medusa. Solo falta el wrapper.

**Hallazgo crítico**: El checkout actual tiene `grid grid-cols-1 small:grid-cols-[1fr_416px]` (Tailwind). El layout Tailwind puede coexistir dentro de `.page-checkout` — los tokens sobreescriben apariencia, no layout.

## R-05 PDP — Author link

**Decisión**: En `pdp__specs`, cambiar `<dd>{book.author}</dd>` por `<dd><Link href={/${countryCode}/autor/${authorSlug}}>{book.author}</Link></dd>`.

**Hallazgo**: CSS ya tiene `.specs__row dd a { color: var(--accent); border-bottom: 1px solid currentColor; }` — el link ya tiene estilos. Solo falta el JSX.

**Nota**: `authorSlug` ya está definido en el componente como `slugify(book.author)`.

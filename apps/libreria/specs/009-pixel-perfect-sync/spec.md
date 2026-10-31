# Spec 009 — Pixel-Perfect Sync (ronda 2)

## Resumen

Auditoría de paridad visual entre el proyecto de diseño vivo en Claude Design
(`projectId: 019e2912-e7b5-7656-8e52-62b855bf1765`) y el storefront Next.js 15.
El diseñador actualizó el proyecto con:

1. **HTML entry-points por pantalla** (`index.html`, `autor.html`, `bolsa.html`,
   `busqueda.html`, `coleccion.html`, `cuenta.html`, `editorial.html`, `producto.html`).
   Cada HTML carga el JSX correspondiente — son runners aislados, sin cambio de diseño.
2. **5 screenshots nuevos** que documentan el estado deseado:
   - `screenshots/bolsa-empty.png` — bolsa vacía
   - `screenshots/bolsa-with-items.png` — bolsa con ítems y resumen
   - `screenshots/bolsa-check.png` — confirmación de pedido (pantalla de éxito)
   - `screenshots/producto.png` — PDP
   - `screenshots/sweep.png` — sweep general de pantallas
3. Actualizaciones en los JSX de `bolsa.jsx`, `producto.jsx` y `cuenta.jsx` que
   introducen pantallas o variantes que el storefront aún no refleja.

---

## Pantallas auditadas

| Pantalla | Archivo diseño | Ruta storefront | Estado |
|----------|----------------|-----------------|--------|
| Home | `app.jsx` | `/(main)/page.tsx` | ✅ Implementada |
| PDP | `producto.jsx` | `/(main)/producto/[slug]/page.tsx` | ⚠️ Delta menor |
| Bolsa — ítems | `bolsa.jsx` | `/(main)/bolsa/page.tsx` | ✅ Implementada |
| Bolsa — checkout inline | `bolsa.jsx` | `/checkout/page.tsx` | ⚠️ Estilos pendientes |
| Bolsa — éxito | `bolsa.jsx` (sección `bag__success`) | `/(main)/order/[id]/confirmed/` | 🔴 Sin diseño Literaria |
| Autor | `autor.jsx` | `/(main)/autor/[slug]/page.tsx` | ✅ Implementada |
| Editorial | `editorial.jsx` | `/(main)/editorial/[slug]/page.tsx` | ✅ Implementada |
| Colección | `coleccion.jsx` | `/(main)/coleccion/[slug]/page.tsx` | ✅ Implementada |
| Búsqueda | `busqueda.jsx` | `/(main)/busqueda/page.tsx` | ✅ Implementada |
| Cuenta | `cuenta.jsx` | `/(main)/account/` | 🔴 Sin diseño Literaria |

---

## Deltas

### D-01 · PDP — enlace de autor en ficha técnica

**Diseño** (`producto.jsx`, línea specs `Autor`):
```jsx
<dd><a href={`autor.html?slug=${slugify(book.author)}`}>{book.author}</a></dd>
```

**Storefront** (`producto/[slug]/page.tsx`):
```tsx
<dd>{book.author}</dd>  {/* sin enlace */}
```

**Fix**: Envolver el autor en la ficha técnica con `<Link href={/${countryCode}/autor/${authorSlug}>`.

---

### D-02 · Bolsa — pantalla de éxito / confirmación de pedido

El diseño muestra una pantalla `bag__success` al completar el pedido:

```jsx
<section className="bag__success">
  <div className="bag__success-mark">✓</div>
  <h2>Listo. Tu pedido <em>está en camino</em>.</h2>
  <p>Te enviamos la confirmación a {form.email}. …</p>
  <div className="order-id">N° de pedido: {done}</div>
  <a href="index.html" className="cta">Volver a la librería →</a>
  <a href="cuenta.html#pedidos">Seguir mi pedido</a>
</section>
```

El storefront tiene `/order/[id]/confirmed/page.tsx` pero usa el template genérico
de Medusa. Necesita un `OrderConfirmedView` con las clases Literaria.

**CSS requerido** (en `literaria-shop.css`):
```css
.bag__success { … }
.bag__success-mark { … }
.order-id { … }
```

---

### D-03 · Cuenta — rediseño completo de páginas de account

`cuenta.jsx` define un sistema de cuenta completo con Literaria styling. El storefront
usa las páginas de Medusa bajo `/account/` sin aplicar el diseño Literaria.

#### D-03a · Vista de login/registro (`AuthView`)

Clases: `.account-auth`, `.account-auth__intro`, `.account-auth__eyebrow`,
`.account-auth__title`, `.account-auth__sub`, `.account-auth__perks`,
`.account-auth__form`, `.account-auth__tabs`, `.account-auth__submit`, `.account-auth__alt`

Pantallas:
- **Login**: "Qué bueno *verte* de nuevo."
- **Registro**: "Empecemos por *el principio*."
- Perks: historial, direcciones guardadas, recomendaciones

#### D-03b · Dashboard con tabs

Clases: `.account`, `.account__head`, `.account__eyebrow`, `.account__title`,
`.account__logout`, `.account__layout`, `.account__nav`, `.account__nav-num`,
`.account__nav-arrow`, `.account__panel`

Tabs: `Resumen | Pedidos | Direcciones | Perfil`

#### D-03c · Panel Resumen

Clases: `.account-overview`, `.account-stats`, `.account-stat`, `.account-stat__num`,
`.account-stat__label`, `.account-overview__last`, `.account-overview__last-head`

Muestra: N° de pedidos, libros comprados, direcciones guardadas + último pedido.

#### D-03d · Panel Pedidos / `OrderCard`

Clases: `.account-orders`, `.order-card`, `.order-card__head`, `.order-card__covers`,
`.order-card__mini`, `.order-card__id`, `.order-card__status`, `.order-card__total`,
`.order-card__chev`, `.order-card__detail`, `.order-timeline`, `.order-timeline__dot`,
`.order-line`, `.order-line__qty`, `.order-line__title`, `.order-line__author`,
`.order-line__price`, `.order-line--ship`

Características:
- Mini-portadas de libros rotadas (apiladas)
- Timeline de estados: Confirmado → Despachado → Entregado
- Detalle expandible por acordeón

#### D-03e · Panel Direcciones

Clases: `.account-addresses`, `.address-grid`, `.address-card`, `.address-card__label`,
`.address-card__badge`, `.address-card__body`, `.address-card__actions`,
`.address-card--new`, `.address-card__plus`, `.address-form`, `.address-form__actions`,
`.address-form__cancel`

Características:
- Tarjetas por dirección con badge "Predeterminada"
- Botón `+ Agregar dirección`
- Formulario inline de alta/edición (inline, no modal)
- Campos: Etiqueta, Quien recibe, Dirección, Apto, Ciudad, Dpto, Cél

#### D-03f · Panel Perfil

Clases: `.account-profile`, `.account-profile__actions`

Campos: Nombre, Apellido, Correo, Celular.

---

### D-04 · Checkout — estilos Literaria en `/checkout`

El diseño de `bolsa.jsx` tiene un checkout de 4 pasos **inline** en la misma página
de la bolsa. El storefront usa el checkout de Medusa (`/checkout/page.tsx`) que está
fuera de la Shell Literaria.

**Decisión arquitectónica** (requiere confirmación):

**Opción A — Mantener checkout Medusa + aplicar estilos Literaria**
El `/checkout` usa Medusa para pagos (Stripe). Aplicamos las clases del diseño
a las páginas `/checkout/` para que luzcan como Literaria. Implica rediseñar
los templates de checkout de Medusa.

**Opción B — Checkout simplificado en bolsa (fuera de Medusa)**
Replicar el formulario de `bolsa.jsx` como un paso previo que colecta datos,
luego los pasa al checkout de Medusa. Más complejo.

**Recomendación**: Opción A. Los métodos de pago específicos del diseño
(PSE, Nequi, Bancolombia, Efecty) deben reflejarse en la selección de
payment provider de Medusa.

Clases CSS del checkout (no están en el storefront):
```css
.checkout { … }
.checkout__sect { … }
.checkout__sect-step { … }  /* "Paso 01", "Paso 02"… */
.method-list { … }
.method { … }
.method__radio { … }
.method__body { … }
.method__name { … }
.method__meta { … }
.method__price { … }
.field, .field-row, .field-row-3 { … }
```

---

## Priorización

| # | Delta | Impacto visual | Esfuerzo | Prioridad |
|---|-------|---------------|----------|-----------|
| D-01 | PDP autor link en specs | Bajo | Mínimo (1 line) | Alta — fácil |
| D-02 | Pantalla éxito pedido | Alto | Medio (nuevo template) | Alta |
| D-03a | Cuenta — login/registro | Alto | Medio | Alta |
| D-03b-f | Cuenta — dashboard tabs | Alto | Alto | Media |
| D-04 | Checkout Medusa estilos | Alto | Alto | Media (requiere decisión) |

---

## Criterios de aceptación

- [ ] En el PDP, el nombre del autor en la ficha técnica es un `<Link>` al perfil de autor.
- [ ] La página de confirmación de pedido (`/order/[id]/confirmed`) usa el layout Shell
  Literaria con las clases `bag__success`, `bag__success-mark`, `order-id`.
- [ ] La página de login/cuenta (`/account/@login`) muestra el `AuthView` Literaria con
  tabs Entrar / Crear cuenta y los perks de texto.
- [ ] El dashboard de cuenta (`/account/@dashboard`) tiene el layout `account__layout` con
  nav de tabs (`Resumen`, `Pedidos`, `Direcciones`, `Perfil`).
- [ ] Las tarjetas de pedido muestran mini-portadas apiladas, estado con timeline y
  detalle expandible.
- [ ] Las tarjetas de dirección muestran el formulario inline (no modal) al editar.
- [ ] Todos los CSS classes del diseño (`literaria-shop.css`) existen para las nuevas
  secciones (cuenta, checkout, success).
- [ ] Las páginas de cuenta están dentro de la Shell Literaria (Nav + Footer).

---

## Archivos del diseño (fuente de verdad)

- Diseño vivo: `projectId 019e2912-e7b5-7656-8e52-62b855bf1765` en Claude Design
- Pantallas relevantes: `bolsa.jsx`, `cuenta.jsx`, `producto.jsx`
- Screenshots de referencia: `bolsa-empty.png`, `bolsa-with-items.png`,
  `bolsa-check.png`, `producto.png`, `sweep.png`
- CSS compartido: `styles.css` (tokens), `shop.css` (componentes de tienda)

## Archivos del storefront a modificar

| Archivo | Qué cambia |
|---------|------------|
| `src/app/[countryCode]/(main)/producto/[slug]/page.tsx` | D-01: link autor en specs |
| `src/app/[countryCode]/(main)/order/[id]/confirmed/page.tsx` | D-02: bag__success view |
| `src/app/[countryCode]/(main)/account/@login/page.tsx` | D-03a: AuthView Literaria |
| `src/app/[countryCode]/(main)/account/@dashboard/page.tsx` | D-03b: Dashboard layout |
| `src/app/[countryCode]/(main)/account/@dashboard/orders/page.tsx` | D-03d: OrderCard |
| `src/app/[countryCode]/(main)/account/@dashboard/addresses/page.tsx` | D-03e: AddressCard |
| `src/app/[countryCode]/(main)/account/@dashboard/profile/page.tsx` | D-03f: ProfilePanel |
| `src/app/[countryCode]/(checkout)/checkout/page.tsx` | D-04: Literaria checkout styles |
| `src/styles/literaria-shop.css` | Todos los deltas: nuevas clases CSS |
| `src/modules/literaria/components/` | Nuevos componentes: OrderCard, AddressCard |

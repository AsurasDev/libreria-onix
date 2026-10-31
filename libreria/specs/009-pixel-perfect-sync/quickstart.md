# Quickstart: Validación de 009

## Pre-requisitos

```bash
cd frontends/literaria
npm run dev   # http://localhost:8000
```

Necesitas el backend corriendo o datos de fallback (los datos locales en `data/books.ts`
son suficientes para la mayoría de las pantallas).

## Escenarios de validación

### V-01 PDP — Author link en specs

1. Ir a `/co/producto/mandibula`
2. Bajar a la sección "Ficha técnica / 02"
3. La fila **Autor** debe mostrar "Mónica Ojeda" como un link con color accent (`var(--accent)`) y underline.
4. Hacer clic → debe navegar a `/co/autor/monica-ojeda`

**Criterio**: Link visible con estilo accent, navegación funcional.

### V-02 Bolsa — Pantalla vacía

1. Ir a `/co/bolsa` sin items en el carrito
2. Debe mostrar el título grande "Tu *bolsa*" y el mensaje en itálica con CTA.
3. Ya implementado; verificar que no hay regresión.

### V-03 Checkout — Wrapper Literaria

1. Agregar un libro al carrito
2. Ir a `/co/bolsa` → clic "Continuar al pago"
3. El checkout (`/co/checkout`) debe:
   - Tener fondo `var(--bg)` (oscuro/claro según tema)
   - Mostrar un `checkout-topbar` con "Literaria." y "← Bolsa"
   - Los labels de campos en monospace uppercase
   - Los inputs con borde bottom en `var(--fg)` que pasa a `var(--accent)` al focus
   - Botón de submit con background `var(--accent)` y hover effect desplazado

**Criterio**: El checkout tiene tipografía y colores Literaria, no los defaults de Medusa/Tailwind.

### V-04 Order confirmed — Pantalla de éxito

1. Completar un pedido de prueba (o navegar directamente a `/co/order/[any-valid-id]/confirmed`)
2. Debe mostrar:
   - Círculo con "✓" en background `var(--accent)`
   - Título grande "Listo. Tu pedido *está en camino*."
   - N° de pedido en monospace
   - CTA "Volver a la librería →" con background accent
   - Link secundario "Ver mis pedidos"

**Criterio**: Pantalla usa las clases `.bag__success`, `.bag__success-mark`, `.order-id`.

### V-05 Login — Literaria AuthView

1. Ir a `/co/account` sin sesión iniciada
2. Debe mostrar:
   - Lado izquierdo: eyebrow "Tu cuenta · Literaria", título grande "Qué bueno *verte* de nuevo.", texto descriptivo, perks con → prefijo
   - Lado derecho: formulario con tabs "Entrar / Crear cuenta"
   - Campos con borde bottom, botón submit con background accent

**Criterio**: Layout `account-auth` con dos columnas en desktop, una en mobile.

### V-06 Dashboard — Resumen

1. Iniciar sesión con una cuenta que tenga pedidos
2. Ir a `/co/account`
3. Debe mostrar:
   - Header "Hola, *Nombre*." + botón "Cerrar sesión"
   - Sidebar nav con tabs numerados (01, 02, 03, 04) — sticky en desktop
   - Panel Resumen: 3 stats (pedidos, libros, direcciones)
   - Último pedido como OrderCard colapsado

**Criterio**: Layout `account__layout` con nav + panel, tabs navegables.

### V-07 Dashboard — Pedidos

1. En el dashboard, hacer clic en "Pedidos"
2. Debe mostrar lista de `order-card` con:
   - Mini portadas apiladas (cuadros de colores de los libros)
   - ID de pedido + fecha
   - Badge de estado (Confirmado/Despachado/Entregado)
   - Total formateado en COP
   - Al hacer clic: detalle expandido con timeline + líneas de ítems

**Criterio**: `OrderCard` con mini covers, timeline, detalle expandible.

### V-08 Dashboard — Direcciones

1. En el dashboard, hacer clic en "Direcciones"
2. Debe mostrar las tarjetas de dirección con badge "Predeterminada" en accent
3. Botón `+ Agregar dirección` con borde dashed
4. Al hacer clic en "Editar": formulario inline (no modal)

**Criterio**: `address-grid` con `address-card` y `address-form` inline.

### V-09 Dashboard — Perfil

1. En el dashboard, hacer clic en "Perfil"
2. Debe mostrar formulario con campos: Nombre, Apellido, Correo, Celular
3. Botón "Guardar cambios →" con fondo accent

**Criterio**: Formulario con clases `account-profile` y `account-auth__submit`.

## Verificación de tipos

```bash
cd frontends/literaria
npx tsc --noEmit
```

Debe pasar con 0 errores.

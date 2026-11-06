# Quickstart: Validación de la alineación pixel-perfect

**Branch** `002-pixel-perfect-design-sync` · Guía de validación manual end-to-end

## Prerrequisitos

```bash
# Bundle de diseño (referencia visual) — re-descargar si /tmp fue purgado
curl -s "https://api.anthropic.com/v1/design/h/aLddvGTWqkBXhdWyG45GQw" -o /tmp/design-bundle.bin
mkdir -p /tmp/design-bundle && tar -xzf /tmp/design-bundle.bin -C /tmp/design-bundle

# Gates de tipo y build (deben pasar antes de cualquier verificación visual)
npm run build                       # raíz del monorepo, cero errores
npx tsc --noEmit -p frontends/literaria # cero errores

# Dev server
npm run dev -w frontends/literaria      # http://localhost:8000 (o el puerto configurado)
```

Abrir cada prototipo de referencia directamente en el navegador desde
`/tmp/design-bundle/librer-a/project/*.html` para comparar lado a lado.

## Escenarios de validación

### 1. Identidad por defecto (US1 · FR-001/002/003/005)

1. Abrir la home en ventana privada (sin localStorage).
2. ✅ Fondo `#EFE7D6`, texto `#1A1A1A`, acento `#E84A2C` desde el primer paint (sin destello oscuro).
3. ✅ Ornamento del héroe = "Gota de tinta" girando (speed 12).
4. ✅ Nav: solo Autores · Editoriales + Buscar ⌕ · Cuenta · Bolsa; al hacer scroll el nav se va con la página.
5. Comparar contra `index.html` del bundle.

### 2. Panel de tweaks (US1 · FR-001/004/006)

1. Abrir el panel: ✅ exactamente 12 paletas claras, ninguna oscura.
2. Mover el slider de logotipo (0.8–2.4): ✅ "Literaria." del nav escala en vivo.
3. En consola: `localStorage.setItem("literaria-tweaks-v3", JSON.stringify({palette:"dark"}))`,
   recargar → ✅ sitio en Crema, sin errores, clave v3 eliminada.

### 3. Enlaces de home (US1 · FR-007)

1. Clic en un término del marquee → ✅ navega a colección/búsqueda.
2. En Featured: ✅ foto de autor (slot circular) y logo de editorial (slot redondeado) presentes
   — placeholder rayado si no hay imagen — y ambos enlazan al perfil.

### 4. Catálogo (US2 · FR-008/009)

1. Abrir catálogo/colección: ✅ sin botones de paginación.
2. Scroll hasta el final: ✅ se cargan más libros; al agotar, mensaje de fin de catálogo.
3. Combinar filtro género + editorial + formato + orden por precio: ✅ grid coherente; toggle
   grid/lista funciona; cambiar un filtro resetea el scroll.
4. Filtro sin resultados: ✅ estado vacío, sin mensaje de fin duplicado.
5. Comparar contra `coleccion.html`.

### 5. Perfiles (US2 · FR-010/011)

1. Perfil de editorial: ✅ badge de tipo ("Independiente · …") + logo 56px redondeado.
2. Perfil de autor: ✅ foto circular o placeholder rayado; grilla "otros autores" con slots 52–56px.
3. ✅ No hay controles de arrastre ni carga de imagen.
4. Comparar contra `autor.html` y `editorial.html`.

### 6. Búsqueda (US2 · FR-012/013)

1. `/busqueda`: ✅ tabs Todo/Libros/Autores/Editoriales/Colecciones; resultados agrupados;
   placeholders rotativos en el campo; estado vacío con sugerencias ante una consulta sin matches.
2. En la home, usar el buscador del pie: ✅ se abre el overlay del nav con la query pre-cargada
   (la URL no cambia).
3. Comparar contra `busqueda.html`.

### 7. Bolsa y checkout (US3 · FR-014, SC-005)

1. Agregar 2 libros, abrir `/bolsa`: ✅ lista de items, cantidades y resumen sticky según
   `bolsa.html` / `bolsa-with-items.png`.
2. Bolsa vacía: ✅ estado de `bolsa-empty.png`.
3. Completar checkout de prueba (Stripe test): ✅ mismos pasos y resultado de orden que antes del
   re-skin; pago procesado; orden visible en cuenta.

### 8. Cuenta (US4 · FR-015)

1. Login/registro: ✅ estética literaria (comparar con `cuenta.html`).
2. Pedidos: ✅ timeline confirmado → despachado → entregado.
3. Editar dirección y perfil: ✅ acciones funcionan igual que antes.

### 9. Resiliencia (FR-016)

1. Apagar el backend de Medusa y recargar home/catálogo/autores: ✅ navegable con datos locales.
2. Intentar checkout sin backend: ✅ error visible (no fallback silencioso).

### 10. Movimiento reducido

1. Tweaks → animaciones "off": ✅ logo y reveals estáticos; scroll infinito sigue funcionando.

## Criterio de cierre

Todos los escenarios en ✅, build y tsc limpios, y barrido visual página-por-página sin
diferencias perceptibles contra los prototipos (SC-001/SC-002).

---

## Notas de cierre (2026-06-12, ejecución /speckit-implement)

- Gates: `npm run build` (Turborepo) ✅ y `tsc --noEmit` ✅ sin errores.
- Barrido estructural en dev server (puerto 8010, locale `dk` del backend de preview): home,
  catálogo `todos` (filtros + sentinel), colección, producto, índices y perfiles de autor/editorial
  (badges + slots), búsqueda con tabs, bolsa (stepper/quitar/resumen) y cuenta (auth del prototipo,
  timeline de pedidos) — todas las vistas 200 con los marcadores del diseño presentes y los tokens
  Crema servidos en el CSS compilado.
- Pendiente de revisión humana en navegador: comparación visual lado a lado contra los prototipos
  (escenarios 1–8) y un checkout Stripe de prueba end-to-end (escenario 7.3) — la lógica de pago no
  se modificó (solo presentación), pero SC-005 exige confirmación manual.
- Nota dev: `next dev --turbopack` falla por el orden de `@import` que Turbopack no tolera
  (preexistente); usar `next dev` sin turbopack para desarrollo local hasta resolverlo.

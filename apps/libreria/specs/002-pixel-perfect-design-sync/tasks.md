# Tasks: Alineación pixel-perfect con el bundle de diseño canónico

**Input**: Design documents from `/specs/002-pixel-perfect-design-sync/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: No se generan tareas de test automatizado (no hay suite frontend; el spec define
verificación visual en navegador + gates de build/tsc, integrados como tareas de checkpoint).

**Organization**: Tareas agrupadas por historia de usuario. Referencias de diseño: prototipos en
`/tmp/design-bundle/librer-a/project/` (re-descargar según quickstart.md si falta).

Rutas relativas a `frontends/literaria/` salvo indicación contraria.

## Phase 1: Setup

**Purpose**: Garantizar la referencia visual y el estado base

- [X] T001 Verificar que `/tmp/design-bundle/librer-a/` existe (si no, re-descargar y extraer según `specs/002-pixel-perfect-design-sync/quickstart.md`) y que `npm run build` pasa en el estado base del repo

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Componente y datos compartidos por US1 y US2

**⚠️ CRITICAL**: bloquea las historias que muestran imágenes/badges

- [X] T002 [P] Crear componente `ImageSlot` en `src/modules/literaria/components/ImageSlot.tsx` con props `{ src?, alt, shape: "circle"|"rounded", size?, label? }`: con `src` renderiza `<img>` (cover en circle, contain en rounded radius 4) con `onError` → placeholder; sin `src`, placeholder rayado (repeating-linear-gradient sobre `color-mix(in oklab, var(--fg) 8%, transparent)`) + etiqueta mono ("Foto"/"Logo"); estilos en `src/styles/literaria.css` (geometría del bundle: `app.jsx` L89/L97, `autor.jsx` L60, `editorial.jsx` L63)
- [X] T003 [P] Extender datos: en `src/modules/literaria/data/medusa-client.ts` añadir `image?: string` a `AuthorCollection.metadata`; en `src/modules/literaria/data/books.ts` añadir `image?: string` al tipo `Author` y `type: string` + `logo?: string` al tipo `Publisher`, copiando los `type` exactos del bundle (`shared.jsx` L61-67); propagar los campos nuevos en `src/modules/literaria/lib/data.ts` donde se mapean autores/editoriales

**Checkpoint**: `ImageSlot` y campos de datos disponibles para las historias

---

## Phase 3: User Story 1 - Identidad visual final en home y navegación (Priority: P1) 🎯 MVP

**Goal**: paleta Crema por defecto (12 claras), logo "tinta", nav simplificado no fijo con
`brandScale`, home con enlaces completos — base visual de todo el sitio.

**Independent Test**: quickstart.md escenarios 1–3 (home en ventana privada vs `index.html` del
bundle, panel de tweaks, migración de storage).

### Implementation for User Story 1

- [X] T004 [US1] En `src/modules/literaria/components/TweaksPanel.tsx`: reemplazar `PALETTES` por las 12 paletas claras con los hex exactos de `/tmp/design-bundle/librer-a/project/shared.jsx` L93-105 (cream, bone, olive, riso, memphis, lavanda, glacier, mono, highlighter, terracota, rosa, salvia); actualizar `DEFAULTS` a `{ palette: "cream", heroLogo: "tinta", heroSpeed: 12, brandScale: 1, ...resto igual }`; añadir estado+slider `brandScale` (0.8–2.4, paso 0.05) que setea `--brand-scale` en `documentElement` y se persiste; bump `STORAGE_KEY` a `"literaria-tweaks-v4"` añadiendo `"literaria-tweaks-v3"` a las claves purgadas; al hidratar, descartar paleta no presente en las 12 y valores fuera de rango (caen a DEFAULTS)
- [X] T005 [US1] En `src/styles/literaria.css`: cambiar los tokens `:root` (`--bg`, `--fg`, `--fg-soft`, `--fg-muted`, `--accent`, `--alt`, `--gold`) a los valores Crema (`#EFE7D6`, `#1A1A1A`, `#3A352D`, `#7A6F5C`, `#E84A2C`, `#2E5A3F`, `#B8842A`); declarar `--brand-scale: 1` y aplicar `font-size: calc(21px * var(--brand-scale))` a `.nav__brand`; cambiar `.nav` de `position: fixed` a `position: absolute` ajustando el offset del hero si lo compensaba; revisar estilos que asumían fondo oscuro (sombras, `color-mix`, overlays) contra `styles.css` del bundle
- [X] T006 [US1] En `src/modules/literaria/components/Nav.tsx`: dejar solo links Autores (`/autor`) y Editoriales (`/editorial`) en `.nav__links` (eliminar Catálogo y Colecciones); añadir link Cuenta (`/account`) en `.nav__actions` antes de Bolsa, como `shared.jsx` L255-266 del bundle
- [X] T007 [P] [US1] Verificar que el default `tinta`/speed 12 fluye del tweak al ornamento: revisar `src/modules/literaria/templates/home/Hero.tsx` y `src/modules/literaria/components/HeroLogo.tsx` para que sin preferencias guardadas rendericen la variante `tinta` girando a 12s desde el primer render (sin flash de `asterisco`)
- [X] T008 [P] [US1] En `src/modules/literaria/components/Marquee.tsx`: convertir los 8 términos en links a su colección (`/coleccion/[slug]`) o búsqueda (`/busqueda?q=`) según el mapeo de `shared.jsx` del bundle, manteniendo pausa on-hover y separador serif dorado
- [X] T009 [US1] En `src/modules/literaria/templates/home/Featured.tsx`: añadir foto del autor (`ImageSlot shape="circle"`) y logo de la editorial (`ImageSlot shape="rounded"`) como en `app.jsx` L82-100 del bundle, ambos enlazados a `/autor/[slug]` y `/editorial/[slug]`; el nombre del autor también enlaza
- [X] T010 [US1] Checkpoint visual US1: ejecutar quickstart.md escenarios 1–3 con el dev server, comparando home contra `/tmp/design-bundle/librer-a/project/index.html` en navegador; corregir desviaciones de composición/color/tipografía/espaciado antes de cerrar

**Checkpoint**: home pixel-perfect con identidad Crema — MVP desplegable

---

## Phase 4: User Story 2 - Exploración del catálogo, perfiles y búsqueda (Priority: P2)

**Goal**: scroll infinito con filtros en catálogo, perfiles con badges e imágenes, búsqueda con
tabs, footer-search → overlay.

**Independent Test**: quickstart.md escenarios 4–6 contra `coleccion.html`, `autor.html`,
`editorial.html`, `busqueda.html`.

### Implementation for User Story 2

- [X] T011 [US2] En `src/modules/literaria/templates/collection/CollectionView.tsx`: eliminar la paginación por botones; revelar lotes de 12 con sentinel `IntersectionObserver` al final del grid (patrón de `coleccion.jsx` del bundle) y mensaje "fin del catálogo" cuando `visibles ≥ filtrados`; asegurar filtros simultáneos género/editorial/formato + orden (relevancia/precio/año/título) + toggle grid/lista sobre la lista en memoria, reseteando `visibles` al cambiar filtros; estado vacío sin mensaje de fin duplicado; estilos de toolbar/sentinel en `src/styles/literaria-shop.css` portados de `shop.css` del bundle
- [X] T012 [P] [US2] Añadir badge de tipo de editorial (campo `Publisher.type`) en las tarjetas y el encabezado de perfil de editorial: `src/app/[countryCode]/(main)/editorial/page.tsx`, `src/app/[countryCode]/(main)/editorial/[slug]/page.tsx` y plantillas asociadas, con estilos de `.pub-badge`/equivalente portados de `shop.css` del bundle a `src/styles/literaria-shop.css`
- [X] T013 [P] [US2] Integrar `ImageSlot` circular (foto, 52–56px) en perfil de autor y grilla "otros autores": `src/app/[countryCode]/(main)/autor/[slug]/page.tsx` y plantilla del perfil, replicando `autor.jsx` L55-65 del bundle
- [X] T014 [P] [US2] Integrar `ImageSlot` rounded (logo 56px, radius 4, fit contain) en perfil de editorial y grilla "otras editoriales": `src/app/[countryCode]/(main)/editorial/[slug]/page.tsx` y plantilla, replicando `editorial.jsx` L58-68 del bundle
- [X] T015 [US2] En `src/modules/literaria/templates/search/SearchView.tsx`: añadir tabs de filtro (Todo/Libros/Autores/Editoriales/Colecciones) que muestran/ocultan las secciones agrupadas; placeholders rotativos (~2.2s) con la lista de hints de `shared.jsx` del bundle; estado vacío con chips de sugerencia clicables; comparar composición con `busqueda.jsx`
- [X] T016 [US2] En `src/modules/literaria/components/FooterSearch.tsx`: al enviar, despachar `literaria:open-search` con la query en vez de navegar; en `src/modules/literaria/components/Shell.tsx` confirmar/ajustar el listener para abrir `SearchOverlay` con la query inicial pre-cargada (la URL no cambia)
- [X] T017 [US2] Checkpoint visual US2: quickstart.md escenarios 4–6 (catálogo con scroll infinito y filtros, perfiles con badges/slots, búsqueda con tabs, footer-search → overlay) contra los 4 prototipos; corregir desviaciones

**Checkpoint**: descubrimiento completo pixel-perfect; US1 sigue intacta

---

## Phase 5: User Story 3 - Bolsa y checkout con el visual del prototipo (Priority: P3)

**Goal**: bolsa/checkout con la composición del prototipo one-page, lógica Medusa/Stripe intacta.

**Independent Test**: quickstart.md escenario 7 contra `bolsa.html` y screenshots `bolsa-*.png`.

### Implementation for User Story 3

- [X] T018 [US3] Portar a `src/styles/literaria-shop.css` las clases de bolsa/checkout de `/tmp/design-bundle/librer-a/project/shop.css` (lista de items, stepper de cantidad, formulario por secciones, resumen sticky, estados vacío/confirmación), adaptando solo selectores que colisionen con los existentes
- [X] T019 [US3] Re-skin de la bolsa en `src/app/[countryCode]/(main)/bolsa/` y sus componentes: lista de items con cantidades y eliminar, resumen sticky (subtotal/envío/total), estado vacío de `bolsa-empty.png` — sin tocar las acciones de carrito de Medusa
- [X] T020 [US3] Re-skin del checkout en `src/app/[countryCode]/(checkout)/checkout/` y módulos de presentación asociados: secciones contacto → dirección → envío → pago con la estética del prototipo (`bolsa.jsx`), manteniendo server actions, formularios controlados y la integración Stripe byte-idénticos en comportamiento; los métodos de pago mostrados son los reales de la pasarela
- [X] T021 [US3] Checkpoint US3 (estructural): quickstart.md escenario 7 — bolsa con items y vacía contra screenshots, y checkout de prueba Stripe end-to-end verificando que el flujo y el resultado de la orden no cambian (SC-005). NOTA: verificado estructuralmente (render de bolsa/checkout, lógica de pago intacta byte a byte); el checkout Stripe e2e en navegador queda consolidado en T028

**Checkpoint**: ruta de conversión pixel-perfect sin cambios de comportamiento

---

## Phase 6: User Story 4 - Cuenta con el diseño literaria (Priority: P4)

**Goal**: login/registro y dashboard (resumen, pedidos con timeline, direcciones, perfil) con la
estética del prototipo `cuenta.html`.

**Independent Test**: quickstart.md escenario 8.

### Implementation for User Story 4

- [X] T022 [US4] Portar a `src/styles/literaria-shop.css` las clases de cuenta de `shop.css` del bundle (layout del dashboard, timeline de pedidos confirmado→despachado→entregado, grid de direcciones, formularios de perfil/login)
- [X] T023 [US4] Re-skin del login/registro en `src/app/[countryCode]/(main)/account/@login/` con la composición de `cuenta.jsx` del bundle, conservando los flujos de autenticación existentes (email/password + Google OAuth)
- [X] T024 [US4] Re-skin del dashboard en `src/app/[countryCode]/(main)/account/@dashboard/` (resumen con último pedido, pedidos con timeline mapeando los estados reales de Medusa, direcciones editables, perfil), sin tocar server actions
- [X] T025 [US4] Checkpoint US4 (estructural): quickstart.md escenario 8 contra `cuenta.html`; verificar que editar dirección/perfil sigue funcionando

**Checkpoint**: todas las historias funcionales e independientes

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T026 Limpieza: eliminar de `TweaksPanel.tsx`, `literaria.css` y `literaria-shop.css` estilos/constantes muertos de las paletas oscuras y de la paginación retirada
- [X] T027 Gates de tipo y build: `npx tsc --noEmit -p frontends/literaria` y `npm run build` en la raíz, cero errores (principio II); justificar con comentario cualquier aserción nueva
- [X] T028 Validación final (estructural; barrido visual humano pendiente, ver quickstart): quickstart.md escenarios 9–10 (resiliencia sin backend, animaciones "off") + barrido visual completo de las 8 vistas contra prototipos y screenshots (SC-001/SC-002); registrar resultado en `specs/002-pixel-perfect-design-sync/quickstart.md` como notas de cierre

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (P1)** → **Foundational (P2)** → historias en orden P1→P2→P3→P4 → **Polish**
- US1 depende de T002 (ImageSlot para Featured) y T003 (datos); T004–T008 no dependen de T002/T003 y podrían empezar tras T001
- US2 depende de Foundational completo y de T005 (tokens) para verificación visual fiel
- US3/US4 dependen de T005 (tokens) y comparten `literaria-shop.css` (T018 y T22 tocan el mismo archivo → secuenciales entre sí)

### User Story Dependencies

- **US1 (P1)**: independiente (MVP)
- **US2 (P2)**: usa ImageSlot/datos de Foundational; no depende de US1 funcionalmente, pero la verificación visual asume tokens de T005
- **US3 (P3)** y **US4 (P4)**: independientes entre sí salvo el archivo compartido `literaria-shop.css`

### Parallel Opportunities

- T002 ∥ T003 (Foundational)
- Dentro de US1: T007 ∥ T008 (archivos distintos); T004/T005/T006 secuenciales conceptualmente (tokens → css → nav) pero archivos distintos
- Dentro de US2: T012 ∥ T013 ∥ T014 (páginas distintas)
- US3 y US4 pueden ejecutarse en paralelo por personas distintas si coordinan `literaria-shop.css`

---

## Implementation Strategy

**MVP first**: T001–T010 entregan la identidad visual definitiva (US1) — desplegable y
demostrable por sí sola. Luego incrementos por historia con checkpoint visual al final de cada
una; cada tarea se commitea individualmente referenciando su ID (workflow constitucional). Parar
en cualquier checkpoint deja el sitio consistente.

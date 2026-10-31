# Research: Alineación pixel-perfect con el bundle de diseño canónico

**Fase 0** · Branch `002-pixel-perfect-design-sync` · 2026-06-12

Fuente: bundle canónico en `/tmp/design-bundle/librer-a/` (URL en constitución v1.1.1).
No quedaron NEEDS CLARIFICATION en el spec; esta fase consolida los valores exactos del bundle y
las decisiones técnicas con sus alternativas.

## R1 — Tokens de las 12 paletas claras

**Decision**: copiar literalmente los 12 sets de `shared.jsx` L93-105 del bundle a `PALETTES` en
`TweaksPanel.tsx`, conservando claves (`cream`, `bone`, `olive`, `riso`, `memphis`, `lavanda`,
`glacier`, `mono`, `highlighter`, `terracota`, `rosa`, `salvia`), swatches (`colors[4]`) y los 7
tokens (`bg`, `fg`, `fg-soft`, `fg-muted`, `accent`, `alt`, `gold`). Default: `cream`
(`#EFE7D6 / #1A1A1A / #E84A2C / #2E5A3F`, gold `#B8842A`).

**Rationale**: pixel-perfect exige los hex exactos; cualquier "aproximación" viola el principio I.

**Alternatives considered**: mantener además las paletas oscuras actuales → rechazado por decisión
explícita del usuario (fiel al diseño final, que es solo claro).

## R2 — Defaults de tweaks del diseño final

**Decision**: `TWEAKS_DEFAULTS` del bundle (`shared.jsx` L919-931) → DEFAULTS del panel:
`palette: "cream"`, `fontPair: "editorial"`, `italicStyle: "serif"`, `scale: 1`,
`density: "comfy"`, `animations: "rich"`, `cursor: false`, `findScale: 1`, `heroLogo: "tinta"`,
`heroSpeed: 12`, **nuevo** `brandScale: 1` (slider 0.8–2.4 → `--brand-scale`, consumido por
`.nav__brand` con `font-size: calc(21px * var(--brand-scale))` como en `styles.css` del bundle).

**Rationale**: son los valores con los que el diseñador cerró la iteración (chat 3: tweak de
escala de logo; chat 4: estado final).

**Alternatives considered**: exponer `brandScale` como prop fija — rechazado: el diseño lo define
como tweak de usuario.

## R3 — Migración de preferencias guardadas (storage)

**Decision**: bump a `literaria-tweaks-v4`; al hidratar, aceptar solo claves de paleta presentes
en las 12 nuevas y valores dentro de rango; lo demás cae a DEFAULTS. Se añade `"literaria-tweaks-v3"`
a la lista de claves legacy que ya se purgan al cargar.

**Rationale**: las paletas eliminadas no tienen equivalente; el patrón de purga de claves legacy
ya existe en `TweaksPanel.tsx` (L93-95) — se reutiliza tal cual.

**Alternatives considered**: mapear paletas viejas→nuevas (p. ej. `dark`→`cream`) — rechazado por
YAGNI: descartar es seguro y el spec lo permite (FR-006, edge case documentado).

## R4 — Evitar FOUC con el nuevo default claro

**Decision**: cambiar los valores `:root` de `src/styles/literaria.css` a los tokens Crema (hoy
están en los oscuros). El CSS llega antes del primer paint en App Router, así que la primera
pintura ya es Crema; `applyTweaks` solo re-aplica si hay preferencias guardadas.

**Rationale**: cero JS adicional; el prototipo hace lo mismo conceptualmente (defaults aplicados
en mount, pero en producción SSR el CSS estático es la garantía).

**Alternatives considered**: script inline bloqueante que lea localStorage antes del paint —
rechazado: complejidad innecesaria; el caso "visitante con paleta guardada distinta" tolera un
re-paint igual que hoy.

## R5 — ImageSlot con datos reales

**Decision**: componente presentacional `ImageSlot.tsx` con props
`{ src?: string; alt: string; shape: "circle" | "rounded"; size?: number }`. Con `src` renderiza
`<img>` con `object-fit: cover` (circle) o `contain` (rounded, logos); sin `src` renderiza el
placeholder rayado del prototipo (franjas diagonales con `repeating-linear-gradient` sobre
`color-mix(in oklab, var(--fg) 8%, transparent)` + etiqueta mono "Foto"/"Logo"). Usos: Featured
(foto autor circular + logo editorial rounded radius 4, como `app.jsx` L89/L97), perfil de autor
y grilla "otros autores" (`autor.jsx` L60), perfil y grilla de editoriales (`editorial.jsx` L63).

**Datos**: autor → `metadata.image` (string URL, campo nuevo opcional en `AuthorCollection` de
`medusa-client.ts` y en el tipo `Author` de `books.ts`); editorial → campos nuevos opcionales
`logo?` y `type` en `PUBLISHERS` de `books.ts` (los `type` se copian de los datos del bundle,
`shared.jsx` L61-67, p. ej. Anagrama: "Independiente · Narrativa y ensayo").

**Rationale**: el `<image-slot>` del prototipo es un web component del runtime de diseño
(drag-and-drop + sidecar) — irreproducible y descartado por decisión de producto; lo que se
preserva es la geometría (circle 52–56px, rounded 56px radius 4) y el estado vacío.

**Alternatives considered**: subir imágenes a Medusa File API con UI de carga — rechazado: fuera
de alcance del spec; las imágenes se cargan por el admin de Medusa (metadata) cuando existan.

## R6 — Scroll infinito + filtros en catálogo

**Decision**: client-side en `CollectionView.tsx`: el server component ya entrega la lista
completa (≤200 libros, una llamada); la vista revela lotes de 12 con un sentinel
`IntersectionObserver` (patrón de `coleccion.jsx`: sentinel al final del grid, `rootMargin`
generoso, mensaje "Fin del catálogo" cuando `visible >= filtered.length`). Filtros género/
editorial/formato + orden (relevancia/precio/año/título) + toggle grid/lista operan sobre la
lista en memoria y resetean el contador de visibles. La paginación por botones se elimina.

**Rationale**: replica el comportamiento del prototipo sin tocar la capa de datos ni el backend;
con ≤200 items el filtrado en memoria es trivial (principio V).

**Alternatives considered**: paginación server-side con cursors de Medusa — rechazado: complejidad
sin beneficio al volumen actual del catálogo y rompería el patrón visual de scroll continuo.

## R7 — Búsqueda: tabs y footer-search → overlay

**Decision**: `SearchView` añade tabs (Todo/Libros/Autores/Editoriales/Colecciones) que filtran
las secciones agrupadas ya existentes; placeholders rotativos del prototipo (lista de hints de
`shared.jsx`, rotación ~2.2s) y estado vacío con chips de sugerencia. `FooterSearch` deja de
navegar: despacha `literaria:open-search` (evento ya existente en el sistema) con la query; el
`Shell` ya escucha ese evento y abre `SearchOverlay` con la query inicial.

**Rationale**: chat 3 lo fija explícitamente ("el footer search abre el overlay del nav"); el bus
de eventos `literaria:*` ya existe — cero infraestructura nueva.

**Alternatives considered**: navegar a `/busqueda?q=` (comportamiento actual) — rechazado: contradice
la iteración final del diseño.

## R8 — Re-skin de bolsa/checkout y cuenta sin tocar lógica

**Decision**: portar las clases relevantes de `shop.css` del bundle (secciones `.cart-*`,
`.checkout-*`, `.account-*`, timeline de pedidos) a `literaria-shop.css`, y reestructurar el JSX
de presentación de `/bolsa`, `/checkout` y `account/@login` + `@dashboard` para usar esa
composición (lista de items, formulario por secciones, resumen sticky, timeline
confirmado→despachado→entregado). Server actions, hooks de pago (Stripe) y mutaciones de Medusa
quedan byte-idénticos; los métodos de pago mostrados son los que la pasarela real ofrece.

**Rationale**: separa riesgo visual de riesgo comercial (SC-005: el flujo de pago no cambia de
comportamiento); cumple el mandato constitucional de que las rutas de compra fallen en voz alta.

**Alternatives considered**: recrear el checkout one-page literal del prototipo (PSE/Nequi/
Servientrega) — rechazado: implicaría pasarelas nuevas; el spec lo excluye (Assumptions).

## R9 — Nav no fijo

**Decision**: `.nav` pasa de `position: fixed` a `position: absolute` (top de página), como
`styles.css` del bundle; el hero ya reserva el espacio. Links: solo Autores (`/autor`) y
Editoriales (`/editorial`) + Buscar/Cuenta/Bolsa; se elimina Catálogo y Colecciones del nav (el
catálogo sigue accesible desde footer, marquee y colecciones de la home).

**Rationale**: chat 4 ronda 2 ("non-sticky nav") y ronda 3 (menú depurado).

**Alternatives considered**: sticky con auto-hide — rechazado: el prototipo final es absolute simple.

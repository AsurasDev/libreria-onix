# Feature Specification: Alineación pixel-perfect con el bundle de diseño canónico

**Feature Branch**: `002-pixel-perfect-design-sync`

**Created**: 2026-06-12

**Status**: Draft

**Input**: User description: "Alinear el storefront pixel-perfect con el bundle de diseño canónico (Claude Design handoff, constitución v1.1.1). La implementación actual se basó en una versión anterior del handoff; las iteraciones finales (chats 3 y 4 del bundle) no están reflejadas. 13 brechas identificadas, 3 decisiones de producto confirmadas, prioridades P1–P4."

> **Fuente de verdad visual**: bundle de Claude Design fijado en la constitución v1.1.1
> (`https://api.anthropic.com/v1/design/h/aLddvGTWqkBXhdWyG45GQw`), extraído en
> `/tmp/design-bundle/librer-a/`. Los prototipos HTML/CSS/JSX de `librer-a/project/` definen el
> resultado visual esperado; los transcripts de `librer-a/chats/` documentan la intención final.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Identidad visual final en home y navegación (Priority: P1)

Un visitante que llega a la tienda ve la identidad visual definitiva del diseño: sitio claro con la
paleta "Crema" por defecto, el logotipo giratorio "Gota de tinta" en el héroe, la barra de navegación
simplificada (Autores · Editoriales · Buscar · Cuenta · Bolsa) que se desplaza con la página (no fija),
y el panel de tweaks ofrece exactamente las 12 paletas claras del diseño más el nuevo control de tamaño
del logotipo del nav.

**Why this priority**: la paleta y la navegación afectan todas las páginas; ninguna otra brecha puede
verificarse pixel-perfect mientras los tokens base estén desactualizados. Es la base del resto del ciclo.

**Independent Test**: abrir la home en un navegador limpio (sin preferencias guardadas) y compararla
lado a lado con `index.html` del bundle: paleta, logo, nav, marquee con términos enlazados, sección
Featured con logo de editorial y links de autor.

**Acceptance Scenarios**:

1. **Given** un navegador sin preferencias guardadas, **When** el visitante abre la home, **Then** el
   fondo es Crema `#EFE7D6`, el texto `#1A1A1A`, el acento `#E84A2C` y el ornamento del héroe es la
   variante "Gota de tinta" girando a velocidad 12.
2. **Given** el panel de tweaks abierto, **When** el visitante revisa las paletas, **Then** ve
   exactamente 12 opciones (Crema, Hueso, Oliva, Riso, Memphis, Lavanda, Glaciar, Mono, Marcador,
   Terracota, Rosa, Salvia) — sin paletas oscuras — y un deslizador de tamaño del logotipo (0.8×–2.4×)
   que escala visiblemente "Literaria." en el nav.
3. **Given** cualquier página, **When** el visitante mira el nav, **Then** los únicos links de sección
   son "Autores" y "Editoriales", acompañados de Buscar ⌕, Cuenta y Bolsa con contador, y al hacer
   scroll el nav se desplaza con el contenido (no queda fijo).
4. **Given** la home, **When** el visitante hace clic en un término del marquee o en el nombre del autor
   o el logo de la editorial en la sección destacada, **Then** navega a la colección, búsqueda, perfil
   de autor o perfil de editorial correspondiente.
5. **Given** un visitante con preferencias de tweaks guardadas de la versión anterior (paleta oscura),
   **When** vuelve al sitio, **Then** ve los nuevos valores por defecto sin errores (las preferencias
   antiguas incompatibles se descartan).

---

### User Story 2 - Exploración del catálogo, perfiles y búsqueda (Priority: P2)

Un lector explora el catálogo completo con scroll infinito y filtros (género, editorial, formato),
ordena y alterna entre vista de cuadrícula y lista; visita perfiles de autor y editorial que muestran
foto/logo reales (o placeholder rayado), badges de tipo de editorial, y usa la búsqueda con pestañas de
filtro y resultados agrupados. El buscador gigante del pie de la home abre el overlay de búsqueda.

**Why this priority**: es el corazón de la experiencia de descubrimiento de la librería y concentra la
mayor cantidad de brechas funcionales del rediseño (5 de 13).

**Independent Test**: navegar catálogo → perfil de autor → perfil de editorial → búsqueda comparando
cada vista con `coleccion.html`, `autor.html`, `editorial.html` y `busqueda.html` del bundle.

**Acceptance Scenarios**:

1. **Given** la página de catálogo/colección, **When** el lector llega al final de la lista, **Then**
   se cargan más libros automáticamente (sin botones de paginación) y al agotarse el catálogo aparece
   el mensaje de fin.
2. **Given** la barra de herramientas del catálogo, **When** el lector combina filtros de género,
   editorial y formato con un criterio de orden (precio/año/título), **Then** la cuadrícula refleja la
   combinación y puede alternar entre vista de cuadrícula y lista.
3. **Given** un perfil de editorial, **When** se muestra su tarjeta o encabezado, **Then** incluye el
   badge de tipo (p. ej. "Independiente · Narrativa y ensayo") y su logo en un slot cuadrado redondeado
   de 56px (imagen real si existe; placeholder rayado si no).
4. **Given** un perfil de autor, **When** se muestra, **Then** la foto del autor aparece en slot
   circular (52–56px en grillas) con imagen real o placeholder rayado, sin controles de arrastre.
5. **Given** la página de búsqueda, **When** el lector escribe una consulta, **Then** ve pestañas
   Todo/Libros/Autores/Editoriales/Colecciones, resultados agrupados por sección, y al no haber
   resultados un estado vacío con sugerencias; el campo muestra placeholders rotativos.
6. **Given** la home, **When** el lector usa el buscador del pie de página, **Then** se abre el overlay
   de búsqueda del nav con la consulta pre-cargada (no navega a otra página).

---

### User Story 3 - Bolsa y checkout con el visual del prototipo (Priority: P3)

Un comprador revisa su bolsa y completa la compra en una experiencia visual idéntica al prototipo
one-page: lista de items con cantidades, formulario por secciones (contacto, dirección, envío, pago) y
resumen sticky — mientras el cobro real sigue procesándose con la pasarela existente.

**Why this priority**: es la ruta de conversión; depende de los tokens de P1 pero su lógica comercial
ya funciona, así que el riesgo es solo visual.

**Independent Test**: agregar libros a la bolsa, abrir `/bolsa` y completar un checkout de prueba,
comparando contra `bolsa.html` y los screenshots `bolsa-*.png` del bundle.

**Acceptance Scenarios**:

1. **Given** una bolsa con items, **When** el comprador la abre, **Then** la lista de items, los
   controles de cantidad y el resumen sticky (subtotal, envío, total) coinciden visualmente con el
   prototipo.
2. **Given** el flujo de checkout, **When** el comprador avanza por contacto, dirección, método de
   envío y pago, **Then** las secciones siguen el diseño del prototipo y el pago se procesa con la
   pasarela real existente sin cambios de comportamiento.
3. **Given** una bolsa vacía, **When** el comprador la abre, **Then** ve el estado vacío del prototipo
   (`bolsa-empty.png`).

---

### User Story 4 - Cuenta con el diseño literaria (Priority: P4)

Un cliente inicia sesión o se registra en pantallas con la estética literaria y gestiona su cuenta en
un dashboard con resumen del último pedido, historial de pedidos con línea de tiempo
(confirmado → despachado → entregado), direcciones editables y perfil.

**Why this priority**: completa la cobertura pixel-perfect del storefront, pero es la sección menos
visitada y su funcionalidad ya existe.

**Independent Test**: iniciar sesión y recorrer resumen, pedidos, direcciones y perfil comparando con
`cuenta.html` del bundle.

**Acceptance Scenarios**:

1. **Given** un visitante sin sesión, **When** abre la cuenta, **Then** ve el login/registro con la
   estética literaria (tipografías, tokens y composición del prototipo).
2. **Given** un cliente con pedidos, **When** abre la sección de pedidos, **Then** cada pedido muestra
   su línea de tiempo de estados según el diseño.
3. **Given** el dashboard, **When** el cliente navega entre resumen, direcciones y perfil, **Then**
   cada vista coincide con la composición del prototipo y las acciones existentes (editar dirección,
   actualizar perfil) siguen funcionando.

---

### Edge Cases

- ¿Qué pasa cuando un autor o editorial no tiene imagen cargada en el catálogo? → el slot muestra el
  placeholder rayado del diseño, nunca un espacio roto ni un icono genérico del navegador.
- ¿Qué pasa con las preferencias de tweaks guardadas que referencian una paleta eliminada (p. ej. la
  oscura)? → se descartan y el sitio carga con los nuevos valores por defecto, sin pantalla en blanco.
- ¿Qué pasa cuando el backend no está disponible? → catálogo, autores y editoriales siguen navegables
  con los datos locales de respaldo (principio constitucional VII); bolsa y checkout fallan con error
  visible.
- ¿Qué pasa si el catálogo filtrado devuelve cero resultados? → la cuadrícula muestra el estado vacío y
  el mensaje de fin de catálogo no aparece duplicado.
- ¿Qué pasa con usuarios con `prefers-reduced-motion` o el nivel de animación "off"? → el logo "Gota de
  tinta" y el scroll infinito siguen funcionales sin animaciones decorativas.
- ¿Qué pasa en pantallas angostas (<900px)? → el nav, los filtros del catálogo y el resumen sticky de la
  bolsa se reorganizan como definen los prototipos en sus media queries.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema de personalización MUST ofrecer exactamente las 12 paletas claras del bundle
  (tokens de `shared.jsx` L93-105) y MUST usar "Crema" como paleta inicial; las paletas oscuras
  anteriores se eliminan.
- **FR-002**: El primer render del sitio (antes de cualquier preferencia) MUST mostrar los tokens Crema
  sin destello de la paleta anterior.
- **FR-003**: El ornamento del héroe MUST usar la variante "Gota de tinta" por defecto con velocidad 12;
  las 8 variantes siguen disponibles en el panel de tweaks.
- **FR-004**: El panel de tweaks MUST incluir un control de escala del logotipo del nav (rango
  0.8×–2.4×) cuyo efecto es visible de inmediato en todas las páginas.
- **FR-005**: La navegación MUST mostrar únicamente "Autores" y "Editoriales" como links de sección,
  más Buscar, Cuenta y Bolsa con contador, y MUST desplazarse con la página (no permanecer fija).
- **FR-006**: Las preferencias de personalización guardadas con el esquema anterior MUST descartarse de
  forma segura en la primera visita posterior al cambio.
- **FR-007**: Los términos del marquee, los nombres de autor y los logos de editorial de la sección
  destacada MUST ser enlaces a su colección, búsqueda o perfil correspondiente.
- **FR-008**: El catálogo/colección MUST cargar resultados adicionales automáticamente al llegar al
  final (scroll infinito) y MUST mostrar el mensaje de fin de catálogo al agotarse; la paginación por
  botones se elimina.
- **FR-009**: El catálogo MUST permitir filtrar por género, editorial y formato simultáneamente,
  ordenar por precio, año o título, y alternar entre vista de cuadrícula y lista.
- **FR-010**: Las tarjetas y perfiles de editorial MUST mostrar el badge de tipo de editorial tal como
  define el prototipo.
- **FR-011**: Autores y editoriales MUST mostrar su imagen real (foto circular 52–56px; logo cuadrado
  redondeado 56px) proveniente del catálogo, con placeholder rayado cuando no exista imagen; no hay
  arrastre ni persistencia local de imágenes (decisión de producto: difiere del prototipo).
- **FR-012**: La página de búsqueda MUST ofrecer pestañas de filtro (Todo/Libros/Autores/Editoriales/
  Colecciones), resultados agrupados por sección, placeholders rotativos en el campo y estado vacío con
  sugerencias.
- **FR-013**: El buscador del pie de la home MUST abrir el overlay de búsqueda con la consulta
  pre-cargada en lugar de navegar a otra página.
- **FR-014**: La bolsa y el checkout MUST adoptar la composición visual del prototipo one-page (lista
  de items, formulario por secciones, resumen sticky, estado vacío) manteniendo intacto el
  comportamiento actual de pago y envío.
- **FR-015**: Las pantallas de cuenta (login/registro, resumen, pedidos con línea de tiempo,
  direcciones, perfil) MUST adoptar la estética literaria del prototipo conservando la funcionalidad
  existente.
- **FR-016**: Todas las vistas modificadas MUST conservar la navegabilidad con datos locales de
  respaldo cuando el backend no responda (catálogo/autores/editoriales), y las rutas de compra MUST
  fallar con error visible (principio constitucional VII).

### Key Entities

- **Paleta**: conjunto nombrado de 7 tokens de color (fondo, texto, texto suave, texto atenuado,
  acento, alterno, dorado); 12 instancias claras definidas por el bundle.
- **Preferencias de personalización (tweaks)**: paleta, pareja tipográfica, estilo de itálicas, escala
  tipográfica, densidad, nivel de animación, variante y velocidad del logo del héroe, escala del
  logotipo del nav (nuevo), escala del buscador, cursor; persisten por visitante.
- **Autor**: perfil con nombre, biografía, país, foto (opcional) y libros asociados.
- **Editorial**: perfil con nombre, ciudad, año de fundación, tipo (badge), logo (opcional) y libros
  asociados.
- **Libro**: producto con título, autor, editorial, género, formato, precio y portada; filtrable por
  género/editorial/formato.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En una comparación lado a lado página por página (home, catálogo, producto, autor,
  editorial, búsqueda, bolsa, cuenta) contra los prototipos del bundle, un revisor no encuentra
  diferencias visuales perceptibles en composición, color, tipografía ni espaciado (criterio
  constitucional de pixel-perfect).
- **SC-002**: El 100% de las 13 brechas identificadas queda cerrado y verificado en navegador antes de
  fusionar la rama.
- **SC-003**: Un visitante nuevo ve el sitio con la identidad Crema definitiva en su primera carga, sin
  destello de la paleta anterior, en el 100% de las páginas.
- **SC-004**: Un lector puede recorrer el catálogo completo (filtrado y sin filtrar) únicamente con
  scroll, sin interactuar con controles de paginación.
- **SC-005**: Un comprador completa un pedido de prueba de inicio a fin sin cambios de comportamiento
  respecto al flujo actual (mismos pasos de pago, mismo resultado de orden).
- **SC-006**: Los visitantes con preferencias guardadas de la versión anterior no experimentan errores
  ni estados visuales rotos en su primera visita tras el despliegue.

## Assumptions

- El bundle extraído en `/tmp/design-bundle/librer-a/` corresponde exactamente al URL canónico fijado en
  la constitución v1.1.1; si falta, se re-descarga del mismo URL.
- Las imágenes de autores y editoriales provienen de los datos del catálogo (campos de metadatos ya
  previstos en el modelo de dominio); si el catálogo aún no tiene imágenes cargadas, el placeholder
  rayado es el estado normal y aceptable en producción.
- El re-skin de bolsa/checkout y cuenta no altera server actions, pasarela de pago (Stripe) ni flujos
  de Medusa; los métodos de pago colombianos del prototipo (PSE, Nequi) son decorativos solo si la
  pasarela real no los ofrece — no se implementan pasarelas nuevas.
- Las 12 parejas tipográficas, el sistema de eventos de tweaks, los clamps de espaciado y las 8
  variantes del logo ya están alineados con el bundle y quedan fuera del alcance.
- La verificación visual se hace en navegador de escritorio contra los prototipos y screenshots del
  bundle; los breakpoints responsive siguen las media queries de los propios prototipos.
- El descarte de preferencias antiguas es aceptable como migración (decisión implícita del rediseño:
  las paletas eliminadas no tienen equivalente).

# Feature Specification: Verificación pixel-perfect contra el diseño en vivo y cierre del trigger del buscador del pie

**Feature Branch**: `003-verify-live-design-footer-search`

**Created**: 2026-06-18

**Status**: Implemented (corrección ya aplicada en PR #2, commit `437da58`)

**Input**: User description: "Verificación y cierre pixel-perfect del storefront contra el proyecto canónico en vivo de Claude Design 'Librería' (conector MCP claude_design, projectId 019e2912-e7b5-7656-8e52-62b855bf1765). La feature 002 ya implementó el diseño; la verificación contra la fuente en vivo detectó una única brecha real: el botón del buscador universal del pie de la home (clase footer-find__form--trigger) carecía de las reglas de esa variante. Alcance acotado a portar esas reglas; sin cambios de lógica ni de otras páginas."

> **Fuente de verdad visual**: el proyecto **en vivo** de Claude Design "Librería"
> (`projectId 019e2912-e7b5-7656-8e52-62b855bf1765`, owner Eduar), accedido a través del
> conector MCP `claude_design`. Reemplaza al bundle de handoff estático que usó la feature 002
> (cuyo enlace de share expiró). El archivo de referencia para esta brecha es `styles.css` del
> proyecto en vivo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El buscador universal del pie de la home se ve idéntico al diseño (Priority: P1)

Un visitante que llega al pie de la página de inicio ve el "buscador universal" — un bloque grande
con un ícono ⌕, un texto fantasma rotativo y un botón "Buscar." — exactamente como en el diseño
canónico: el área ocupa todo el ancho, con fondo transparente y texto alineado a la izquierda, y al
pasar el cursor por encima el botón "Buscar." se eleva y se tiñe del color de acento (con su punto
en el color de fondo). Al hacer clic, se abre el overlay de búsqueda.

**Why this priority**: es la única diferencia visual detectada entre la implementación y la fuente de
diseño en vivo; cerrarla completa el criterio pixel-perfect del storefront (principio constitucional I).

**Independent Test**: abrir la home, desplazarse al pie, comparar el bloque del buscador universal y su
estado hover contra el render del proyecto en vivo "Librería"; confirmar ancho completo, fondo
transparente, alineación a la izquierda y el levantamiento del botón en hover.

**Acceptance Scenarios**:

1. **Given** la home cargada, **When** el visitante observa el bloque del buscador universal en el pie,
   **Then** ocupa todo el ancho disponible, con fondo transparente y el contenido alineado a la
   izquierda, igual que el prototipo.
2. **Given** el bloque del buscador del pie, **When** el visitante pasa el cursor sobre él, **Then** el
   botón "Buscar." se desplaza ligeramente (efecto de elevación) y adopta el color de acento con su
   punto en el color de fondo.
3. **Given** el bloque del buscador del pie, **When** el visitante hace clic, **Then** se abre el
   overlay de búsqueda (comportamiento ya existente, sin cambios).
4. **Given** cualquier otra página o sección del storefront, **When** se compara contra el diseño en
   vivo, **Then** no se detecta ninguna otra diferencia visual (el resto ya coincide desde la feature
   002).

### Edge Cases

- ¿Qué pasa con el deslizador "Buscador" del panel de tweaks (escala `find-scale`)? El alto mínimo del
  área de entrada del trigger debe escalar con ese ajuste, igual que el prototipo.
- ¿Qué pasa en pantallas angostas? El bloque del buscador del pie sigue las mismas reglas responsive ya
  presentes para `footer-find__form`; la variante trigger no introduce reglas responsive nuevas.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El botón del buscador universal del pie de la home MUST renderizarse a ancho completo,
  con fondo transparente y contenido alineado a la izquierda, idéntico al prototipo en vivo.
- **FR-002**: Al pasar el cursor sobre el bloque del buscador del pie, el botón de envío "Buscar."
  MUST mostrar el efecto de elevación y teñirse del color de acento, con su punto en el color de fondo.
- **FR-003**: El área de entrada del trigger MUST respetar la escala del buscador (`find-scale`) del
  panel de tweaks en su alto mínimo, como en el prototipo.
- **FR-004**: El comportamiento funcional del buscador del pie (abrir el overlay de búsqueda con la
  consulta) MUST permanecer sin cambios.
- **FR-005**: Ninguna otra página, componente ni regla de estilo del storefront MUST cambiar como parte
  de este alcance (brecha única).
- **FR-006**: La verificación de paridad visual MUST realizarse contra el proyecto **en vivo** de Claude
  Design (no contra un bundle estático), accedido mediante el conector MCP `claude_design`.

### Key Entities

- **Proyecto de diseño en vivo "Librería"**: la fuente canónica de verdad visual en claude.ai/design
  (`projectId 019e2912-e7b5-7656-8e52-62b855bf1765`), de la cual se deriva el estilo de referencia del
  buscador del pie (`styles.css`).
- **Bloque del buscador universal del pie (trigger)**: el botón de ancho completo en el pie de la home
  que, al activarse, abre el overlay de búsqueda; difiere de la variante de formulario del overlay solo
  en su presentación (ancho completo, fondo transparente, hover).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En una comparación lado a lado del pie de la home contra el render del proyecto en vivo,
  un revisor no encuentra diferencias visuales perceptibles en el bloque del buscador universal, ni en
  reposo ni en hover.
- **SC-002**: La verificación completa del storefront contra la fuente en vivo arroja **cero** brechas
  visuales pendientes (la única detectada queda cerrada).
- **SC-003**: La compilación de producción del storefront pasa sin errores tras el cambio.
- **SC-004**: No se modifica ninguna otra vista: la cantidad de archivos tocados se limita a la hoja de
  estilos que aloja las reglas del buscador del pie.

## Assumptions

- El proyecto en vivo "Librería" en claude.ai/design es la fuente de verdad vigente y reemplaza al
  bundle de handoff de la feature 002, cuyo enlace de share ya expiró.
- El resto del diseño ya está implementado pixel-perfect por la feature 002 (verificado: `shop.css`
  222/222 clases cubiertas, `styles.css`/`shared.jsx` coincidentes, copy de la home idéntico); esta
  feature se limita estrictamente a la única brecha detectada.
- Las reglas a portar se toman literalmente del `styles.css` del proyecto en vivo (la variante
  `footer-find__form--trigger` y la base `button.footer-find__form`), sin reinterpretación.
- La corrección ya fue aplicada y empujada al PR #2 (commit `437da58`); este documento formaliza la
  verificación contra la fuente en vivo y la brecha cerrada.

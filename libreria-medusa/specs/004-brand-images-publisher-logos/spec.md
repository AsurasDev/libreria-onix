# Feature Specification: Imágenes de marca — logos de editorial gestionables + fotos de autor

**Feature Branch**: `004-brand-images-publisher-logos`

**Created**: 2026-06-19

**Status**: Draft

**Input**: User description: "Imágenes de marca: logos de editorial gestionables desde el admin + fotos de autor cableadas. Las imágenes de autor y los logos de editorial siempre muestran el placeholder rayado porque no hay datos que las alimenten. Modelar editoriales como categorías de producto (padre 'Editoriales', metadata logo/city/since/type/blurb), gestionadas nativamente en el admin; poblar y verificar las fotos de autor. Imágenes = URLs en metadata (sin subida de archivos)."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Logos de editorial gestionables desde el admin (Priority: P1)

Una persona del equipo gestiona el catálogo desde el panel de administración y necesita asignar el
logo (y la ficha: ciudad, año de fundación, tipo, descripción) de cada editorial. Una vez asignado el
logo, este aparece en la tienda donde se muestran editoriales: la sección destacada de la home, el
índice de editoriales, el perfil de cada editorial y la grilla de "otras editoriales". Donde una
editorial todavía no tiene logo, la tienda muestra el placeholder de marca (no un espacio roto).

**Why this priority**: hoy los logos de editorial **nunca** se muestran (no existe ninguna fuente de
datos gestionable); cerrar esto da paridad con los autores y completa la identidad visual de la tienda
para la marca de cada editorial.

**Independent Test**: en el admin, asignar un logo a una editorial; abrir la tienda y verificar que el
logo aparece en los cuatro lugares; quitar el logo de otra editorial y verificar que cae al placeholder
de marca. No requiere tocar autores.

**Acceptance Scenarios**:

1. **Given** una editorial sin logo, **When** el administrador le asigna un logo (una URL de imagen)
   desde el panel, **Then** ese logo aparece en la tienda (home destacada, índice, perfil y grilla de
   "otras editoriales") sin cambios de código ni nuevo despliegue del storefront.
2. **Given** una editorial sin logo asignado, **When** un visitante ve cualquier vista de editoriales,
   **Then** se muestra el placeholder de marca (cuadro redondeado), nunca una imagen rota.
3. **Given** que el administrador edita la ficha de una editorial (ciudad, año, tipo, descripción),
   **When** guarda los cambios, **Then** la tienda refleja esos datos en el perfil y el badge de tipo
   de la editorial.
4. **Given** que el catálogo de datos de editoriales no está disponible temporalmente, **When** un
   visitante abre una vista de editoriales, **Then** la página sigue navegable con la información de
   respaldo y los placeholders (sin error visible).
5. **Given** un libro de una editorial, **When** se asigna ese libro a su editorial, **Then** no se
   altera su asignación de género ni su vínculo de autor (las clasificaciones conviven).

---

### User Story 2 - Fotos de autor visibles cuando hay datos (Priority: P2)

Un visitante que recorre la tienda ve la foto real de un autor (en la sección destacada de la home, el
índice de autores y la grilla de "otros autores") cuando esa foto ha sido cargada para el autor; cuando
no hay foto, ve el placeholder de marca. El equipo puede cargar la foto de un autor desde el panel de
administración (asignando una URL de imagen a la ficha del autor).

**Why this priority**: el camino de datos de autor ya existe pero no hay fotos cargadas, así que hoy
todos muestran placeholder; habilitar y poblar las fotos completa la paridad de imágenes de marca. Es
P2 porque la mecánica de render ya está y el riesgo es menor que el de editoriales (que no existían).

**Independent Test**: cargar una foto a un autor desde el admin y verificar que aparece en los tres
lugares; un autor sin foto sigue mostrando el placeholder.

**Acceptance Scenarios**:

1. **Given** un autor sin foto, **When** el administrador le asigna una foto (URL de imagen), **Then**
   la foto aparece en la home destacada, el índice de autores y la grilla de "otros autores".
2. **Given** un autor sin foto, **When** un visitante ve cualquier vista de autores, **Then** se
   muestra el placeholder de marca (círculo), nunca una imagen rota.
3. **Given** que el catálogo de autores no está disponible temporalmente, **When** un visitante abre
   una vista de autores, **Then** la página sigue navegable con respaldo y placeholders.

---

### Edge Cases

- ¿Qué pasa si una URL de logo/foto está rota o no carga? → la vista cae al placeholder de marca, sin
  espacio roto.
- ¿Qué pasa con una editorial que aparece en los datos de productos pero aún no fue modelada como
  categoría? → se usa la información de respaldo existente (nombre/ciudad/tipo estáticos) y el
  placeholder de logo; nunca un error.
- ¿Qué pasa si el backend está caído? → editoriales y autores siguen navegables con los datos de
  respaldo locales (resiliencia); las rutas de compra no se ven afectadas por esta feature.
- ¿Qué pasa con el filtrado del catálogo por género al introducir la clasificación por editorial? → el
  filtrado por género se mantiene intacto; la nueva clasificación por editorial es aditiva.
- ¿Qué pasa con los tamaños/formas de los slots? → se conservan los del diseño (círculo para fotos de
  autor, cuadro redondeado para logos de editorial); esta feature solo provee datos, no cambia el
  diseño del slot.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST permitir que cada editorial tenga un logo y una ficha (ciudad, año de
  fundación, tipo, descripción) **gestionables desde el panel de administración**, sin requerir cambios
  de código ni un nuevo despliegue del storefront para que se reflejen.
- **FR-002**: La tienda MUST mostrar el logo de una editorial, cuando existe, en las cuatro vistas de
  editoriales: home destacada, índice de editoriales, perfil de editorial y grilla de "otras
  editoriales".
- **FR-003**: Cuando una editorial no tiene logo, la tienda MUST mostrar el placeholder de marca (cuadro
  redondeado) y nunca una imagen rota.
- **FR-004**: El sistema MUST permitir asignar a cada libro su editorial de forma que **no altere** su
  clasificación de género ni su vínculo de autor (las tres clasificaciones conviven).
- **FR-005**: Las vistas de editoriales MUST seguir navegables con información de respaldo y
  placeholders cuando la fuente de datos de editoriales no esté disponible (resiliencia, principio
  constitucional VII).
- **FR-006**: El sistema MUST permitir que cada autor tenga una foto **gestionable desde el panel de
  administración** (URL de imagen en su ficha).
- **FR-007**: La tienda MUST mostrar la foto de un autor, cuando existe, en la home destacada, el índice
  de autores y la grilla de "otros autores"; en su ausencia, el placeholder de marca (círculo).
- **FR-008**: Las imágenes (logos y fotos) MUST referenciarse como URLs en la ficha de la entidad; la
  **subida de archivos de imágenes queda fuera de alcance** (no se implementa almacenamiento de
  archivos).
- **FR-009**: Esta feature MUST NO cambiar el diseño del componente de imagen ni sus estilos, ni la
  experiencia de bolsa/checkout ni de cuenta.
- **FR-010**: El despliegue del backend que habilita estos datos MUST validarse con el flujo de
  despliegue oficial del backend (CLI `mcloud`), conforme al principio constitucional VI.

### Key Entities

- **Editorial (publisher)**: marca que publica libros. Atributos: identificador/slug, nombre, ciudad,
  año de fundación, tipo (p. ej. "Independiente · Narrativa y ensayo"), descripción y **logo** (URL,
  opcional). Se relaciona con los **Libros** que publica. Modelada para gestión nativa en el admin.
- **Autor**: persona que escribe libros. Atributos existentes (nombre, país, años, biografía) más
  **foto** (URL, opcional). Ya relacionada con sus libros.
- **Libro**: producto del catálogo; se relaciona con **una** editorial y **un** autor, y mantiene su
  clasificación de género; las tres clasificaciones conviven.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un administrador puede asignar el logo de una editorial y verlo reflejado en las cuatro
  vistas de la tienda **sin** intervención de desarrollo ni nuevo despliegue del storefront.
- **SC-002**: El 100% de las editoriales con logo asignado muestran su logo en la tienda; el 100% de
  las que no tienen logo muestran el placeholder de marca (0 imágenes rotas).
- **SC-003**: Un administrador puede asignar la foto de un autor y verla reflejada en las tres vistas de
  autores, con el mismo comportamiento de placeholder en su ausencia.
- **SC-004**: Introducir la clasificación por editorial no cambia ningún resultado del filtrado por
  género del catálogo (paridad de resultados antes/después).
- **SC-005**: Con el backend caído, todas las vistas de editoriales y autores siguen renderizando sin
  error visible (resiliencia).
- **SC-006**: En el barrido visual de las 9 pantallas (home, catálogo, colección, producto, autor,
  editorial, búsqueda, bolsa, cuenta) contra el diseño en vivo, no se detectan diferencias perceptibles
  atribuibles a esta feature; logos y fotos aparecen donde hay datos y caen al placeholder donde no.

## Assumptions

- La fuente de verdad visual sigue siendo el proyecto en vivo de Claude Design "Librería"; esta feature
  solo provee **datos** a slots de imagen que ya existen y están alineados con ese diseño.
- Las imágenes son **URLs** alojadas externamente; no se implementa subida ni almacenamiento de
  archivos (queda como feature futura).
- La gestión en el admin se hace con las **capacidades nativas** del panel de administración (edición
  de la entidad y su metadata), sin construir UI de administración a medida.
- Modelar editoriales como una clasificación de catálogo **adicional** (paralela a género y autor) es
  aceptable y no rompe el filtrado existente.
- Las fotos/logos de ejemplo a sembrar (si se siembran) son provisionales; el equipo cargará las reales
  desde el admin. La ausencia de imagen es un estado normal y aceptable en producción.
- El despliegue del backend se valida con `mcloud` y, tras desplegar, se confirma que el storefront
  apunta al backend correcto.

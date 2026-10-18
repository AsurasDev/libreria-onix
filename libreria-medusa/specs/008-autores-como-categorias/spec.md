# Feature Specification: Autores como Categorías con Imágenes

**Feature Branch**: `008-autores-como-categorias`

**Created**: 2026-06-19

**Status**: Draft

**Input**: "quiero ajustar los autores para que no sean colocciones, sino categorias de forma que se le puedan asociar imagenes facilmente"

## Context

Esta especificación modifica el modelo de datos del dominio de autores. Actualmente los autores se representan como **Colecciones** de Medusa, lo que no permite asociarles imágenes de forma nativa. La feature migra los autores a **Categorías de Producto** de Medusa, que sí soportan imagen. Esto implica una enmienda al Principio IV de la constitución del proyecto (Commerce-First Data Model).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Administrador sube imagen de autor (Priority: P1)

Como administrador de la librería, quiero poder subir una imagen representativa para cada autor desde el panel de administración, para que el catálogo tenga presencia visual de los escritores.

**Why this priority**: Es el objetivo central de la feature. Sin esta capacidad, todo lo demás carece de sentido. Las colecciones no tienen campo de imagen; las categorías sí.

**Independent Test**: Con un autor existente en el panel de administración, el admin puede abrir el autor, subir una foto, guardar y confirmar que la imagen aparece en el panel. Esto es independiente del storefront.

**Acceptance Scenarios**:

1. **Given** el admin está en la ficha de un autor en el panel, **When** sube una imagen y guarda, **Then** la imagen queda asociada al autor y es visible en el panel.
2. **Given** un autor sin imagen, **When** el admin guarda sin subir imagen, **Then** el sistema acepta el autor sin imagen (la imagen es opcional).
3. **Given** el admin intenta subir un archivo no-imagen (PDF, ZIP), **When** confirma la subida, **Then** el sistema rechaza el archivo con un mensaje claro.

---

### User Story 2 - Visitante ve imagen del autor en su página (Priority: P2)

Como visitante de la librería, cuando navego a la página de un autor, quiero ver su foto o imagen representativa junto a su biografía y lista de libros, para sentir mayor conexión con el autor.

**Why this priority**: Es el valor visible para el cliente final que justifica la migración técnica.

**Independent Test**: Acceder a `/autor/[slug]` de un autor que tiene imagen asignada y verificar que la imagen aparece en la página.

**Acceptance Scenarios**:

1. **Given** un autor con imagen cargada, **When** el visitante accede a `/autor/[slug]`, **Then** la imagen del autor aparece en el área designada de la página.
2. **Given** un autor sin imagen asignada, **When** el visitante accede a su página, **Then** se muestra una imagen de marcador de posición o el área de imagen se oculta elegantemente (sin elementos rotos).
3. **Given** la URL de un autor existente antes de la migración, **When** el visitante la visita después de la migración, **Then** la página sigue funcionando con el mismo slug (no hay cambios de URL).

---

### User Story 3 - Los libros siguen asociados a sus autores tras la migración (Priority: P1)

Como administrador, después de migrar autores de colecciones a categorías, necesito que todos los libros existentes sigan correctamente asociados a sus respectivos autores, sin pérdida de datos.

**Why this priority**: Es un requisito de integridad de datos crítico. Si los libros pierden su asociación con los autores, el catálogo queda inconsistente.

**Independent Test**: Comparar la lista de libros por autor antes y después de ejecutar la migración: deben coincidir en cantidad y asignación.

**Acceptance Scenarios**:

1. **Given** un libro asignado al autor "García Márquez" antes de la migración, **When** se ejecuta la migración, **Then** el libro sigue apareciendo bajo la categoría "García Márquez" sin ninguna intervención manual.
2. **Given** todos los autores con sus libros antes de la migración, **When** la migración completa, **Then** el número total de libros por autor en el sistema es idéntico al número previo.
3. **Given** un autor sin libros asignados, **When** se ejecuta la migración, **Then** el autor migra correctamente como categoría vacía.

---

### User Story 4 - Imagen de autor visible en listado de autores (Priority: P3)

Como visitante, cuando navego por el listado de autores de la librería, quiero ver la imagen de cada autor en su tarjeta, para elegir qué autor explorar de forma visual.

**Why this priority**: Mejora la experiencia de descubrimiento pero depende de que P1 y P2 estén resueltos.

**Independent Test**: Acceder a la sección de autores del storefront y verificar que las tarjetas de autores con imagen muestran la imagen.

**Acceptance Scenarios**:

1. **Given** varios autores, algunos con imagen y otros sin ella, **When** el visitante accede al listado de autores, **Then** los que tienen imagen la muestran y los que no tienen imagen muestran el marcador de posición o una ausencia elegante.

---

### Edge Cases

- ¿Qué ocurre si se intenta migrar un autor cuyo slug ya existe como categoría? → El script detecta el conflicto y lo reporta sin interrumpir la migración de los demás autores.
- ¿Qué pasa si la migración falla a mitad? → Debe ser idempotente: puede ejecutarse varias veces sin duplicar datos.
- ¿Qué ocurre con autores creados después de iniciar la migración pero antes de completarla? → El proceso de migración se ejecuta en un único paso atómico; nuevos autores se crean directamente como categorías.
- ¿Qué tamaño máximo tiene la imagen del autor? → Se asumen los límites estándar del panel de administración de Medusa.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema DEBE permitir asociar una imagen a cada autor desde el panel de administración.
- **FR-002**: La imagen del autor DEBE ser opcional; un autor sin imagen es válido.
- **FR-003**: El storefront DEBE mostrar la imagen del autor en la página de detalle del autor cuando esté disponible.
- **FR-004**: El storefront DEBE mostrar un estado de ausencia elegante (placeholder o sección oculta) cuando un autor no tiene imagen.
- **FR-005**: Los slugs de autor existentes NO DEBEN cambiar; las URLs `/autor/[slug]` deben seguir funcionando.
- **FR-006**: Todos los libros actualmente asignados a un autor DEBEN mantener su asociación tras la migración.
- **FR-007**: La migración DEBE ser idempotente: ejecutarla múltiples veces no debe crear autores duplicados ni romper asociaciones existentes.
- **FR-008**: El script de migración DEBE reportar el resultado de cada autor procesado (éxito, omitido por ya existente, o error).
- **FR-009**: El sistema DEBE permitir crear nuevos autores directamente como categorías (no como colecciones) tras la migración.
- **FR-010**: La imagen del autor DEBE ser accesible en el storefront con tiempo de carga equivalente al resto de imágenes del catálogo.

### Key Entities

- **Autor**: Representa a un escritor o creador de contenido del catálogo. Tiene nombre, slug (identificador único en URL), biografía, país, fechas de nacimiento/fallecimiento, e imagen representativa (opcional). Se relaciona con múltiples libros.
- **Libro (Producto)**: Tiene una o más categorías de autor asignadas. La asociación libro↔autor se preserva en la migración.
- **Imagen de autor**: Recurso visual opcional asociado al autor. Se gestiona desde el panel de administración y se sirve a través del CDN del sistema.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un administrador puede subir una imagen para un autor en menos de 60 segundos desde el panel.
- **SC-002**: El 100% de los libros existentes mantienen su autor correcto tras la migración (cero pérdida de datos).
- **SC-003**: El 100% de los slugs de autor existentes siguen funcionando como URLs válidas tras la migración.
- **SC-004**: Las páginas de autor con imagen cargan sin errores visuales en todos los autores migrados.
- **SC-005**: El script de migración completa sin errores en un entorno limpio con los datos de producción actuales.

## Assumptions

- La migración de colecciones a categorías se ejecuta mediante un script en `apps/backend/src/migration-scripts/` siguiendo el patrón establecido en features anteriores.
- Los metadatos del autor (bio, país, años de vida) que actualmente están en los metadatos de la colección se trasladarán a los metadatos de la categoría con los mismos nombres de campo.
- El storefront ya tiene páginas de autor implementadas; solo se actualiza la fuente de datos (de colección a categoría) y se añade el campo de imagen.
- El panel de administración de Medusa soporta nativamente la subida de imágenes para categorías de producto; no se requiere desarrollo de interfaz de administración personalizada.
- Las colecciones de autor existentes pueden mantenerse temporalmente tras la migración para garantizar compatibilidad, pero los flujos activos usarán las nuevas categorías.
- El diseño visual de cómo se muestra la imagen del autor en el storefront seguirá las especificaciones del sistema de diseño Literaria existente (handoff de Claude Design).

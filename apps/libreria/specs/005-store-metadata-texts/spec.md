# Feature Specification: Store Metadata Texts

**Feature Branch**: `005-store-metadata-texts`

**Created**: 2026-06-19

**Status**: Draft

**Input**: User description: "quiero manejar los textos del aplicativo desde la metadata de la tienda de forma que los pueda cambiar desde backend, sin embargo la idea no es que se puedan cambiar en línea, sino que el cambio se refleje en un redeploy de frontend para que sea mucho más eficiente la carga"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Editar textos desde el admin y verlos en producción tras redeploy (Priority: P1)

El administrador de la tienda quiere actualizar el texto del hero, etiquetas de sección o mensajes de la interfaz sin tocar el código fuente. Abre el panel de administración de Medusa, modifica los valores de texto en la metadata de la tienda y, tras un redeploy del frontend, los nuevos textos aparecen en el sitio público.

**Why this priority**: Es el núcleo del feature: desacoplar los textos del código sin sacrificar rendimiento de carga.

**Independent Test**: Se puede probar completamente cambiando un valor de texto en la metadata de la tienda desde el admin, haciendo un redeploy del storefront y verificando que el nuevo texto aparece en la página correspondiente.

**Acceptance Scenarios**:

1. **Given** el administrador está en el panel de Medusa, **When** edita un campo de texto en la metadata de la tienda (ej. `ui_texts.hero_title`), **Then** el valor se guarda correctamente en la metadata de la tienda.
2. **Given** el valor de texto fue actualizado en la metadata, **When** se hace un redeploy del storefront, **Then** el nuevo texto aparece en el sitio público en el lugar correspondiente.
3. **Given** el storefront acaba de desplegarse, **When** un visitante carga cualquier página que use textos de metadata, **Then** la página carga con el texto correcto sin peticiones adicionales al backend en tiempo de ejecución.

---

### User Story 2 - Fallback a textos por defecto si la metadata no está disponible (Priority: P2)

Si la metadata de la tienda no está disponible durante el build del storefront (backend inaccesible o campo ausente), el sitio debe seguir construyéndose con textos predeterminados en el código, sin fallar el build.

**Why this priority**: Garantiza resiliencia en el proceso de build, alineado con el Principio VII de la constitución del proyecto.

**Independent Test**: Se puede probar desconectando el backend durante un build y verificando que el storefront compila exitosamente usando los textos de fallback.

**Acceptance Scenarios**:

1. **Given** el backend no está disponible en el momento del build, **When** el storefront se compila, **Then** el build completa exitosamente usando los textos predeterminados definidos en el código.
2. **Given** un campo de texto existe en la metadata pero su valor está vacío o es nulo, **When** el storefront renderiza ese texto, **Then** muestra el valor de fallback definido en el código para ese campo.

---

### User Story 3 - Organización de textos por secciones en la metadata (Priority: P3)

Los textos están organizados jerárquicamente en la metadata de la tienda para que el administrador pueda identificar fácilmente qué texto corresponde a qué parte del sitio (ej. `ui_texts.hero_title`, `ui_texts.footer_tagline`).

**Why this priority**: Mejora la mantenibilidad a largo plazo; sin esto el administrador no sabría qué campo editar.

**Independent Test**: Se puede probar creando múltiples campos de texto en la metadata y verificando que cada uno aparece en la sección del sitio que le corresponde.

**Acceptance Scenarios**:

1. **Given** la metadata de la tienda contiene múltiples campos de texto para distintas secciones, **When** el storefront se construye, **Then** cada campo se inyecta en la sección correcta del sitio.
2. **Given** el administrador abre la metadata de la tienda en el admin, **When** inspecciona los campos de texto, **Then** los campos siguen una convención de nombres clara que indica su ubicación en el sitio.

---

### Edge Cases

- ¿Qué sucede si el campo de metadata existe pero contiene HTML malicioso? → El storefront debe escapar el contenido al renderizarlo.
- ¿Qué sucede si se añaden nuevos campos de texto en la metadata pero el storefront no los conoce todavía? → Se ignoran silenciosamente hasta que el código del storefront los incorpore.
- ¿Qué sucede si la metadata de la tienda supera un tamaño inusualmente grande? → El build no debe fallar; se usa solo lo que corresponde a `ui_texts.*`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema DEBE leer la metadata de la tienda de Medusa una sola vez durante el proceso de build del storefront, no en tiempo de ejecución para cada visitante.
- **FR-002**: El sistema DEBE exponer un conjunto definido de campos de texto configurables (ej. título del hero, tagline del footer, etiquetas de navegación) que el administrador puede modificar desde el panel de Medusa.
- **FR-003**: El sistema DEBE proporcionar valores de fallback en el código del storefront para cada campo de texto configurable, de modo que el build nunca falle por ausencia de un valor en la metadata.
- **FR-004**: El sistema DEBE escapar cualquier contenido de texto proveniente de la metadata antes de renderizarlo en el HTML para prevenir inyección de contenido.
- **FR-005**: Los campos de texto en la metadata de la tienda DEBEN seguir una convención de nombres con prefijo `ui_texts` para distinguirlos de otros datos de metadata de la tienda.
- **FR-006**: El storefront DEBE obtener los textos de metadata durante la fase de generación estática (build time) para que las páginas se sirvan sin latencia adicional por consultas al backend.
- **FR-007**: El sistema DEBE registrar en los logs del build si no puede obtener la metadata de la tienda, para facilitar el diagnóstico de problemas en el proceso de deploy.

### Key Entities

- **Store Metadata Texts** (`ui_texts`): Objeto anidado dentro de la metadata de la tienda de Medusa. Contiene pares clave-valor donde cada clave identifica una ubicación de texto en el sitio y el valor es el texto a mostrar. Ejemplo: `{ "hero_title": "Bienvenidos a Librería", "hero_subtitle": "..." }`.
- **Text Field**: Un campo individual dentro de `ui_texts`. Tiene un nombre canónico (usado como clave en la metadata), un valor configurable (editado desde el admin) y un valor de fallback (hardcodeado en el storefront como respaldo).
- **Static Text Layer**: La capa del storefront que importa y expone los textos como constantes en tiempo de build. No realiza peticiones en tiempo de ejecución.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un administrador puede modificar un texto del sitio y verlo publicado en producción en el tiempo que toma un redeploy del storefront (sin necesidad de tocar el código fuente).
- **SC-002**: Las páginas que usan textos de metadata no tienen ninguna petición al backend en tiempo de ejecución para obtener esos textos — se sirven 100% desde el HTML estático generado en el build.
- **SC-003**: El build del storefront completa exitosamente incluso cuando el backend de Medusa no está disponible, usando los textos de fallback, sin intervención manual.
- **SC-004**: Todos los campos de texto configurables tienen cobertura de fallback: ningún campo puede quedar en blanco si la metadata no está disponible.
- **SC-005**: Los textos configurables están documentados en un lugar que el administrador puede consultar para saber qué campo editar en el admin.

## Assumptions

- Los textos gestionados desde la metadata son textos cortos o medianos (títulos, subtítulos, taglines, etiquetas). El contenido editorial largo (ej. descripciones de libros) se sigue gestionando como atributos de productos en Medusa.
- El administrador tiene acceso al panel de administración de Medusa para editar la metadata de la tienda directamente.
- El mecanismo de redeploy del storefront (Vercel u otro) ya está configurado y funciona independientemente de este feature; este feature no implementa webhooks de auto-deploy.
- El conjunto inicial de campos de texto configurables se define en esta iteración; nuevos campos requerirán cambios en el código del storefront en iteraciones futuras.
- El storefront usa Next.js con generación estática (SSG/ISR) alineado con la constitución del proyecto (Principio VII — Resiliencia), lo que hace posible este patrón.

# Phase 0 — Research: Imágenes de marca

No quedaron `NEEDS CLARIFICATION` tras leer el spec y el código. Las decisiones de diseño se
documentan aquí.

## Decisión 1 — Modelar editoriales como Product Categories (no Collections ni módulo custom)

- **Decisión**: Una categoría padre `Editoriales` con una categoría hija por editorial
  (`handle = slug`, `name = nombre`, `metadata = { logo, city, since, type, blurb }`).
- **Rationale**:
  - Las **colecciones ya están ocupadas por autores** (principio IV: Autor → Collection). Usar
    colecciones para editoriales chocaría con `getAuthors()` que lista *todas* las colecciones.
  - Las **categorías de producto** soportan jerarquía padre/hijo nativa, gestión en el admin sin
    UI custom, y `metadata` libre — exactamente lo que pide el spec ("gestionadas nativamente").
  - El **género** vive en `metadata.genre` (no en categorías), así que clasificar por editorial
    como categoría es **aditivo** y no toca el filtrado por género (FR-004, SC-004).
- **Alternativas consideradas**:
  - *Módulo Medusa custom de Publisher*: violaría YAGNI (V) y Commerce-First (IV); innecesario.
  - *Editorial como Collection*: colisión con el listado de autores; descartado.
  - *Solo metadata.publisher en el producto (sin entidad)*: no da ficha/logo gestionable por
    editorial ni gestión admin de la marca; es justamente lo que falta hoy.

## Decisión 2 — Listado libro→editorial sigue por `metadata.publisher`; la categoría es para gestión/vínculo

- **Decisión**: `listBooksByPublisher()` mantiene el filtro por `slugify(b.publisher)` (ya
  funciona). Adicionalmente, el seed asocia cada libro a su categoría de editorial para
  satisfacer FR-004 (clasificación coexistente, gestionable en admin).
- **Rationale**: Evita un segundo camino de render redundante (YAGNI, V). El vínculo de categoría
  habilita la gestión nativa y futura navegación por categoría sin reescribir el render actual.
- **Alternativas**: Reescribir el listado para filtrar por `category_id` — más cambio, mismo
  resultado visible hoy; descartado por YAGNI.

## Decisión 3 — Camino de datos de editoriales con fallback resiliente (espejo del de autores)

- **Decisión**: `getPublishers()/getPublisherBySlug()` en `medusa-client.ts` (fetch al Store API
  de `product-categories`) + `getAllPublishers()/getPublisher()` en `lib/data.ts` con fallback al
  array estático `PUBLISHERS`. Mismo patrón try→fallback que `getAllAuthors()/getAuthor()`.
- **Rationale**: Principio VII (resiliencia) y SC-005. Reutiliza un patrón ya probado en el repo.
- **Mapeo de datos**: cuando una editorial existe como categoría, su metadata sobreescribe los
  campos del fallback estático del mismo slug; las editoriales que aún no se modelaron caen al
  registro estático (Edge Case del spec).

## Decisión 4 — Imágenes como URLs en metadata; sin subida de archivos

- **Decisión**: `logo` (editorial) e `image` (autor) son URLs en `metadata`. El admin las edita
  como texto. Se siembran URLs **provisionales** para ejemplos (Assumptions del spec).
- **Rationale**: FR-008 deja la subida fuera de alcance. `ImageSlot` ya cae al placeholder si la
  URL falta o falla (`onError`), cubriendo SC-002 y los Edge Cases de URL rota.
- **Fuente de URLs provisionales**: imágenes públicas estables (p. ej. Wikimedia Commons /
  logos oficiales por URL). La ausencia de imagen es un estado válido en producción.

## Decisión 5 — Fotos de autor: habilitar poblando, el render ya existe

- **Decisión**: Añadir `metadata.image` al seed `authors-collections-seed.ts` para un subconjunto
  de autores con foto disponible; el resto queda sin foto (placeholder) intencionalmente.
- **Rationale**: P2; la mecánica de render (`getAuthor().image` → `ImageSlot`) ya está cableada
  en `Featured`, `autor/page.tsx` y `autor/[slug]/page.tsx`. Solo falta el dato.

## Decisión 6 — Despliegue y ejecución del seed en Medusa Cloud

- **Decisión**: `mcloud deploy --app backend`; tras el deploy, ejecutar los seeds contra la base
  de datos de producción y verificar con `mcloud logs`/`mcloud status`. Confirmar que
  `NEXT_PUBLIC_MEDUSA_BACKEND_URL` del storefront apunta al backend cloud antes de validar en
  navegador.
- **Rationale**: Principio VI y FR-010. Los seeds (`medusa db:seed -f <script>`) crean los datos
  que alimentan los slots; sin ejecutarlos en producción, los logos no aparecerían.
- **Riesgo/Nota**: la ejecución del seed contra la BD cloud se hace con la variable
  `DATABASE_URL` de producción (vía conexión administrada). Los seeds deben ser **idempotentes o
  ejecutarse una sola vez** para no duplicar categorías; el script debe comprobar existencia del
  padre "Editoriales" antes de crear.

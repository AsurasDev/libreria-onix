---
description: "Task list for feature 004 — Imágenes de marca"
---

# Tasks: Imágenes de marca — logos de editorial gestionables + fotos de autor

**Input**: Design documents from `/specs/004-brand-images-publisher-logos/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/store-api.md, quickstart.md

**Tests**: No se solicitó suite de tests automatizados. Validación = `tsc --noEmit` + verificación
visual en navegador (constitución §II y §Workflow.5). No se generan tareas de test.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: puede ejecutarse en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: US1 (logos de editorial, P1) / US2 (fotos de autor, P2)
- Rutas relativas a la raíz del repo.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: confirmar el punto de partida del ciclo.

- [X] T001 Verificar build verde base ejecutando `npm run build` desde la raíz del repo y anotar cualquier error preexistente antes de tocar código.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: prerequisitos que habilitan ambas historias. El camino de datos del storefront y el modelo de editorial deben existir antes de cablear las vistas.

- [X] T002 [P] Añadir el tipo/forma de retorno común de editorial (slug, name, city, since, type, blurb, logo?) reutilizando `type Publisher` existente en `frontends/literaria/src/modules/literaria/data/books.ts` (verificar que cubre todos los campos del contrato; ajustar `logo?` opcional si falta).
- [X] T003 Implementar `getPublishers()` y `getPublisherBySlug(slug)` en `frontends/literaria/src/modules/literaria/data/medusa-client.ts` que consultan `/store/product-categories` y filtran por padre con `handle = "editoriales"`, mapeando `metadata` → `{ slug, name, city, since, type, blurb, logo }` según `contracts/store-api.md`. Devuelven `[]`/`null` ante error (sin lanzar).

**Checkpoint**: existe el camino de lectura de editoriales; aún sin fallback ni cableado.

---

## Phase 3: User Story 1 — Logos de editorial gestionables desde el admin (Priority: P1) 🎯 MVP

**Goal**: que cada editorial tenga logo + ficha gestionables en el admin (modeladas como categorías de producto) y que el logo aparezca en las 4 vistas de editoriales, con placeholder donde no haya logo.

**Independent Test**: asignar un logo a una editorial en el admin → aparece en home destacada, índice, perfil y grilla "otras"; quitarlo de otra → cae al placeholder. Sin tocar autores.

### Backend (modelo + datos)

- [X] T004 [US1] Crear `backend/src/migration-scripts/publishers-categories-seed.ts` que: (1) cree la categoría padre `Editoriales` (`handle = editoriales`) si no existe (idempotente), (2) cree una categoría hija por editorial de `PUBLISHERS` con `handle = slug`, `name`, y `metadata = { logo, city, since, type, blurb }` usando `createProductCategoriesWorkflow` (patrón de `initial-data-seed.ts`).
- [X] T005 [US1] En el mismo seed, asociar cada libro a la categoría de su editorial (`category_ids` aditivo) resolviendo la editorial por `slugify(book.publisher)`, sin alterar género ni colección de autor (FR-004). Incluir 2-3 `logo` URL provisionales (Assumptions) y dejar el resto sin logo para probar el placeholder.

### Storefront (datos + cableado)

- [X] T006 [US1] Añadir `getAllPublishers()` y `getPublisher(slug)` en `frontends/literaria/src/modules/literaria/lib/data.ts` con patrón resiliente: intentar `getPublishers()/getPublisherBySlug()` de Medusa y, ante error o vacío, fusionar/caer al array estático `PUBLISHERS` (principio VII, SC-005). Marcar `"use server"` coherente con el resto del archivo.
- [X] T007 [US1] Cablear el índice `frontends/literaria/src/app/[countryCode]/(main)/editorial/page.tsx` para obtener editoriales vía `getAllPublishers()` en vez de importar `PUBLISHERS` estático; mantener orden alfabético y el `ImageSlot shape="rounded"`.
- [X] T008 [US1] Cablear el perfil `frontends/literaria/src/app/[countryCode]/(main)/editorial/[slug]/page.tsx`: resolver la editorial con `getPublisher(slug)` (404 si no existe), y la grilla "otras editoriales" con `getAllPublishers()` excluyendo la actual. Conservar ficha (ciudad/año/tipo/blurb) y stats.
- [X] T009 [US1] Cablear `frontends/literaria/src/modules/literaria/templates/home/Featured.tsx` para obtener el logo/ficha de la editorial del libro destacado con `getPublisher(pubSlug)` en vez de `PUBLISHERS.find(...)`, manteniendo el `ImageSlot` y el enlace `featured__pub`.

**Checkpoint**: con datos sembrados, los logos aparecen en las 4 vistas; sin logo → placeholder. US1 entregable de forma independiente.

---

## Phase 4: User Story 2 — Fotos de autor visibles cuando hay datos (Priority: P2)

**Goal**: poblar fotos de autor (URL en metadata de la colección) y verificar que aparecen en home destacada, índice de autores y grilla "otros autores"; placeholder donde no haya foto.

**Independent Test**: asignar una foto a un autor en el admin → aparece en las 3 vistas; autor sin foto → placeholder círculo. El render ya existe; esta historia solo provee datos.

- [X] T010 [US2] Modificar `backend/src/migration-scripts/authors-collections-seed.ts` para añadir `image` (URL provisional) a `metadata` de un subconjunto de autores (p. ej. Mónica Ojeda, Roberto Bolaño, Fernanda Melchor); dejar el resto sin `image` para validar el placeholder.
- [X] T011 [P] [US2] Verificar (sin cambiar diseño, FR-009) que `getAllAuthors()/getAuthor()` en `lib/data.ts` ya propagan `metadata.image` a las vistas `autor/page.tsx`, `autor/[slug]/page.tsx` y `Featured.tsx`; corregir solo si algún `ImageSlot` de autor no recibe `src={...image}`.

**Checkpoint**: US1 + US2 entregan paridad completa de imágenes de marca.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T012 Ejecutar `tsc --noEmit` en `backend` y `frontends/literaria` y resolver cualquier error de tipos (constitución §II). Justificar con comentario cualquier `as`/`!` introducido.
- [X] T013 Ejecutar `npm run build` desde la raíz (Turborepo) y confirmar build verde de ambos apps antes de desplegar (§Workflow.7).
- [ ] T014 **(diferido por decisión del usuario)** Desplegar el backend a Medusa Cloud y poblar prod.
  - Nota CLI: `mcloud` 0.1.1 **no** tiene `deploy`/`status`/`env`/exec de seeds. La Production
    despliega por **push a `main`** (`AsurasDev/libreria-medusa`, root `/backend`); backend
    live `https://literaria.medusajs.app`, storefront `https://literaria.medusajs.site`.
  - El usuario eligió **no desplegar aún** y **cargar los datos de prod desde el admin**. Pasos
    pendientes cuando se decida desplegar: mergear `004` → `main` (dispara build), verificar con
    `mcloud deployments list`/`mcloud logs`, y crear las editoriales/fotos en el admin (o correr
    los seeds contra la BD de prod). Confirmar `NEXT_PUBLIC_MEDUSA_BACKEND_URL` del storefront.
- [X] T015 Validación visual en navegador (local) — `quickstart.md` Paso 3: índice y perfil de
  editoriales (logos en Anagrama/Páginas de Espuma/Sexto Piso; placeholder en el resto), índice
  de autores (fotos en Mónica Ojeda/Fernanda Melchor/Roberto Bolaño; placeholder en el resto),
  home destacada (slots cableados). 0 imágenes rotas (SC-002/SC-003). Resiliencia con backend
  caído verificada: editoriales siguen navegables con fallback estático (SC-005).
  - **Hallazgos corregidos durante la validación** (commit `4edb7fb`): faltaba la
    `x-publishable-api-key` en `medusaFetch` (todos los `/store` daban 400 → fallback estático
    siempre) y `/store/collections` no devolvía `metadata` sin `fields` (fotos/país de autor
    nunca llegaban).

---

## Dependencies & Execution Order

- **Setup (T001)** → primero.
- **Foundational (T002–T003)** → bloquea US1 (el cableado depende del camino de datos).
- **US1 (T004–T009)**: T004→T005 (mismo script, secuencial); T006 depende de T003; T007/T008/T009 dependen de T006 (pueden ir en paralelo entre sí — archivos distintos).
- **US2 (T010–T011)**: independiente de US1; puede hacerse en paralelo con US1 (toca el seed de autores y vistas de autor, archivos distintos).
- **Polish (T012–T015)**: tras completar las historias. T014 depende de T013; T015 depende de T014.

### Parallel opportunities

- US1 vistas: `T007`, `T008`, `T009` en paralelo (archivos distintos) una vez hecho T006.
- US2 (`T010`/`T011`) en paralelo con toda US1.
- `T002` en paralelo con la lectura inicial; `T011` marcado [P].

## Implementation Strategy

- **MVP = User Story 1** (P1): logos de editorial gestionables visibles en las 4 vistas. Es el
  valor central (hoy los logos nunca se muestran) y es entregable y testeable por sí solo.
- **Incremento 2 = User Story 2** (P2): poblar y verificar fotos de autor.
- **Cierre**: tipos + build verdes, despliegue `mcloud` y validación en navegador.

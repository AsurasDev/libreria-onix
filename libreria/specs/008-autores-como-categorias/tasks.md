# Tasks: Autores como Categorías con Imágenes

**Input**: Design documents from `specs/008-autores-como-categorias/`

**Prerequisites**: [plan.md](plan.md) · [spec.md](spec.md) · [research.md](research.md) · [data-model.md](data-model.md) · [contracts/store-api.md](contracts/store-api.md)

**Tests**: No solicitados explícitamente — validación manual según [quickstart.md](quickstart.md).

**Organization**: Tareas agrupadas por User Story para entrega incremental e independiente.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Puede ejecutarse en paralelo (archivos distintos, sin dependencias sobre tareas incompletas)
- **[Story]**: User Story a la que pertenece la tarea (US1–US4)

---

## Phase 1: Setup

**Purpose**: Actualizar la constitución del proyecto (enmienda MINOR a Principio IV) antes de escribir código.

- [x] T001 Actualizar `constitution.md` — enmienda MINOR Principio IV: Author cambia de Collection a Product Category; actualizar tabla Data Domain Model y bumpar versión a 1.2.0 en `.specify/memory/constitution.md`

---

## Phase 2: Foundational — Script de Migración (Backend)

**Purpose**: Crear las categorías de autor y reasignar los productos. Bloquea US1, US2, US3 y US4.

**⚠️ CRÍTICO**: No iniciar las fases de User Story hasta que este script esté completo y validado localmente.

- [x] T002 Crear archivo `backend/src/migration-scripts/authors-categories-migration.ts` con el export `default` y el skeleton de función (imports: `MedusaContainer`, `ContainerRegistrationKeys`, `createProductCategoriesWorkflow`, `updateProductsWorkflow`)
- [x] T003 Implementar la consulta de categorías existentes y la creación idempotente de la categoría padre `autores` (handle: `autores`) en `backend/src/migration-scripts/authors-categories-migration.ts`
- [x] T004 Implementar la lista `AUTHORS` hardcoded con los 19 autores (slug, nombre, país, born, died, bio) — misma lista que en `authors-collections-seed.ts` — en `backend/src/migration-scripts/authors-categories-migration.ts`
- [x] T005 Implementar el loop idempotente de creación de categorías de autor bajo el padre `autores`: verificar por handle antes de crear, usar `createProductCategoriesWorkflow`, loguear resultado por autor en `backend/src/migration-scripts/authors-categories-migration.ts`
- [x] T006 Implementar la consulta de colecciones existentes y sus productos via `query.graph` y el loop de reasignación de productos a las nuevas categorías con `updateProductsWorkflow` (preservar categorías existentes del producto, skip si ya tiene la categoría), en `backend/src/migration-scripts/authors-categories-migration.ts`
- [x] T007 Validar localmente: `pnpm medusa db:seed -f src/migration-scripts/authors-categories-migration.ts` — verificar con `curl` que `GET /store/product-categories?parent_category_handle=autores` retorna ≥19 categorías y que los libros de un autor aparecen al filtrar por `category_id`

**Checkpoint**: Script corriendo localmente sin errores. Categorías de autor creadas. Libros asociados a categorías de autor.

---

## Phase 3: User Story 1 + 3 — Categorías y Libros Migrados (P1) 🎯 MVP

**Goal**: Un administrador puede ver y editar los autores como categorías en el panel de Medusa (con campo de imagen nativo), y todos los libros siguen correctamente asociados a sus autores.

**Independent Test**: Abrir el panel admin de Medusa → Product Categories → Autores → verificar que cada autor aparece con sus datos. Verificar que los libros de cada autor siguen apareciendo en su ficha.

**Covered by Phase 2**: El script de migración cubre completamente US1 y US3. No hay código adicional del storefront en esta fase.

- [x] T008 [US1] [US3] Ejecutar migración en entorno de staging/producción: `mcloud deploy --app backend` + `pnpm medusa db:seed -f src/migration-scripts/authors-categories-migration.ts` en Medusa Cloud
- [x] T009 [US1] [US3] Verificar post-migración en producción: `GET /store/product-categories?parent_category_handle=autores` retorna todos los autores; spot-check 3 autores con sus libros via `category_id` filter

**Checkpoint**: US1 y US3 verificados en producción. Admin puede ver autores como categorías con campo de imagen disponible.

---

## Phase 4: User Story 2 — Imagen del Autor en el Storefront (P2)

**Goal**: La página de detalle de autor `/autor/[slug]` muestra la imagen del autor cuando está disponible, con fallback elegante cuando no lo está.

**Independent Test**: Acceder a `/autor/roberto-bolano` — si tiene `image_url`, aparece imagen. Si no, el `ImageSlot` muestra placeholder sin errores.

### Implementación US2

- [x] T010 [US2] Añadir interfaz `AuthorCategory` y constante `AUTHOR_PARENT_HANDLE = "autores"` en `frontends/literaria/src/modules/literaria/data/medusa-client.ts`
- [x] T011 [US2] Implementar función `categoryToAuthor(c: any): AuthorCategory` helper privado en `frontends/literaria/src/modules/literaria/data/medusa-client.ts`
- [x] T012 [P] [US2] Implementar `getAuthorCategories(): Promise<AuthorCategory[]>` — `GET /store/product-categories?parent_category_handle=autores&fields=id,name,handle,image_url,metadata&limit=100` — en `frontends/literaria/src/modules/literaria/data/medusa-client.ts`
- [x] T013 [P] [US2] Implementar `getAuthorCategoryBySlug(slug: string): Promise<AuthorCategory | null>` — `GET /store/product-categories?handle={slug}&fields=id,name,handle,image_url,metadata` — en `frontends/literaria/src/modules/literaria/data/medusa-client.ts`
- [x] T014 [US2] Actualizar `getAllAuthors()` en `frontends/literaria/src/modules/literaria/lib/data.ts`: intentar `getAuthorCategories()` primero → fallback a `getAuthors()` (legacy colecciones) → fallback a `AUTHORS` local; mapear `image_url ?? metadata?.image` al campo `image`
- [x] T015 [US2] Actualizar `getAuthor(slug)` en `frontends/literaria/src/modules/literaria/lib/data.ts`: intentar `getAuthorCategoryBySlug(slug)` primero → fallback a `getAuthorBySlug(slug)` (legacy colecciones) → fallback a `findAuthor(slug)` local; mapear `image_url ?? metadata?.image`
- [x] T016 [US2] Actualizar `listBooksByAuthor(authorSlug, countryCode)` en `frontends/literaria/src/modules/literaria/lib/data.ts`: intentar `getAuthorCategoryBySlug(authorSlug)` → `listProducts({ category_id: [category.id] })` → fallback `collection_handle` (legacy) → fallback filtro por nombre
- [x] T017 [US2] Verificar TypeScript: `tsc --noEmit` en `frontends/literaria` sin errores
- [x] T018 [US2] Verificar en browser: iniciar dev server (`npm run dev` en `frontends/literaria`), acceder a `/co/autor/roberto-bolano` y `/co/autor` — confirmar que la página carga, los libros aparecen y la imagen se muestra (o placeholder si no hay imagen)

**Checkpoint**: US2 completo. Storefront lee autores e imágenes desde categorías de Medusa.

---

## Phase 5: User Story 4 — Imagen en Listado de Autores (P3)

**Goal**: El listado `/autor` muestra imágenes de autores en las tarjetas.

**Independent Test**: Acceder a `/autor` — los autores con `image_url` muestran imagen en `ImageSlot`; los sin imagen muestran placeholder o ausencia elegante.

**Note**: US4 está cubierta por las mismas funciones `getAllAuthors()` y el componente `ImageSlot` actualizados en Phase 4. Esta fase es de verificación.

- [x] T019 [US4] Verificar en browser: acceder a `/co/autor` — confirmar que la grilla de autores carga con las imágenes disponibles y sin elementos rotos para autores sin imagen
- [x] T020 [US4] Verificar fallback: detener backend y recargar `/co/autor` — confirmar que la página carga con datos locales de `AUTHORS` (sin imágenes, sin errores)

**Checkpoint**: US4 verificado. Todas las User Stories implementadas y funcionales.

---

## Phase 6: Polish

**Purpose**: Validación final, limpieza y preparación para merge.

- [x] T021 [P] Ejecutar quickstart.md completo: todos los escenarios de validación pasando (migración, storefront, idempotencia, fallback)
- [x] T022 [P] Verificar build completo: `npm run build` desde raíz (Turborepo) sin errores TypeScript ni de compilación
- [x] T023 Eliminar import de `getAuthors`/`getAuthorBySlug` de `data.ts` si ya no es necesario para fallback legacy, o dejar comentado con `// legacy fallback — remover tras verificar migración completa en prod`
- [x] T024 [P] Actualizar `CLAUDE.md` si `plan.md` necesita nuevas referencias post-implementación

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: Sin dependencias — iniciar inmediatamente
- **Phase 2 (Foundational)**: Depende de Phase 1 — BLOQUEA Phases 3, 4 y 5
- **Phase 3 (US1+US3)**: Depende de Phase 2 (script de migración completo)
- **Phase 4 (US2)**: Depende de Phase 2 (categorías creadas en backend) + puede iniciar en paralelo con Phase 3 para el código del storefront, pero la verificación en browser requiere Phase 3 completa
- **Phase 5 (US4)**: Depende de Phase 4 completa
- **Phase 6 (Polish)**: Depende de Phases 3, 4 y 5

### User Story Dependencies

- **US1 + US3 (P1)**: Script de migración = Phase 2. Verificación en prod = Phase 3.
- **US2 (P2)**: Código storefront independiente de Phase 3 (puede escribirse antes), pero verificación end-to-end requiere categorías en backend.
- **US4 (P3)**: 100% dependiente de US2 completado.

### Parallel Opportunities

- T012 y T013 son paralelas (funciones distintas, mismo archivo pero sin dependencia entre ellas)
- T003, T004 pueden desarrollarse en paralelo antes de T005
- T021 y T022 son paralelas en Phase 6
- El código del storefront (T010–T017) puede escribirse en paralelo al despliegue de migración (T008–T009)

---

## Parallel Example: Phase 4 (US2 — Storefront)

```bash
# Implementar en paralelo las dos funciones del cliente:
Task T012: "Implementar getAuthorCategories() en medusa-client.ts"
Task T013: "Implementar getAuthorCategoryBySlug() en medusa-client.ts"

# Luego, actualizar data.ts de forma secuencial (un archivo compartido):
Task T014 → T015 → T016
```

---

## Implementation Strategy

### MVP (US1 + US3 solamente)

1. Phase 1: Actualizar constitución (T001)
2. Phase 2: Escribir y validar migration script (T002–T007)
3. Phase 3: Desplegar en producción (T008–T009)
4. **STOP y VALIDAR**: Admin puede ver autores como categorías con imagen nativa ✅

### Entrega Completa

1. MVP (arriba)
2. Phase 4: Actualizar storefront (T010–T018) → US2 completa
3. Phase 5: Verificar listado (T019–T020) → US4 completa
4. Phase 6: Polish (T021–T024) → Listo para merge

---

## Notes

- [P] = archivos distintos o sin dependencia con tareas incompletas del mismo bloque
- Cada checkpoint es un momento válido para hacer commit y hacer PR parcial
- El fallback legacy (colecciones) en `data.ts` debe mantenerse hasta confirmar migración completa en prod
- `ImageSlot` ya maneja `src` opcional — no requiere cambios para el caso sin imagen
- El admin panel de Medusa v2 permite subir imagen a categorías via el campo `image_url` nativo sin configuración adicional

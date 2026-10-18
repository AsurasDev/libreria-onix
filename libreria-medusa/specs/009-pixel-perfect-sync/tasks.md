# Tasks: Makefile — Lanzar backend y storefront (local completo)

**Input**: Constitución v2.1.0 (§VIII Docker) + user request

**Branch**: `009-pixel-perfect-sync` | **Plan**: [plan.md](plan.md)

**Context**: "ajusta conforme a los cambios en la constitución y que se pueda lanzar en local usando el makefile"

**Constitution gates (v2.1.0)**:
- §III Monorepo: Turborepo + npm workspaces — ✅ sin cambio
- §VI Medusa Cloud: deployment target — ✅ Makefile es solo local
- §VIII Docker: `docker run` permitido, `docker-compose` PROHIBIDO — ✅ aplica aquí

**Organization**: US1 = Makefile base (completado); US2 = Postgres via Docker §VIII + README local.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Puede ejecutarse en paralelo (archivos distintos, sin dependencias)
- **[Story]**: Historia de usuario a la que pertenece la tarea

---

## Phase 1: Setup (Revisión del estado actual)

**Purpose**: Confirmar scripts existentes y env vars del backend.

- [x] T001 Verificar scripts en `package.json` raíz y confirmar DATABASE_URL en `apps/backend/.env.template`

---

## Phase 2: Foundational (Sin prerequisitos adicionales)

**Purpose**: Turborepo y npm workspaces ya configurados. Docker CLI disponible (§VIII).

**⚠️ Todas las user stories pueden ejecutarse tras T001.**

---

## Phase 3: User Story 1 — Makefile base (completado) ✅

**Goal**: Makefile en raíz con targets ergonómicos para lanzar las apps del monorepo.

**Checkpoint**: Completado. `Makefile` existe con 7 targets; `make help` muestra todos.

- [x] T002 [US1] Crear `Makefile` en la raíz del repo con targets: `help`, `install`, `dev`, `backend`, `storefront`, `build`, `seed`
- [x] T003 [P] [US1] Verificar `make help` desde la raíz — lista todos los targets con descripción
- [x] T004 [P] [US1] Verificar `make install` — instala dependencias correctamente
- [x] T005 [P] [US1] Verificar `make dev` — lanza backend y storefront en paralelo
- [x] T006 [P] [US1] Verificar `make backend` — lanza solo Medusa en puerto 9000
- [x] T007 [P] [US1] Verificar `make storefront` — lanza solo Next.js en puerto 8000

---

## Phase 4: User Story 2 — PostgreSQL local vía Docker §VIII + README 🎯 MVP

**Goal**: El desarrollador puede iniciar PostgreSQL localmente con un solo comando de Makefile
(`make postgres`) sin usar docker-compose, en cumplimiento de la Constitución §VIII.
El README documenta el flujo completo de desarrollo local usando únicamente el Makefile.

**Independent Test**:
1. Desde la raíz del repo (sin postgres corriendo): `make postgres`
2. Verificar: `docker ps | grep libreria-postgres` → contenedor activo en puerto 5432
3. `make backend` → Medusa se conecta a la DB sin error
4. `make stop` → contenedor detenido y eliminado
5. `cat README.md | grep "make postgres"` → sección de desarrollo local presente

### Implementación

- [x] T008 [US2] Añadir targets `postgres` y `stop` al `Makefile` raíz:
  - `postgres`: `docker run --rm -d --name libreria-postgres -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=libreria-medusa -p 5432:5432 postgres:15`
  - `stop`: `docker stop libreria-postgres` (con fallback graceful si no hay contenedor)
  - Añadir ambos a la línea `.PHONY`
  - Descripción `## ...` para que aparezcan en `make help`

- [x] T009 [US2] Actualizar `apps/backend/.env.template` — añadir línea comentada con la DATABASE_URL para Docker local:
  `# Docker local (make postgres): DATABASE_URL=postgresql://postgres:postgres@localhost:5432/libreria-medusa`

- [x] T010 [US2] Añadir sección "## Desarrollo local" al `README.md` raíz, antes del apartado "Deploy with Medusa Cloud", con el flujo completo usando el Makefile:

  ```markdown
  ## Desarrollo local

  ### Pre-requisitos
  - Node.js ≥ 20 y npm ≥ 11
  - Docker CLI (para PostgreSQL)

  ### Setup inicial
  \`\`\`bash
  make install          # instala dependencias del workspace
  make postgres         # inicia PostgreSQL en Docker (puerto 5432)
  \`\`\`

  Copia el `.env.template` del backend y ajusta la DATABASE_URL:
  \`\`\`bash
  cp apps/backend/.env.template apps/backend/.env
  # Editar DATABASE_URL=postgresql://postgres:postgres@localhost:5432/libreria-medusa
  \`\`\`

  ### Lanzar los servicios
  \`\`\`bash
  make dev              # backend (9000) + storefront (8000) en paralelo
  # o por separado:
  make backend          # solo Medusa
  make storefront       # solo Next.js
  \`\`\`

  ### Detener PostgreSQL
  \`\`\`bash
  make stop
  \`\`\`

  > **Nota**: docker-compose no se usa en este proyecto (§VIII Constitución).
  > PostgreSQL corre como contenedor Docker independiente vía `make postgres`.
  ```

**Checkpoint**: `make postgres` inicia la DB, `make backend` conecta sin error, `make stop` limpia el contenedor.

---

## Phase 5: Polish & Verificación Final

**Purpose**: Validación del flujo local completo con el Makefile.

- [x] T011 [P] Verificar `make help` actualizado — lista `postgres` y `stop` con descripciones
- [x] T012 Verificar flujo completo: `make postgres` — imagen postgres:15 descargada y contenedor arranca (conflicto de puerto esperado si hay postgres local en 5432)
- [x] T013 [P] Verificar `make stop` — muestra "No hay contenedor libreria-postgres en ejecución" cuando no hay contenedor, sin error de Make

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)**: Completado
- **US1 (T002–T007)**: Completado
- **US2 (T008–T010)**: T008 primero (Makefile), luego T009 y T010 en paralelo
- **Polish (T011–T013)**: Tras completar US2; T011 y T013 en paralelo

### Parallel Opportunities

```
✅ T001–T007 completados

T008 — Añadir targets postgres/stop al Makefile (secuencial primero)
  ↓
T009 + T010 (en paralelo — archivos distintos: .env.template y README.md)
  ↓
T011 + T013 (verificación en paralelo)
  ↓
T012 (verificación de flujo completo — secuencial)
```

---

## Implementation Strategy

### MVP (3 tareas, ~20 min)

1. T008: Añadir `postgres` y `stop` al Makefile
2. T009: Actualizar `.env.template`
3. T010: Sección README
4. **VALIDAR**: `make postgres` → `docker ps` → `make stop`

### Constitution compliance

| Principio | Estado |
|-----------|--------|
| §VIII Docker CLI (`docker run`) | ✅ T008 usa `docker run --rm -d` — no compose |
| §VIII docker-compose PROHIBIDO | ✅ ningún `compose.yml` creado |
| §III Monorepo (Turborepo) | ✅ Makefile delega a `npm run *` |
| §VI Medusa Cloud | ✅ Makefile es solo local; deploy por `mcloud` |

---

## Notes

- `--rm -d` en `docker run`: `-d` corre detached, `--rm` elimina el contenedor al hacer `make stop`
- El nombre del contenedor `libreria-postgres` permite hacer `make stop` sin ambigüedad
- DATABASE_URL local: `postgresql://postgres:postgres@localhost:5432/libreria-medusa`
- `medusa develop` (`make backend`) ejecuta las migraciones automáticamente al iniciar
- No se necesitan cambios en `turbo.json`

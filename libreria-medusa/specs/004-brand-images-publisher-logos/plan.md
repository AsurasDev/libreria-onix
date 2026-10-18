# Implementation Plan: Imágenes de marca — logos de editorial gestionables + fotos de autor

**Branch**: `004-brand-images-publisher-logos` | **Date**: 2026-06-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-brand-images-publisher-logos/spec.md`

## Summary

Hoy los logos de editorial **nunca** se muestran (no existe fuente de datos gestionable: las
editoriales viven solo en el array estático `PUBLISHERS` de `data/books.ts`, sin campo `logo`
poblado) y las fotos de autor siempre caen al placeholder (el camino de datos existe vía
colecciones Medusa + `metadata.image`, pero ningún autor tiene imagen cargada).

Enfoque técnico:

1. **Editoriales como categorías de producto** (padre "Editoriales", una categoría hija por
   editorial con `handle = slug` y `metadata` = `{ logo, city, since, type, blurb }`),
   sembradas vía script de migración y gestionables nativamente en el admin. Los libros se
   asocian a su categoría de editorial (aditivo: género sigue en `metadata.genre`, autor sigue
   siendo la colección) para satisfacer FR-004.
2. **Storefront**: nuevo camino de datos `getAllPublishers()` / `getPublisher(slug)` que lee las
   categorías hijas de "Editoriales" desde el Store API y mapea su metadata, con **fallback
   resiliente** (principio VII) al array estático `PUBLISHERS`. Se cablean las cuatro vistas de
   editoriales (home `Featured`, índice `editorial/`, perfil `editorial/[slug]`, grilla "otras")
   para consumir este camino en vez del array estático.
3. **Fotos de autor**: el render ya consume `metadata.image` (vía `getAuthor`/`getAllAuthors`);
   se añade `image` al seed de colecciones de autor con URLs provisionales y se verifica en las
   tres vistas. La gestión real es nativa en el admin (URL en metadata de la colección).
4. **Sin subida de archivos**: todas las imágenes son URLs en metadata (FR-008).
5. **Despliegue**: backend a Medusa Cloud con `mcloud` (principio VI); tras desplegar, se ejecuta
   el seed contra la base de datos de producción y se confirma que el storefront apunta al
   backend correcto. Validación visual en navegador de las vistas afectadas.

## Technical Context

**Language/Version**: TypeScript strict (Node.js ≥ 20)

**Primary Dependencies**: Medusa v2 (`@medusajs/medusa` 2.15.x) en backend; Next.js 15 App
Router + React 19 en storefront. Sin dependencias nuevas (constitución: prohibido añadir
dependencias sin requisito explícito; esta feature no lo requiere).

**Storage**: PostgreSQL vía módulos Medusa. Editoriales = Product Categories; autores =
Collections; libros = Products. Imágenes = URLs en `metadata` (sin almacenamiento de archivos).

**Testing**: Verificación visual en navegador (constitución §Workflow.5) + `tsc --noEmit` en
ambos apps (§II). Sin suite de tests de frontend.

**Target Platform**: Backend → Medusa Cloud (`mcloud`); storefront → Vercel/local apuntando al
backend cloud.

**Project Type**: Web (monorepo Turborepo: `apps/backend` + `apps/storefront`).

**Performance Goals**: N/A (paridad visual; sin objetivos de rendimiento nuevos).

**Constraints**: Resiliencia (VII) — toda vista de editoriales/autores navegable con fallback
estático si el backend no responde. No cambiar diseño de slots ni estilos (FR-009).

**Scale/Scope**: 6 editoriales en datos de respaldo (+ las que surjan del catálogo), 19 autores,
20 libros. 4 vistas de editoriales + 3 vistas de autores afectadas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cumplimiento |
|---|---|
| I. Design Fidelity & Literaria | ✅ Solo se proveen datos a slots existentes (`ImageSlot`, `featured__pub`, `profile-other__cell`). No se tocan estilos ni tokens Tweaks. FR-009. |
| II. Type Safety | ✅ Todo TS strict; el plan exige `tsc --noEmit` limpio en ambos apps antes de merge/deploy. |
| III. Monorepo Architecture | ✅ Cambios contenidos en `apps/backend` y `apps/storefront`; sin nuevos paquetes. |
| IV. Commerce-First Data Model | ✅ Editorial → Product Category; Autor → Collection (existente); Libro → Product. Sin acceso directo a BD fuera de las APIs/workflows Medusa. Seeds en `migration-scripts/`. |
| V. Simplicity & YAGNI | ✅ Reutiliza `ImageSlot`, el patrón de fallback de autores y el slugify existente. Sin abstracciones nuevas; el listado libro→editorial sigue por `metadata.publisher` (ya funciona) — la categoría añade gestión admin y vínculo, no un segundo camino de render. |
| VI. Medusa Cloud Deploy | ✅ Despliegue del backend exclusivamente vía `mcloud`; `NEXT_PUBLIC_MEDUSA_BACKEND_URL` se confirma tras desplegar. FR-010. |
| VII. Data Resilience | ✅ `getAllPublishers`/`getPublisher` siguen el patrón try/medusa → fallback estático, igual que autores. SC-005. |

**Resultado**: PASS. Sin violaciones; tabla de complejidad vacía.

## Project Structure

### Documentation (this feature)

```text
specs/004-brand-images-publisher-logos/
├── plan.md              # Este archivo
├── research.md          # Phase 0 — decisiones técnicas
├── data-model.md        # Phase 1 — entidades y mapeo a primitivas Medusa
├── quickstart.md        # Phase 1 — guía de validación (deploy + browser)
├── contracts/
│   └── store-api.md     # Phase 1 — contrato de lectura Store API (categorías/colecciones)
├── checklists/
│   └── requirements.md  # (existente)
└── tasks.md             # Phase 2 — generado por /speckit-tasks
```

### Source Code (repository root)

```text
apps/backend/
└── src/
    └── migration-scripts/
        ├── publishers-categories-seed.ts   # NUEVO: padre "Editoriales" + categorías hijas con metadata + link libros
        └── authors-collections-seed.ts     # MODIF: añadir metadata.image (URLs provisionales)

apps/storefront/
└── src/
    ├── app/[countryCode]/(main)/
    │   ├── editorial/page.tsx               # MODIF: índice consume getAllPublishers()
    │   └── editorial/[slug]/page.tsx        # MODIF: perfil + grilla "otras" consumen getPublisher/getAllPublishers
    └── modules/literaria/
        ├── data/
        │   ├── medusa-client.ts             # MODIF: getPublishers()/getPublisherBySlug() (categorías hijas de "Editoriales")
        │   └── books.ts                     # (sin cambios estructurales; sigue siendo el fallback estático)
        ├── lib/
        │   └── data.ts                      # MODIF: getAllPublishers()/getPublisher() con fallback estático
        └── templates/home/
            └── Featured.tsx                 # MODIF: logo/ficha de editorial vía getPublisher()
```

**Structure Decision**: Monorepo web existente. El backend gana un seed para editoriales-como-
categorías (+ enriquecimiento de imágenes de autor); el storefront gana un camino de datos de
editoriales paralelo al de autores y cablea las cuatro vistas. No se crean directorios nuevos.

## Complexity Tracking

> Sin violaciones de la Constitución. Tabla intencionalmente vacía.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| — | — | — |

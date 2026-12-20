# 0001. Clasificación Thema asistida por Claude desde n8n

- Status: proposed
- Date: 2026-11-24
- Issue: —

## Problem and constraints

- Un libro sin materias Thema se queda en `awaiting_sources` en Medusa (`apps/libreria/backend/src/workflows/inventory-book/sources.ts`). Hoy las materias se escriben a mano en `book_subjects`.
- Thema 1.6 en español tiene 9.187 códigos, demasiados para caber en un prompt.
- n8n orquesta y la lógica vive en código probado (`docs/arquitectura.md`).
- El modelo no debe inventar códigos ni pisar el trabajo de los catalogadores.

## Options considered

1. **Sin agente: el LLM recibe la lista completa.**
   - A favor: una sola llamada.
   - En contra: el contexto es enorme y caro, y el modelo puede inventar códigos.
2. **Agente con herramientas sobre el árbol Thema servido por `onix-sync` (elegida).**
   - A favor: el modelo baja por la jerarquía y solo ve códigos reales.
   - En contra: varias llamadas por libro.
3. **Clasificador propio (embeddings o reglas).**
   - En contra: no hay datos etiquetados para entrenarlo ni para validarlo.

## Decision

- **Disparo:**
  - Directus avisa al flujo 04 de n8n cuando se crea o cambia un `text_contents`. Solo la sinopsis de tipo 03 llega a clasificarse.
  - Además hay un lote manual para los libros sin materia principal.
- **Agente:** un nodo AI Agent de n8n.
  - Modelo Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`) para reducir el costo por llamada. El agente usa las herramientas con Thinking Mode desactivado.
  - Herramientas HTTP de `onix-sync`: `thema/children`, `thema/search` y `thema/validate`.
  - Salida estructurada: una materia principal (93) y como máximo un calificador por esquema (94–99).
- **`onix-sync` decide y escribe:**
  - revalida la propuesta contra la lista oficial y toma el encabezado de esa lista;
  - rechaza la propuesta con `409` si la sinopsis cambió mientras se clasificaba;
  - escribe en `book_subjects` con `origin = 'ai'`, confianza, justificación y huella del texto.
- **Materias manuales:**
  - no se clasifica un libro que ya tiene una materia principal manual;
  - nunca se tocan las filas manuales.
- **Datos enviados a Anthropic:** título, subtítulo, formato, páginas, audiencias y sinopsis, que son metadatos públicos. Nunca se envía `books.content` (el texto completo del libro).

## Staged plan

1. Mezclar en `develop`, en un PR previo, las reglas del gate para las rutas nuevas de n8n.
2. Mezclar este cambio con `THEMA_WORKFLOW_ENABLED=false` en n8n.
3. En onix-sync, `THEMA_PROVISION_ON_START=true`: al desplegar crea las columnas que falten y el Flow de Directus. Requiere que su usuario de Directus tenga `admin_access`; el resultado aparece en `GET /health` (`thema_provision`).
   - En Directus, añadir `N8N_THEMA_WEBHOOK_URL` al entorno y a `FLOWS_ENV_ALLOW_LIST`.
4. Activar el flujo con `ANTHROPIC_API_KEY` y `THEMA_WORKFLOW_ENABLED=true`.
   - Lanzar el lote manual sobre una muestra y revisar las propuestas en Directus antes de clasificar todo el catálogo.

## Data and compatibility

- **Expand:** columnas nuevas y anulables en `book_subjects`:
  - `origin` (`manual` por defecto)
  - `confidence`
  - `rationale`
  - `source_hash`
  - `classified_at`

  Las filas existentes se leen como manuales, y Akeneo y Medusa no cambian.
- **Reversión:**
  - desactivar el flujo 04;
  - borrar las filas `origin = 'ai'` de los libros afectados.

  Un rollback de código no borra esas filas.
- **Contract:** no hace falta mientras las columnas sigan en uso.

## Verification and exit

- **Pruebas:**
  - unitarias del árbol, la validación, la escritura y las rutas, en `apps/catalogo-libros`;
  - de contrato del flujo y del arranque seguro, en `apps/integraciones/n8n`.
- **En operación:** vigilar las ejecuciones fallidas del flujo 04 en n8n, el porcentaje de `422` y la confianza media.
- **Salida:** si la calidad no convence, desactivar el flujo y revertir como se indica arriba.

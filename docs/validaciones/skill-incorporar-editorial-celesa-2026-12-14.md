# Skill general de incorporación editorial — 14 de diciembre de 2026

## Ajuste posterior: dejar únicamente la genérica

La persona usuaria sustituyó la decisión inicial de conservar la específica. La genérica pasa a ser la única skill Celesa para todas las editoriales y tiendas existentes, incluida Filosófica. Se elimina del SKILL la instrucción anterior; los cortes siguientes conservan la historia de la primera implementación.

Se comprobó la instalación global: solo `incorporar-editorial-celesa`, enlazada a la fuente versionada del checkout aislado; la específica se retiró de los directorios descubribles y se conservó en respaldo privado del repositorio. El validador de estructura y los trece enlaces de la instalación funcionaron. Una automatización pausada dependía del nombre antiguo: se migró su referencia mediante `automation_update`, conservando PAUSED, calendario, thread y alcance; se verificó el archivo posterior. No se modificaron servicios ni se realizaron cargas.

La consolidación se sigue en la misma issue #227, reabierta. Este corte prepara su PR documental; el resultado definitivo de CI/fusión queda en el comentario de cierre de la issue.

Seguimiento: [issue #227](https://github.com/AsurasDev/libreria-onix/issues/227). Alcance: crear la skill; no incorporar una editorial concreta ni ejecutar cargas productivas.

## Implementación

La entrada [incorporar-editorial-celesa](../../.agents/skills/incorporar-editorial-celesa/SKILL.md) y sus dos referencias Markdown cubren CSV manual, issue obligatoria antes de implementar, destinos autorizados desde ERPNext, extractor y aprovisionamiento, carga nativa, primera publicación y resultado por editorial/librería. Se conservó sin cambios la skill específica instalada de Filosófica. No se añadieron ejecutables, configuración de agentes YAML, fixtures o cambios de aplicación; no se alteró la política del gate.

Se inspeccionaron la recepción y perfiles de ERPNext, el workflow 05 de n8n y la selección de scrapers/worker en la base `a548a3f`. El destino múltiple ya existe en `Celesa Publisher.destinations`; n8n identifica editoriales y ERPNext resuelve sus perfiles. La skill exige contrastar esa capacidad con la versión desplegada en cada incorporación.

Se documenta una frontera importante: la recepción automática vigente reconcilia ausentes como catálogo completo; un archivo parcial o de cobertura desconocida no se debe subir por ese camino. El registro nativo distingue ISBN presentes en el original de filas excluidas del derivado. La skill exige preservar esa distinción y bloquear retiros inciertos, sin fingir que ya existe un modo parcial en la recepción automática. La selección predeterminada de Anagrama en la CLI tampoco acredita soporte para editoriales nuevas: se exige inscribir y probar explícitamente el extractor.

## Validación documental

- `quick_validate.py` de skill-creator: salida 0, «Skill is valid!».
- Revisión de referencias relativas: 13 enlaces locales resueltos, tres documentos de la skill, sin destinos inexistentes.
- `git diff --check`: salida 0.
- `make verify-quick BASE=origin/develop`: salida 0, «Cambio documental; pruebas de aplicación no aplicables».

Revisión manual de decisiones, **no pruebas de ejecución ni E2E**:

| Situación revisada | Instrucción comprobada |
|---|---|
| Sin issue o sin acceso para verificarla | Diagnóstico/borrador permitidos; implementación y carga bloqueadas. |
| CSV de una editorial en dos tiendas | Perfiles ERP explícitos, lotes por destino e identidad bibliográfica compartida; sin tabla paralela en n8n. |
| ISBN inválidos y fila de precio inválido con ISBN válido | Continuar válidas por el mecanismo nativo, registrar rechazos y conservar presencia del original para disponibilidad. |
| CSV parcial o cobertura desconocida | No entrar al camino automático con reconciliación de ausentes; modo parcial nativo compatible o dependencia por PR. |
| Extractor inexistente o coincidencia implícita con Anagrama | Implementar/registrar/probar explícitamente, sin aprobar contenido por fallback accidental. |
| Lote ya aplicado y timeout de propagación | Reutilizar IDs y avance, observar con plazo acotado, conservar casos originales y no reimportar. |
| Tienda futura existente no admitida por catálogo nuevo | Revisar soporte y preparar adaptación por PR o documentar bloqueo; no crear tienda ni forzar usados como nuevos. |
| Resultado parcial, acceso inconcluso o falta de datos | Informe por etapa/destino, issue abierta, sin declarar toda la editorial publicada. |

La validación documental no acredita scraping de una editorial adicional, integración de servicios ni publicación nueva. Esas comprobaciones se exigen al ejecutar una incorporación con su CSV e issue respectivos. No se tocaron stock, reservas, precios, asociaciones o servicios productivos.

## Integración

Pendiente en este corte: guardar commits, `make qa-pr-check BASE=origin/develop`, PR en borrador por wrapper y auto-merge protegido. Los tres checks obligatorios de `develop` se consultaron por la API de reglas: `quality-gate`, `unit-coverage-90` y `verify-pr`, de GitHub Actions. El recibo documental no certificará pruebas de aplicaciones.

# Mapa de integración

Verifica estas rutas en el checkout actual antes de editarlas:

| Frontera | Implementación |
|---|---|
| Registro de spiders y CLI | `apps/enriquecimiento-editorial/enrichment/scrape.py` |
| Selección habilitada y cola | `apps/enriquecimiento-editorial/enrichment/worker.py` |
| Formato extraído → ONIX | `apps/enriquecimiento-editorial/enrichment/onix.py` |
| Hosts de recursos | `apps/enriquecimiento-editorial/enrichment/media_urls.py` |
| Persistencia y metadatos curados | `apps/enriquecimiento-editorial/enrichment/directus.py` |
| Modelo de referencia de scraper | `enrichment/trotta.py` y `enrichment/abada.py` bajo el componente |
| Asociación extractor–editorial | colección Directus `publisher_extractors`; revisar `publisher_text`, `script_key`, `enabled` |
| Aprovisionamiento idempotente existente | `apps/catalogo-libros/schema/migrations/register-abada-extractor.sql` (ejemplo específico, no ejecutar para otra editorial) |
| Configuración editorial, alias y destinos | `apps/inventario/bookstore_imports/bookstore_imports/setup.py`, `publishers.py`, `bookstores.py` |
| Recepción, integridad y lotes | `apps/inventario/bookstore_imports/bookstore_imports/celesa_intake.py` |
| Importador nativo | `api.py`, `parser.py`, `catalog.py`, `costs.py` del paquete ERP |
| Identificación n8n | `apps/integraciones/n8n/workflows/05-celesa-intake.json` |
| Arranque del workflow | `apps/integraciones/n8n/safe-start.mjs`, `Dockerfile`; no activar mediante escrituras de producción desde la skill |
| Gate de impacto | `.agent-workflow/test_scope.py`, `test/quality/tests/unit/test_impact_plan.py` |
| Recorrido de recepción | `test/quality/tests/integration/test_celesa_intake.py` |

El catálogo de extractores no es el catálogo de destinos comerciales. No crees una segunda fuente de verdad de destinos en Directus, n8n o en la propia skill. No cambies manualmente el canal de Medusa para compensar un destino incorrecto en ERPNext.

La recepción debe conservar el archivo privado original y su SHA-256, los derivados por editorial y la identidad de aplicación por archivo/editorial/destino. Un timeout no implica que no se aplicó: consulta estado antes de reintentar. No envíes CSV, credenciales, cookies ni datos privados a issues o artefactos públicos.

Procedimiento de recepción y configuración: `docs/integraciones/celesa-recepcion-automatica.md`. Verifica su estado y las validaciones del commit antes de presentar la funcionalidad como disponible.

# Issue #198: eventos de inventario y sus comprobaciones

Las trazas del diagnóstico #213 demostraron dos lecturas a cada fuente por snapshot, en cuatro snapshots de QA y en las primeras peticiones productivas tras reanudar desde392. La API escribe inventario/nivel, los eventos activan el subscriber y la API ejecuta también el mismo workflow. Se conserva esta evidencia como motivo para preparar una corrección de responsabilidad única, sin repetir la importación. Los fallos de transporte detectados son otro problema; no se afirma que la duplicación explique todos los40s.

La base no clasifica el subscriber reconcile-inventory-book.ts. Este primer cambio registra esa frontera y sus pruebas; no modifica código de aplicación. El plan selecciona ERPNext, Medusa, n8n y Literaria, el contrato Pact de Literaria y seis casos existentes: ERP sin bibliografía inventada, ejemplares con ISBN compartido, recepción Celesa, alta local concurrente, última unidad/reserva/cancelación y pedido mixto con stock/precios/plazos separados.

El runner prepara las mismas guardas y comprobaciones nativas de inventario local que la suite ERP/full antes de esos casos. Si un prerrequisito falla, no ejecuta ni aprueba los escenarios y retira su stack. Se conservan los rechazos de rutas desconocidas y toda la política vigente para cambios del inventario local. Una prueba verifica mediante AST que los seis nodos registrados existen, para evitar depender de escenarios futuros ausentes.

Quick:657 unitarias aprobadas. La validación nativa del plan candidato y qa-pr-check están pendientes; no se marca completado antes de esas pruebas. No se usan identidades ni servicios productivos en QA.

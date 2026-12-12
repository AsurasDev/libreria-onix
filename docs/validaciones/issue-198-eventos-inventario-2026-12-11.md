# Issue #198: eventos de inventario y sus comprobaciones

Las trazas del diagnóstico #213 demostraron dos lecturas a cada fuente por snapshot, en cuatro snapshots de QA y en las primeras peticiones productivas tras reanudar desde392. La API escribe inventario/nivel, los eventos activan el subscriber y la API ejecuta también el mismo workflow. Se conserva esta evidencia como motivo para preparar una corrección de responsabilidad única, sin repetir la importación. Los fallos de transporte detectados son otro problema; no se afirma que la duplicación explique todos los40s.

La base no clasifica el subscriber reconcile-inventory-book.ts. Este primer cambio registra esa frontera y sus pruebas; no modifica código de aplicación. El plan selecciona ERPNext, Medusa, n8n y Literaria, el contrato Pact de Literaria y seis casos existentes: ERP sin bibliografía inventada, ejemplares con ISBN compartido, recepción Celesa, alta local concurrente, última unidad/reserva/cancelación y pedido mixto con stock/precios/plazos separados.

El runner prepara las mismas guardas y comprobaciones nativas de inventario local que la suite ERP/full antes de esos casos. Si un prerrequisito falla, no ejecuta ni aprueba los escenarios y retira su stack. Se conservan los rechazos de rutas desconocidas y toda la política vigente para cambios del inventario local. Una prueba verifica mediante AST que los seis nodos registrados existen, para evitar depender de escenarios futuros ausentes.

Quick inicial:657 unitarias aprobadas; el resultado final se detalla a continuación. No se usan identidades ni servicios productivos en QA.

## Validación de preparación y alcance

El plan candidato del subscriber se ejecutó en el commit 23056a7 sobre aplicaciones sin modificar de la base 221c6913: seis escenarios reales aprobados en 200,84 s, sin fallos ni omisiones, y Pact de Literaria generado y verificado contra Medusa. Las comprobaciones nativas previas de inventario local aprobaron 9/9; finalmente se retiró el stack propio. Esta evidencia caracteriza el preparador y las aplicaciones de esa revisión; la implementación deberá repetir el plan sobre su propia cabecera.

Después se registró también la ruta exacta del futuro script test/quality/scripts/test-inventory-source-recovery.cjs. No se añadió aún ese archivo ni se declaró un escenario futuro inexistente. La selección del subscriber y el preparador no cambiaron. Quick final: 659 unitarias, código 0. La aprobación formal de este PR depende de qa-pr-check sobre su commit final; no se usa la ejecución anterior como recibo de nuevas fuentes.

## Gate formal del clasificador

qa-pr-check sobre f48df57e93c7c83d39f571437f5b4af5af3eb458 terminó con recibo válido: 659 unitarias aprobadas y cobertura del gate 93,80 % de líneas, 90,67 % de ramas y 95,83 % de funciones. El plan de la política base seleccionó el componente gate; no acredita todavía la corrección de aplicación. La preparación nativa candidata anterior pasó los seis casos sin omitir ninguno. La implementación repetirá el plan sobre su propio SHA.

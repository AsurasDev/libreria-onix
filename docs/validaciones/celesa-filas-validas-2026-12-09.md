# CSV Celesa: filas válidas y disponibilidad por catálogo

## Caso comprobado y alcance

La recepción productiva `CELESA-REC-00027` quedó bloqueada con 45 incidencias de ISBN-13; la consulta fue de solo lectura. Entre las entradas rechazadas figuran `9738481641207` (línea 759), `9738481640781` (1082) y códigos `2000000700243`/`2000000700250` (1186/1187). No se corrigen ni inventan sus ISBN. Se conserva el original privado y su huella.

El usuario solicita procesar filas válidas, conservar el registro de rechazadas y dejar no disponibles en ERP/Medusa las ofertas de Celesa ausentes del archivo recibido, solo en su editorial/librería. Este requisito sustituye la conservación de ausentes que tenía la recepción automática; no cambia el CSV de inventario local.

## Comportamiento implementado, pendiente de validación completa

- El análisis del original distingue aceptación y presencia. Los lotes nativos contienen únicamente las filas aceptadas; la recepción mantiene editorial, línea física, ISBN recibido, motivo y conteos de rechazadas. Duplicados se rechazan en todas sus filas, también entre editoriales.
- Un ISBN válido con otro dato inválido permanece presente para el cálculo de ausentes. Sus datos y disponibilidad no se actualizan con esa fila rechazada.
- Solo después de terminar los lotes válidos se reconcilia disponibilidad Celesa por editorial canónica/alias y destino, bajo el candado de escritura del importador nativo. No se cambian existencias locales ni ofertas de otro proveedor. El registro incluye las ofertas retiradas y su lote nativo.
- Un archivo sin filas válidas no crea lotes ni retira ofertas. Errores de estructura, integridad, asociación o configuración comercial siguen bloqueando. No se acepta un fragmento como catálogo completo.
- La reconciliación de un mismo SHA no se repite desde otra recepción posterior: no retira ofertas incorporadas por catálogos más recientes. Los lotes aplicados se reutilizan.
- El verificador admite casos de indisponibilidad del SKU Celesa en su canal y exige la evidencia correspondiente; no considera una variante local disponible como disponibilidad de Celesa. Los retiros no vuelven a publicar bibliografía.

## Validación incremental

24 unitarias de recepción y 11 de verificación ONIX aprobadas. El escenario existente con n8n/ERP/Directus/Akeneo/Medusa/tienda reales se amplía con archivo mixto, procedencia de líneas, registro Desk, repetición y retirada del SKU publicado. Pendiente su ejecución y el gate por commit; estos resultados unitarios no certifican producción.

Primer verify-quick falló por dependencias de ESLint ausentes en el worktree nuevo; se instalaron las dependencias nativas de catálogo y n8n, sin cambiar fuentes o configuración del gate. La política de base ya clasifica todas las rutas modificadas y selecciona siete servicios, dos escenarios y los contratos correspondientes. No se necesita una excepción o una nueva regla para aprobar este cambio.

No se ha reintentado la recepción productiva ni desplegado este ajuste. Se mantiene la diferencia entre oferta aplicada y publicación comprobada en Filosófica; las condiciones comerciales existentes de Trotta/Abada no habilitan venta automáticamente.

`make verify-quick BASE=origin/develop` terminó 0 sobre las fuentes finales. ERP 88/88, catálogo 121 unitarias + 2 integraciones, n8n 21/21, gate 606/606, backend 371/371 y checks de Literaria aprobados. Skill quick_validate y diff --check terminaron 0. Pendiente gate por commit con servicios reales; no reintentar producción antes de publicarlo.

El análisis de solo lectura del original de CELESA-REC-00027 confirma TROTTA, 1.605 filas válidas y45 rechazadas; SHA coincide. El gate de9f031f8 se interrumpió voluntariamente (73710 terminó2), sin aprobación: sus seis coberturas aprobaron pero faltaba integración. La preparación del caso mixto ahora deja ambas ofertas disponibles antes de exigir un retiro nuevo. verify-quick de esa corrección terminó0 (23717). Se guarda nuevo commit y se repite el gate; no se reutiliza el recibo ni se declara desplegado.

La auditoría de reintentos detectó en el cambio todavía no desplegado que `_retry` bajaba Aplicado a Pendiente al vencer la verificación, permitiendo otra conciliación. La regresión ahora llama el reintento real y comprueba que mantiene Aplicado, conserva rechazos/retiros y solo encola dispatch después del commit; process_receipt toma su ruta de lectura sin importar o retirar de nuevo. verify-quick87526 terminó0 y las88unitarias ERP aprobaron. El gate49830 de a4e8028 se interrumpió y limpió únicamente su proyecto QA antes de ejecutar los escenarios; no cuenta como aprobación. Se conserva el stack ajeno de Akeneo. Pendiente nuevo commit/gate y CI antes de producción.

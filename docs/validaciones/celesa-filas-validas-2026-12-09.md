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

## Validación comprobada y pendientes

`make verify-quick BASE=origin/develop` terminó 0 sobre las fuentes de `fcb03a6`. Incluyó ERP 88/88 (24 de recepción), catálogo 121 unitarias + 2 integraciones, n8n 21/21, gate 606/606, backend 371/371 y comprobaciones de Literaria. Las 11 pruebas del verificador Celesa, skill quick_validate y git diff --check aprobaron.

Las seis coberturas del gate de ese commit aprobaron los mínimos exigidos. El gate completo terminó con código 2: el escenario Celesa recibió HTTP 503 de Directus al crear `book_values`, y el escenario de orquestación posterior agotó su espera al consultar `books`. Las comprobaciones anteriores de filas mixtas, rechazos, repetición, alias y retiros en ERP habían pasado; esto **no** certifica aún el retiro final en Medusa ni la pantalla Desk. No se ha confirmado la causa del 503. Se conserva el JUnit y el log en `.local-quality/failed-fcb03a6/` dentro del worktree.

Se ejecuta un diagnóstico focal con los siete proveedores reales y el mismo escenario, observando el cuerpo de los errores HTTP sin cambiar respuestas, reintentos ni tiempos de espera. Sus logs se conservan antes de limpiar el entorno. No sustituye el recibo obligatorio del gate. Los intentos interrumpidos de commits anteriores tampoco cuentan como aprobación.

La política de base ya clasifica las rutas modificadas: selecciona siete servicios, dos escenarios críticos y los contratos correspondientes. No se añadió ninguna excepción ni se redujeron requisitos de validación.

Una consulta productiva posterior confirmó `CELESA-REC-00027` en Bloqueado, un intento, 45 incidencias y ningún lote automático aplicado. La huella del original sigue siendo `48d9a55567fdec240602772ee837711c3fe0125468898c81abbc77495262cf05`. Su análisis de solo lectura encontró 1.605 filas válidas y 45 rechazadas; este archivo de Trotta no es el corte editorial histórico de las otras cuatro editoriales.

No se ha desplegado este ajuste ni reintentado la recepción productiva. Siguiente: resolver el fallo comprobado, obtener el recibo por commit, crear PR mediante el wrapper y fusionar únicamente con los tres checks obligatorios aprobados para el SHA exacto. Después verificar despliegues y reintentar el mismo original. La publicación en Filosófica se comprueba por separado: los perfiles existentes de Trotta/Abada conservan venta deshabilitada.

El diagnóstico focal superó la creación de `book_values` y alcanzó el caso público controlado (Directus/Akeneo confirmados), pero durante su ejecución se observó un salto del reloj de aproximadamente nueve horas. La recepción de QA quedó aplicada con verificación vencida y reportes previos al salto; Medusa registró timeouts de adquisición del pool al reanudarse. No se usa esa ejecución como aprobación ni como demostración de la causa del 503 anterior. Se requieren un entorno limpio y una ejecución continua, sin cambiar los límites ni las aserciones.

Resultado focal: un fallo a los 1.325,84 segundos monotónicos al esperar `verification.status=confirmed` (línea 225). No hubo error HTTP de Directus capturado. Se conservan el JUnit, el resultado y los logs de proveedores en `.local-quality/provider-diagnostic/`; no certifica todavía Desk ni la baja final en Medusa.

La ejecución continua del gate sobre `69d015b` terminó 2: seis coberturas y checks de componentes aprobados, pero integración con 1 fallo / 1 aprobada en 109,20 s. Directus rechazó con HTTP 503 la creación de `book_supplies` en el mismo helper de bibliografía; filas mixtas, rechazos, retiros ERP e idempotencia anteriores sí pasaron. Evidencia: `.local-quality/failed-69d015b/`. No existe recibo aprobatorio.

La imagen Directus 12.1.1 instala su middleware de presión antes del logger y puede responder `SERVICE_UNAVAILABLE` con servicio `api` y razón `Under pressure`; la [documentación oficial](https://directus.com/docs/configuration/security-limits#pressure-based-rate-limiter) describe ese 503 preventivo. Esto todavía es una hipótesis para el rechazo observado. Se repite solo el escenario focal con captura del cuerpo, conservando el límite activo y las aserciones originales; no se modifica backend por esta hipótesis.

La reproducción continua del escenario terminó con un fallo a los 607,96 s en su última aserción: esperaba el SKU retirado todavía presente en la API pública. Las etapas previas de publicación, actualización de precio y Desk con rechazos pasaron. Las APIs reales mostraron el mismo producto administrativo en `draft` / `awaiting_availability`, variante conservada y `allow_backorder=false`: es la política existente cuando un libro solo Celesa pierde disponibilidad. No se modificó backend.

La aserción corregida comprueba conservación de producto/título/variante, inventario gestionado, proveedor no disponible, niveles de stock cero y ausencia pública. Ejecutada sobre ese retiro real en QA terminó 0; el verificador nativo confirmó Medusa y tienda para el SKU retirado. Evidencia `.local-quality/qa-withdrawal-admin-proof.json`. Falta repetir el gate completo por el nuevo commit. El escenario incorpora diagnóstico de errores Directus sin cambiar respuestas, reintentos, límites ni aserciones de negocio. El 503 anterior sigue sin causa confirmada.

La referencia productiva de solo lectura registra 1.605 ofertas Trotta/Filosófica y los mismos 1.605 ISBN válidos presentes en el archivo: no se esperan bajas con ese original. Se guardaron huellas de las otras 4.236 ofertas, existencias y metadatos ERP para comparar tras la aplicación; no se cargaron datos ficticios.

`make verify-quick BASE=origin/develop` de la aserción administrativa y el diagnóstico versionado terminó 0 (sesión 17037). `git diff --check` terminó 0. No se considera aprobación del gate completo.

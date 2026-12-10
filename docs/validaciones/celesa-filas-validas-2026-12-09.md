# CSV Celesa: filas válidas y disponibilidad por catálogo

## Resultado técnico

La recepción automática conserva el original privado y su SHA-256, aplica únicamente las filas aceptadas y mantiene un registro de rechazadas por editorial, línea física, ISBN recibido y motivo. Los duplicados se rechazan en todas sus apariciones. La pantalla Desk muestra los conteos, rechazos y retiros con el contenido escapado.

Cada archivo recibido representa el catálogo Celesa de sus editoriales y librerías configuradas. Tras terminar los lotes válidos, las ofertas ausentes quedan **No disponible** mediante el importador nativo. La conciliación usa la presencia en el original: un ISBN válido con precio o título rechazado no se considera ausente. Los errores de estructura o configuración y los archivos sin filas válidas bloquean los efectos; no se debe subir un fragmento como catálogo completo.

La operación conserva inventario local, otros proveedores, otras editoriales/librerías y metadatos curados. Un original repetido reutiliza sus lotes y su conciliación sin retirar ofertas incorporadas por archivos posteriores. Reintentar la verificación de una recepción aplicada mantiene su estado y auditoría, sin volver a importar ni retirar.

La disponibilidad del SKU Celesa se verifica independientemente de una variante local. Para un libro solo Celesa agotado, la política existente conserva el producto y su variante administrativos y lo devuelve a `draft` / `awaiting_availability`; deja el proveedor no disponible, stock cero y backorder desactivado y retira el SKU del catálogo público. No se cambió el backend para ese comportamiento.

## Validación aprobada

`make verify-quick BASE=origin/develop` terminó **0** (sesión 17037). Incluyó las comprobaciones de tipos/lint y pruebas de los componentes afectados; ERP 88 pruebas y backend 371, entre ellas las regresiones de recepción. Las 11 pruebas del verificador Celesa aprobaron. `git diff --check` terminó 0.

`make qa-pr-check BASE=origin/develop` terminó **0** sobre `c3866a3a9ecfc57b5e7a8f3966a5d0d6d5c500dc` (sesión 10270). El recibo `.local-quality/pr-receipt.json` seleccionó siete proveedores reales, dos escenarios críticos y los Pact de Literaria y n8n; ambos escenarios aprobaron en **155,83 s**, sin omisiones, y los proveedores verificaron los contratos. Las seis coberturas exigidas aprobaron líneas, ramas y funciones con mínimo 90 %.

| Componente | Líneas | Ramas | Funciones |
| --- | ---: | ---: | ---: |
| Backend | 98,14 % | 91,58 % | 96,10 % |
| Catálogo | 95,05 % | 92,49 % | 92,31 % |
| Gate | 93,79 % | 90,55 % | 95,83 % |
| Inventario | 96,43 % | 90,28 % | 98,32 % |
| Literaria | 96,81 % | 92,97 % | 92,67 % |
| n8n | 100 % | 98,44 % | 100 % |

El recorrido real comprobó archivo mixto, errores y líneas originales, ausencia de XSS en Desk, aliases, múltiples destinos, rechazo de configuraciones inválidas, duplicados concurrentes y repetidos, conservación de curación, publicación, actualización COP y plazo de 15 días hábiles. El retiro final comprobó tanto la conservación y el inventario administrativo como la ausencia pública. El escenario Directus → n8n → Akeneo también aprobó sin llamar manualmente al destino desde la prueba.

Evidencia local del gate: `.local-quality/valid-rows-admin-pr-gate.log`, `reports/impact.xml`, `providers-c3866a3/` y el recibo, dentro del worktree `.local-quality/celesa-valid-rows`. La comprobación focal del retiro real está en `qa-withdrawal-admin-proof.json`. No hubo compras ni datos de prueba en producción.

## Original productivo y siguiente operación

`CELESA-REC-00027` conserva el original con SHA-256 `48d9a55567fdec240602772ee837711c3fe0125468898c81abbc77495262cf05`: **1.605 filas válidas y 45 rechazadas** de Trotta. Las entradas malformadas, como `9738481641207`, no se corrigen ni inventan. Este archivo no es el corte histórico de las otras cuatro editoriales.

La referencia productiva de solo lectura registra 1.605 ofertas Trotta/Filosófica y los mismos 1.605 ISBN válidos presentes: **bajas esperadas: 0** con ese original. Se guardaron huellas de otras 4.236 ofertas, existencias y metadatos ERP en `production-preservation-before.json` para comparar después de aplicar.

La descarga y el total actual del portal Celesa no se repitieron; se reutiliza el original recibido y no se declara una cobertura del portal nuevamente verificada. Los perfiles comerciales existentes de Trotta/Filosófica conservan venta deshabilitada: aplicar ofertas no acredita publicación ni autoriza inventar costos o existencias.

Pendiente: crear el PR mediante el wrapper, aprobar CI sobre el SHA exacto y fusionar según AGENTS; verificar los despliegues y reintentar la misma recepción mediante el flujo nativo. Después registrar lotes, conteos, preservación y resultado de Filosófica como visitante.

## Límites de las ejecuciones anteriores

Dos gates previos recibieron HTTP 503 de Directus durante la preparación bibliográfica. No se reprodujo en el gate aprobado y su causa sigue sin confirmar. El escenario ahora captura código, servicio y motivo del rechazo sin cambiar respuestas, reintentos ni límites. La [documentación oficial de Directus](https://directus.com/docs/configuration/security-limits#pressure-based-rate-limiter) describe un 503 preventivo por presión, pero no se atribuye a él el fallo observado sin su cuerpo. Tampoco se modificó backend por esa hipótesis.

Otra ejecución sufrió un salto de reloj de unas nueve horas y venció su verificación; se archivó sin aprobación. Una aserción posterior confundía un producto administrativo conservado con su publicación: se corrigió para exigir inventario cero, proveedor no disponible, variante persistente y retiro público, sin debilitar las comprobaciones de disponibilidad. Los intentos fallidos o interrumpidos no sustituyen el recibo del gate aprobado.

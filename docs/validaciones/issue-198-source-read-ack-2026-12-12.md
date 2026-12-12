# #198: conservar el cursor cuando fallan las lecturas de fuentes

Abada tiene la recepción `CELESA-REC-00029` aplicada y el lote
`CELESA-IMP-00030` importado: 610 ofertas válidas y cinco rechazos CSV
conservados. Esta corrección no vuelve a importar el archivo.

## Fallo comprobado en producción

El 12 de diciembre, a las 14:42 Bogotá, el ISBN 9788415289326 perdió su
publicación después de dos lecturas interrumpidas de Directus. La traza
`402ec8e1-b9ed-4a57-a598-de72c483649c` registra `source.directus.retry`
fallido, `TypeError / ETIMEDOUT`, 821 ms; la operación de fuente completa
tardó 2.355 ms. Akeneo terminó correctamente. Otro caso, 9788416160402,
registró el mismo código con un reintento de 1.906 ms y 3.833 ms totales
de Directus, traza `d0c3c248-ec9d-4200-96a8-62ac0a194751`.

La UI nativa confirmó `draft / awaiting_sources / fetch failed` en el
primer producto a las 14:56. La ruta desplegada convertía ese resultado
en HTTP 200; el puente solo rechazaba `status=error` y confirmaba el
artículo antes de seguir. Los logs de ERPNext ya mostraban progreso 300
a las 15:00:53, después de ambos ISBN. Directus UI conservaba las 610
filas: 460 completas, 149 errores editoriales y una interrupción, sin
extracciones activas. Los ISBN afectados estaban completos.

Los eventos de fuentes se consultan por el atributo estructurado
`@isbn`, además de la búsqueda textual. Buscar solo el texto omite esos
eventos; no demuestra que la fuente no se haya consultado. No se
publican credenciales, cabeceras, cuerpos de autenticación ni datos de
clientes.

## Comportamiento corregido

- El resultado identifica una interrupción de transporte reconocida
  después del reintento de lectura existente. La ruta de snapshot
  devuelve HTTP 503 y `catalog_sources_temporarily_unavailable` después
  de liberar sus eventos agrupados. El puente conserva el cursor y
  repite el snapshot absoluto en su siguiente ciclo normal.
- La falta real de metadatos, los rechazos HTTP y los demás estados
  pendientes conservan su respuesta y sus validaciones. No se aprueban
  fichas incompletas ni se fabrica disponibilidad.
- El job existente relee primero los fallos `awaiting_sources / fetch
  failed` que dejaron las respuestas antiguas. Conserva la selección
  de librerías y el orden dentro de cada grupo. Un resultado transitorio
  conocido admite una sola reconciliación adicional tras 30 segundos.
  Las excepciones con resultado de escritura desconocido se propagan
  sin repetición dentro del job.
- Los nuevos logs contienen solamente evento, estado, cantidades,
  identidad de inventario, ISBN y pausa. No se cambian los límites de
  petición, las reglas de stock, las reservas ni las consultas del
  catálogo. No se introducen cachés ni otras optimizaciones.

## Validación

`make verify-quick BASE=origin/develop` terminó 0: backend 428 pruebas en
54 suites, lint y tipos; gate 666 pruebas, además de los adaptadores
seleccionados por la política de la base. El host usa un venv propio
Python 3.12 con los requisitos fijados y un store pnpm propio. Se
conservó el directorio de dependencias que compartía el enlace anterior.

El focal `focal-v2.log` terminó 0 y retiró su stack aislado. Ejecutó ocho
comprobaciones con Directus, Akeneo, Medusa y PostgreSQL reales:

1. Recuperación de una interrupción TCP en cada lectura/autenticación de
   fuente, sin alterar el libro devuelto.
2. Rechazos HTTP nativos sin repetición ni bibliografía inventada.
3. Dos interrupciones TCP consecutivas en el workflow: queda pendiente
   y sin publicar, conserva bibliografía, COP y variante; al recuperarse
   las fuentes converge al mismo producto, incluso al repetirlo.
4. Una API Medusa HTTP autenticada real responde 503 ante dos negativas
   TCP, con el mismo producto, stock absoluto cero y ninguna reserva.

La fixture crea y retira un canal QA exclusivo cuando falta; la
aplicación conserva el rechazo de una configuración incompleta. El
proceso HTTP de fallo es un servidor nativo aislado, con la misma base
y autenticación QA y un puerto TCP cerrado como fallo de transporte.
No hay respuestas HTTP simuladas de servicios propios. Los artefactos
locales viven en `.local-quality/source-read-ack/`; el log del proceso
HTTP conserva únicamente fases seguras.

La prueba TCP reproduce `ECONNREFUSED`; el código `ETIMEDOUT` observado
en producción se cubre también en la clasificación unitaria. Este
resultado no afirma haber reproducido ni eliminado todos los timeouts
históricos de 40 segundos o su carga concurrente.

Medusa `start --types` generó las tres declaraciones nativas en QA.
`tsc --noEmit` terminó 0 tanto con esos archivos como sin tipos
generados; no se versionan declaraciones fabricadas. Evidencia local:
`typecheck-native-types.json` y `generated-types-native/`. El primer
intento de exportación falló por permisos al copiar; se corrigió solo
el copiado del scratch, sin alterar permisos de la aplicación.

Pendiente registrar el recibo local del gate completo, el SHA de
integración y la validación productiva de las 460 fichas y sus precios actuales. Las tres muestras
originales deben releerse en la tienda antes de cerrar #198. Los 150
registros editoriales retenidos siguen fuera de publicación. No se
invocaron recuperaciones manuales ni se cargó stock ficticio en
producción.

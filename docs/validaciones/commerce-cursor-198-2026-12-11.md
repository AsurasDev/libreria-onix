# Recuperación del recorrido de comercio · #198

## Problema y alcance

El diagnóstico desplegado en #204 capturó `POST /admin/erpnext/snapshot response_headers timed out after 40s`. Los logs y lecturas confirman que algunas escrituras llegan a Medusa aunque ERPNext no reciba la respuesta. El ciclo anterior aborta y vuelve a empezar por el prefijo después de un fallo o despliegue. Abada estaba en posiciones 1.606–2.215 de 5.841 artículos en el orden observado.

La incidencia separada #205 (tabla `book_import_stage` ausente) quedó corregida por #208 y comprobada en producción: orígenes 500 → 200. Ese resultado no prueba que todos los timeouts hayan desaparecido ni que Abada esté publicada.

## Cambio propuesto

El puente conserva en el almacenamiento nativo `DefaultValue` de ERPNext, ámbito `__global`, la clave `bookstore_commerce_checkpoint_v1`. Su JSON contiene versión, huella del destino y último Item confirmado. No contiene claves ni credenciales. La huella distingue Directus, bodega y mapa librería/backend; una rotación de credenciales mantiene el progreso.

El recorrido ordena por nombre del Item y persiste el avance solo después de recibir respuesta satisfactoria de los snapshots importado y local que correspondan. Confirma esa transacción por artículo. Un error de transporte, rechazo o fallo de commit detiene la pasada y conserva el último punto durable. El siguiente proceso comienza después del prefijo confirmado. Se mantienen el escritor único, su lease renovable, los 40 segundos por petición y la política HTTP existente; no se añaden reintentos dentro de la petición.

Al completar la pasada se elimina únicamente el checkpoint, para que el próximo ciclo vuelva a consultar todos los artículos actuales. Un Item eliminado o deshabilitado no impide retomar después de su posición. Un cambio de destino inicia una pasada completa; un checkpoint mal formado bloquea sin omitir artículos ni intentar repararlo silenciosamente.

## Límites operativos

Un checkpoint confirma recepción, no publicación bibliográfica. Los estados pendientes siguen requiriendo metadatos completos. Los artículos nuevos o modificados que quedan antes de la posición actual se recogen en la siguiente pasada completa, como en un recorrido continuo sin interrupciones. El cambio no añade una cola urgente de modificaciones ni reduce el costo por snapshot. No elimina el tiempo de vencimiento de un lease abandonado tras una interrupción brusca.

No se deben borrar manualmente leases, reimportar lotes ni resetear el checkpoint para resolver un timeout. La observación productiva es de solo lectura; las recuperaciones manuales corresponden a la persona operadora según AGENTS.md. Un rollback del código conserva los datos: la versión anterior ignora este estado y vuelve a su recorrido habitual.

## Validación

Pruebas unitarias cubren huella de destino, credenciales, persistencia y commit, estado inválido, fallo tras un prefijo confirmado, petición de resultado incierto, snapshot local pendiente de acuse, orden estable y finalización con el último Item eliminado. El gate obligatorio añade los servicios reales y las comprobaciones seleccionadas por la política de develop.

Pendiente: prueba focalizada con procesos nuevos de ERPNext, pérdida controlada de la respuesta después de aceptación nativa, reserva Medusa y conservación de cantidades/precio/identificadores; quick final y gate sobre el commit exacto; PR, CI y comprobación productiva. No se usan existencias ficticias ni compras reales en producción.

# Recuperación del recorrido de comercio · #198

## Problema y alcance

El diagnóstico desplegado en #204 capturó `POST /admin/erpnext/snapshot response_headers timed out after 40s`. Los logs y lecturas confirman que algunas escrituras llegan a Medusa aunque ERPNext no reciba la respuesta. El ciclo anterior aborta y vuelve a empezar por el prefijo después de un fallo o despliegue. Abada estaba en posiciones 1.606–2.215 de 5.841 artículos en el orden observado.

La incidencia separada #205 (tabla `book_import_stage` ausente) quedó corregida por #208 y comprobada en producción: orígenes 500 → 200. Ese resultado no prueba que todos los timeouts hayan desaparecido ni que Abada esté publicada.

## Cambio propuesto

El puente conserva en el almacenamiento nativo `DefaultValue` de ERPNext, ámbito `__global`, la clave `bookstore_commerce_checkpoint_v1`. Su JSON contiene versión, huella del destino, librería y último Item confirmado. No contiene claves ni credenciales. La huella distingue Directus, bodega y mapa librería/backend; una rotación de credenciales mantiene el progreso.

El recorrido ordena por librería y nombre del Item y persiste el avance solo después de recibir respuesta satisfactoria de los snapshots importado y local que correspondan. Confirma esa transacción por artículo. Un error de transporte, rechazo o fallo de commit detiene la pasada y conserva el último punto durable. El siguiente proceso comienza después del prefijo confirmado. Se mantienen el escritor único, su lease renovable, los 40 segundos por petición y la política HTTP existente; no se añaden reintentos dentro de la petición.

Al completar la pasada se elimina únicamente el checkpoint, para que el próximo ciclo vuelva a consultar todos los artículos actuales. Un Item eliminado o deshabilitado no impide retomar después de su posición. Un cambio de destino inicia una pasada completa; un checkpoint mal formado bloquea sin omitir artículos ni intentar repararlo silenciosamente.

## Límites operativos

Un checkpoint confirma recepción, no publicación bibliográfica. Los estados pendientes siguen requiriendo metadatos completos. Los artículos nuevos o modificados que quedan antes de la posición actual se recogen en la siguiente pasada completa, como en un recorrido continuo sin interrupciones. El cambio no añade una cola urgente de modificaciones ni reduce el costo por snapshot. No elimina el tiempo de vencimiento de un lease abandonado tras una interrupción brusca.

No se deben borrar manualmente leases, reimportar lotes ni resetear el checkpoint para resolver un timeout. La observación productiva es de solo lectura; las recuperaciones manuales corresponden a la persona operadora según AGENTS.md. Un rollback del código conserva los datos: la versión anterior ignora este estado y vuelve a su recorrido habitual.

## Validación

Pruebas unitarias cubren huella de destino, credenciales, persistencia y commit, estado inválido, fallo tras un prefijo confirmado, petición de resultado incierto, snapshot local pendiente de acuse, orden estable y finalización con el último Item eliminado. El gate obligatorio añade los servicios reales y las comprobaciones seleccionadas por la política de develop.

Quick final: código 0, con 92 unitarias de scripts y 373 de backend, además de los componentes seleccionados. Prueba focalizada sobre `e056c6f`, puente SHA-256 `14d1f780512f6b62d498b44b29e767885b48cf593028d61edac34c77a0f7970c`, con servicios propios reales y tres procesos nuevos de ERPNext:

- Proceso 1 confirma A; B recibe aceptación nativa de Medusa y el transporte pierde deliberadamente su resultado. El checkpoint durable queda en A.
- Proceso 2 retoma B sin repetir A y se detiene antes de enviar C. El checkpoint queda en B.
- Proceso 3 envía solo C y completa la pasada; el checkpoint se elimina.
- Se conservaron Item/inventario/producto/variante, cantidad 2, reserva Medusa 1 y precio 10.000 COP. El intento de reservar otras 2 unidades fue rechazado con HTTP 400 y la reserva permaneció en 1. Los Bin y precios aprobados ERP no cambiaron entre procesos.

Evidencia local del worktree `commerce-durable-progress`: `.local-quality/cursor-proof.json` y `cursor-proof-*.log`. El guard verifica el proyecto Compose, su archivo en este worktree, empresa/bodega de QA y SHA del puente instalado. Se adquirió el lease real entre ciclos antes de pausar únicamente el daemon de QA, sin borrar leases; después se restauraron sus artículos habilitados y se reanudó el proceso. Un intento previo de controlar Supervisor no encontró su sección RPC y no llegó a preparar datos; se corrigió el control de la prueba, no el código ni una aserción del producto.

El fallo se inyecta después de una respuesta real ya aceptada: prueba esa incertidumbre y la persistencia entre procesos, sin simular respuestas de servicios propios. No certifica todas las interrupciones concurrentes posibles de una operación todavía en curso ni la ventana completa de apagado forzado del servicio. No se usan existencias ficticias ni compras reales en producción.

Pendientes: gate del commit final, PR/CI, despliegue autorizado por fusión y lectura de checkpoint/avance/publicación en producción.

### Ajuste del orden antes de abrir PR

La vista previa productiva de solo lectura mostró que ordenar únicamente los nombres colocaría Abada en 3.776–5.841 porque los códigos numéricos de Literaria preceden al prefijo `filosofica-`. Se ajusta la clave estable a `(librería, nombre del Item)`, usando el mismo valor de librería canónico que enruta el snapshot. El checkpoint conserva ambos componentes y sigue siendo recuperable si el último Item se elimina. El gate anterior se interrumpió deliberadamente (130), retiró solo su QA y no cuenta como aprobado. Las unitarias se repiten y pasan 93 casos; las comprobaciones nativas y gate deben repetirse con el nuevo SHA. El resultado focalizado anterior conserva su referencia de código y no se presenta como la aprobación final de este ajuste.

### Prueba final del orden por librería

Quick del código `74fb2a3ffda5a80e2612dc6b3a8435675baa0370`: 0, 93 unitarias scripts y 373 backend, además de los componentes seleccionados. El puente instalado en QA coincide por SHA-256 `775da33ac5a8bd75f8bf6f2a36ef52f47a7baa3df7cd341793353c2a28fcf058`. Se repitió el proof con A de Filosófica (nombre Z...), B/C de Literaria (nombres 000...), verificando prioridad por librería y no por prefijo numérico. Checkpoint tras perder respuesta B: Filosófica/A. Proceso siguiente: solo B y checkpoint Literaria/B. Tercero: solo C y checkpoint eliminado. IDs y reserva/stock/precio conservados; sobre-reserva 400.

El primer intento cruzado capturó el rechazo explícito por canal Filosófica ausente en QA; no fue aprobado. Se creó un canal Medusa real y se configuró `FILOSOFICA_SALES_CHANNEL_ID` mediante un overlay del entorno aislado (`cursor-filosofica-compose.json`), sin cambiar ni simular el backend. Evidencia `cursor-qa-channel.json`, `cursor-qa-channel.log`, `cursor-proof.json` y `cursor-group-proof-driver-3.log`. Se restauraron las habilitaciones originales y se reanudó el daemon QA. El proof inicial de e056c6f se conserva por separado.

Vista previa productiva de solo lectura del orden final: primer Abada 150 y último 2.215 de 5.841 Items, 610 Abada. Estos números describen el orden propuesto; hasta el despliegue el proceso productivo conserva su versión anterior. Gate final pendiente sobre el commit de registro, con los mismos bytes ejecutables.

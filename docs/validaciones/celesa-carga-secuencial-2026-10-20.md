# Carga secuencial Celesa · 20 de octubre de 2026

Solicitud: completar una editorial a la vez. Orden vigente: Periférica → Acantilado → Impedimenta → Seix Barral.

## Comprobación inicial · 00:13 Colombia

El worker procesa una ficha por vez por fecha de creación. Las asociaciones de las cuatro editoriales están habilitadas. Se recuperó el ISBN 9788418838828 de Periférica, anteriormente interrumpido, a pendiente para un nuevo intento. No se alteraron precios, disponibilidad ni datos curados.

| Editorial | Completos | Pendientes | En proceso | Errores |
|---|---:|---:|---:|---:|
| Periférica | 237 | 17 | 1 | 13 |
| Acantilado | 1 | 641 | 0 | 0 |
| Impedimenta | 1 | 358 | 0 | 0 |
| Seix Barral | 1 | 702 | 0 | 0 |

Los completos describen metadatos; no equivalen por sí solos a publicación y venta. Al finalizar cada editorial se debe contrastar la proyección y las condiciones comerciales en el flujo nativo. No se declara finalizada la carga.

Estado e incidencias detalladas en .production-integration/celesa-sequential/latest.json. Consulta reproducible: python3 .production-integration/celesa-sequential/status.py.

El documento Google original no permitía acceso en comprobaciones anteriores; este registro local conserva el avance hasta que se pueda actualizar el original.

## Siguiente fase autorizada: inventario local

Después de completar las cargas y registrar el informe de rendimiento, implementar carga de inventario local con precios COP. Un mismo libro tendrá variantes local y Celesa; local se ofrecerá como principal si tiene existencias. Entrega local estimada: Bogotá 1 día hábil y resto de ciudades de Colombia 5 días hábiles. Celesa conserva 15 días hábiles. Sin ciudad elegida se deben mostrar los dos plazos locales.

Mantener precio, cantidad, reserva y plazo por variante durante compra y evitar sobreventa. Reutilizar el flujo nativo y metadatos por ISBN, sin duplicar libros. Proporcionar plantilla e instrucciones y validar coexistencia de variantes y agotamiento. El inventario local no heredará implícitamente el reemplazo de disponibilidad por archivo completo de Celesa. No se han proporcionado aún cantidades ni precios locales reales: no inventarlos ni publicarlos como existencias.

La medición final de rendimiento del catálogo se hará antes de desplegar esta funcionalidad, para conservar una comparación interpretable. Esta fase está pendiente de implementación y no se declara disponible todavía.

## Seguimiento · 01:17 Colombia

Periférica agotó su cola inicial: 254 metadatos completos y 14 incidencias. Se localizaron dos ausencias reales en las fichas consultadas: Europeana (9788410171947) tiene Publicación vacía; París Berlín Nueva York (9788418838392) no muestra páginas. Fuentes: https://www.editorialperiferica.com/libros/europeana/ y https://www.editorialperiferica.com/libros/paris-berlin-nueva-york/. No se aprobaron datos inventados.

Se identificó una incidencia corregible: Celesa escribió «UNA BELLEZA INSOPOTABLE». La ficha oficial «Una belleza insoportable» verifica exactamente 9788410171558, con páginas y fecha. Se corrigió únicamente el título de búsqueda del pendiente, preservando el CSV original en source_metadata, y se envió a un reintento por el único worker activo. Fuente: https://www.editorialperiferica.com/libros/una-belleza-insoportable/.

Acantilado ya inició su procesamiento automático. Impedimenta y Seix Barral siguen pendientes. Sin ejecuciones concurrentes añadidas.

### Publicación y rendimiento: hallazgo a vigilar

La consulta pública de Medusa a las 06:15:31 UTC encontró solo 1 de los 254 metadatos completos de Periférica listo con precio COP. No se confunde extracción completa con publicación. En una comprobación administrativa, 9788418838750 existe habilitado en Akeneo pero aún no existe como producto en Medusa. El libro de prueba 9788410171770 sigue publicado y listo, con precio COP y plazo 15 días.

Los logs de onix-sync muestran una pasada de catálogo completo de 2.170 productos todavía activa: 1.100 procesados a las 06:15 UTC. La pasada anterior agrupó 1.258 peticiones y reportó 2.083 productos con 1 fallo; hay además aviso de exceso de logs. Esto acredita demora de propagación y trabajo de sincronización de catálogo completo, sin demostrar por sí solo degradación en los tiempos de navegación. No se reinició ni se lanzó otra sincronización completa que compita con la actual. Se debe revisar nuevamente la publicación al terminar la pasada y después de que ERPNext alcance las nuevas fichas.

Evidencia: .production-integration/celesa-sequential/periferica-public-validation.json, periferica-errors.json, periferica-isbn-search.json y performance/extraction-runs-20261020-0620.json (309 intentos archivados para análisis de tiempos). La carga y su validación final siguen abiertas. El informe comparativo de rendimiento y la implementación de inventario local se harán después, conforme al orden autorizado.

## Seguimiento · 02:16 Colombia

La corrección del título de «Una belleza insoportable» terminó correctamente: Periférica alcanza 255 metadatos completos y conserva 13 incidencias, sin pendientes ni extracciones activas de esa editorial. Acantilado continúa con una sola ejecución: 61 completos, 36 errores, 1 en proceso y 544 pendientes al consultar; las editoriales siguientes siguen en cola. No se reintentaron indiscriminadamente las ausencias de datos bibliográficos.

La validación pública a las 07:15:42 UTC sigue encontrando solo 1 producto de Periférica listo en Medusa. Una pasada posterior de onix-sync está activa: 1.330 autores procesados a las 07:13 UTC, antes de pasar a productos. La sincronización sigue avanzando, pero la editorial todavía no se considera publicada por completo. No se inició un segundo trabajador ni se reinició la pasada. La comprobación de las incidencias de Acantilado se conserva en .production-integration/celesa-sequential/acantilado-errors.json.

El siguiente seguimiento debe comprobar que los productos de Periférica llegan a Medusa después de terminar la pasada Akeneo y el ciclo de ERPNext; no confundir presencia habilitada en Akeneo con publicación. Continúa pendiente la validación de todas las editoriales, la medición final y el informe de rendimiento, y posteriormente inventario local.

## Seguimiento · 03:13 Colombia

Avance normal del extractor único: Acantilado alcanza 105 completos, 54 incidencias, 1 en proceso y 482 pendientes. Periférica conserva 255 completos y 13 incidencias. Impedimenta y Seix Barral esperan turno. No hay interrupciones que recuperar.

La consulta pública de Periférica sigue mostrando 1 producto listo. El catálogo administrativo Medusa contiene 1.695 productos; sus fichas consultadas de Seix Barral se reconciliaron a las 07:05 UTC y permanecen en borrador por datos editoriales incompletos, que es el comportamiento esperado mientras no se extraigan. Esto confirma actividad reciente del flujo, pero no confirma aún la publicación de las nuevas fichas de Periférica.

onix-sync completó otra pasada a las 08:07 UTC: 2.240 productos y 1 fallo, agrupando 1.049 solicitudes; ya inició la siguiente pasada, con 200/1.408 autores procesados a las 08:12 UTC. No se forzó otra pasada ni se modificó el rendimiento. Conservar estos volúmenes y demoras para el informe comparativo final; la publicación en Medusa continúa como validación pendiente.

## Seguimiento · 04:16 Colombia

Acantilado continúa avanzando con una sola ejecución: 141 metadatos completos, 88 incidencias, 1 extracción activa y 412 pendientes. Periférica se mantiene en 255 completos y 13 incidencias; no hay interrupciones que recuperar. Las dos editoriales siguientes siguen en espera.

Medusa público sigue mostrando solo 1 libro de Periférica listo a las 09:15:43 UTC. La pasada actual de onix-sync llegó a 1.400/2.334 productos a las 09:14 UTC. Se verificó en ERPNext que existen 3.626 artículos ecommerce habilitados; el orden nativo actual comienza por artículos de Seix Barral. La inspección de procesos de la base de datos no mostró consultas esperando bloqueos. No se afirma aún la causa del retraso de publicación; conservar la comprobación posterior de todos los snapshots y sus productos.

No se reiniciaron servicios, no se crearon trabajadores paralelos y no se modificó la política de publicación. La solicitud sigue activa, incluidas la validación en tienda, el informe final y luego inventario local.

## Seguimiento · 05:15 Colombia

Acantilado alcanza 177 completos, 116 incidencias, 1 extracción activa y 348 pendientes. Periférica permanece en 255 completos y 13 incidencias, con una sola ficha pública lista en la comprobación de las 10:14:42 UTC. Impedimenta y Seix Barral siguen esperando el extractor.

Se confirmó actividad del puente nativo ERPNext → Medusa: 30 solicitudes recientes a /admin/erpnext/snapshot devolvieron HTTP 200, con mediana 7.669,5 ms por solicitud. No es evidencia de un puente detenido; sí explica que una reconciliación secuencial de todo el catálogo puede tardar horas. Una extrapolación lineal de 3.626 solicitudes a esa mediana sería unas 7,7 horas, únicamente orientativa y sin contar lectura ERP, Directus u otras tareas. No equivale a un ciclo completo medido ni a un tiempo de carga de página.

Se conservaron timestamps, estados y duraciones, sin credenciales, en performance/snapshot-http-20261020-1015.json para el informe final. No se alteró la concurrencia ni se dispararon nuevas pasadas. La pasada onix-sync actual terminó de procesar 1.463 autores a las 10:12 UTC y 27 colecciones a las 10:13 UTC; sigue ejecutándose la propagación de productos.

## Seguimiento · 06:19 Colombia

Acantilado sigue avanzando: 214 completos, 150 incidencias, 1 en proceso y 277 pendientes en la primera lectura de este seguimiento. Se clasificaron las incidencias: 135 por fecha ausente, 2 por páginas y fecha, 8 por autor, 1 por autor/páginas/fecha, 3 por autor/fecha y 1 por HTTP 503 transitorio al importar una portada. Se envió este último a un único reintento, preservando la cola secuencial y sin reintentar en bucle las ausencias bibliográficas. Evidencia completa en acantilado-issues-20261020-1119.json.

Periférica conserva 255 metadatos completos y 13 incidencias; la consulta pública de las 11:18:44 UTC continúa mostrando 1 producto listo. onix-sync inició otra pasada y alcanzó 300/1.530 autores a las 11:18 UTC. No se declara completada la publicación ni se desactiva el seguimiento. Se mantienen pendientes las fases posteriores de informe de rendimiento e inventario local.

## Seguimiento · 07:19 Colombia

Acantilado avanza con 249 completos, 181 incidencias, 1 en proceso y 211 pendientes en la lectura inicial. El reintento de 9788417346522 volvió a fallar al importar portada (HTTP 503); no se reencola indefinidamente y queda para diagnóstico específico. Se recuperó un nuevo fallo transitorio de portada, 9788417902445, con un único segundo intento. No se aprobaron fichas incompletas.

Periférica sigue con 255 metadatos completos y 13 incidencias; en la consulta pública de las 12:18:45 UTC continúa con 1 producto listo. La pasada onix-sync avanza por productos: 1.300/2.537 a las 12:17 UTC. Impedimenta y Seix Barral siguen pendientes del extractor. Continúa el seguimiento de las diferencias entre extracción, sincronización PIM y publicación, sin alterar concurrencia, precios o inventario.

## Seguimiento · 08:15 Colombia

Acantilado registra 282 completos, 208 incidencias, 1 en proceso y 151 pendientes en la primera consulta. Se reencoló para un único segundo intento el fallo HTTP 503 del ISBN 9788416011018. Los ISBN 9788417346522 y 9788417902445 volvieron a registrar HTTP 503 en su segundo intento y permanecen en revisión, sin bucles de reintento.

Aclaración del diagnóstico: el endpoint /files/import también importa retratos y logotipos, por lo que el mensaje HTTP 503 no prueba que falle la portada. Los dos libros tienen URLs de portada y retratos oficiales identificadas; sus retratos incluyen caracteres especiales en la ruta. Esto es una pista pendiente de comprobar, no una causa confirmada ni motivo para eliminar los retratos o aprobar fichas incompletas.

Periférica sigue en 255 completos y 13 incidencias, con 1 producto público listo a las 13:14:18 UTC. onix-sync continúa otra pasada, con 1.100/1.592 autores a las 13:13 UTC. No se finaliza la tarea ni se implementa inventario local antes del cierre y medición de las cargas actuales.

## Seguimiento · 09:17 Colombia

Acantilado registra 326 completos, 232 incidencias, 1 extracción activa y 83 pendientes. Se recuperó una nueva incidencia HTTP 503, ISBN 9788418370182, para un único segundo intento; no se repiten nuevamente los recursos que ya fallaron dos veces. No hay extracciones paralelas ni interrupciones adicionales.

Periférica conserva 255 completos y 13 incidencias. La validación pública de las 14:16:46 UTC sigue encontrando 1 producto listo, por lo que la validación de publicación permanece abierta. El puente ERPNext continúa enviando snapshots: el último consultado a las 14:17:04 UTC respondió HTTP 200 en 7.736 ms. No se ha detenido ni se declara fallo por ausencia de logs de fin de ciclo. Las fases de informe final e inventario local permanecen pendientes según el orden autorizado.

## Seguimiento · 10:23 Colombia

Acantilado tiene 378 completos, 253 incidencias, 1 en proceso y 10 pendientes en la primera lectura; su primera pasada está cerca de terminar. No hay fallos transitorios con menos de dos intentos que recuperar en la revisión actual. Impedimenta y Seix Barral todavía esperan el extractor único.

Periférica se mantiene en 255 completos y 13 incidencias. La consulta pública de las 15:22:46 UTC sigue encontrando 1 producto listo, por lo que no se declara completa la publicación. Se comprobó directamente que la consulta de artículos del ciclo nativo ERPNext devuelve los 3.626 códigos habilitados, sin truncamiento a 20/100 registros; su orden comienza por Seix Barral y termina por Anagrama. Este control descarta truncamiento de esa consulta como explicación del retraso, sin atribuir una causa definitiva.

El seguimiento continúa abierto hasta validar la publicación, registrar mediciones e informe, y completar la implementación de inventario local en el orden solicitado.

## Seguimiento · 11:21 Colombia

Acantilado agotó su primera pasada: 386 metadatos completos y 256 incidencias. Impedimenta ya avanza con 51 completos, 8 incidencias, 1 activo y 299 pendientes en la primera lectura. La validación pública inicial de Acantilado encuentra solo 1 producto listo de 642; Periférica sigue con 1 listo de 268. No se declara completada la publicación.

Clasificación de incidencias Acantilado: 229 sin fecha, 3 sin páginas/fecha, 14 sin autores, 1 sin autores/páginas/fecha, 3 sin autores/fecha, 4 fallos HTTP 503 de recursos y 2 sin ficha de ISBN impreso. Evidencia: acantilado-issues-20261020-1621.json y acantilado-errors-full.json.

Se verificó una causa de extracción corregible: las fichas oficiales de Diálogos sobre música y teatro (9788417346010) y Ser amigo mío es funesto (9788416011360) usan «Autores» y «Traductores» en plural. El lector solo admitía singular. Se añadió normalización de esas dos etiquetas, preservando cada persona y el control de ISBN; prueba específica y suite completa: 69 pruebas correctas. Despliegue del worker iniciado, pendiente de confirmar antes de reintentar los libros afectados. No se usan fechas ni personas inventadas.

### Corrección desplegada y reintentos

Deployment Publisher-Enrichment c508ab39-a231-419a-9fe3-f8c78de9e53d confirmado SUCCESS. Configuración verificada: una réplica y overlapSeconds=0. Se enviaron los errores con ausencia de autores a un segundo intento controlado tras corregir las etiquetas plurales; las ausencias de otros campos seguirán pendientes si no se recuperan de la fuente. También se recupera la eventual interrupción de Impedimenta por el despliegue, sin extracciones simultáneas. Lista de ISBN y motivos anteriores en requeued-plural-fix.json. La primera pasada de Acantilado terminó, pero esta corrección y la publicación final siguen abiertas.

## Seguimiento · 12:28 Colombia

La corrección de etiquetas plurales permitió completar 5 fichas adicionales de Acantilado: 391 completos y 251 incidencias, sin cola activa de esa editorial. Impedimenta sigue avanzando: 107 completos, 17 incidencias y 235 pendientes en la consulta actual; se tomó la lectura entre ciclos y no había extracción activa en ese instante. No es evidencia de detención, pues hubo 13 completados desde la consulta de las 12:16.

Entre las incidencias de Impedimenta se identificó un error de consulta al intentar guardar un colaborador sin nombre, ISBN 9788416542260 (El petit jardiner). Los datos extraídos contienen un retrato y enlace pero name vacío. No se infiere un nombre a partir del archivo de imagen ni se aprueba la ficha; se conserva el detalle en impedimenta-errors-full.json para revisar la estructura de la fuente. Las demás incidencias son ISBN físico no localizado y datos esenciales ausentes. No hay nueva interrupción que recuperar.

La última comprobación pública, realizada a las 12:16 Colombia, mantiene Periférica con 1 producto listo; no se presenta ese dato como una nueva consulta de las 12:28. Permanecen pendientes la publicación completa, la medición/informe final y luego inventario local. Seguimiento activo.

## Seguimiento · 13:30 Colombia

Impedimenta avanza con 174 metadatos completos, 22 incidencias, 1 extracción activa y 162 pendientes. No hay nueva interrupción. Acantilado conserva 391 completos y 251 incidencias; Periférica, 255 y 13. Seix Barral sigue esperando el extractor.

La consulta pública de las 18:29:19 UTC mantiene solo 1 producto listo de Periférica. Para localizar el desfase se revisaron snapshots individuales en Medusa: el ISBN de Seix Barral 9788432249938 recibió actualización nativa a las 18:20 UTC con precio COP, disponibilidad Celesa, plazo 15 y tasa diaria 2026-10-20; el ISBN completo de Periférica 9788418838750 todavía no tiene inventory_item en Medusa. El retraso observado para ese libro está antes de su primera proyección de inventario, no se debe únicamente a que permanezca como producto borrador. No se atribuye todavía una causa definitiva ni se fuerza una escritura paralela de inventario.

El cambio diario del ejemplo ya corresponde al día 20; esta observación acredita actualización del snapshot, no una comprobación independiente de cotización de mercado. Se mantiene el cierre pendiente hasta verificar el catálogo en tienda, informe de rendimiento e inventario local según el orden autorizado.

## Seguimiento · 14:29 Colombia

Impedimenta alcanza 235 completos, 33 incidencias, 1 extracción activa y 90 pendientes. Continúa el avance secuencial y no hay interrupciones. Seix Barral sigue esperando; las cifras de Periférica (255/13) y Acantilado (391/251) se conservan.

La consulta pública de Periférica a las 19:28:19 UTC sigue con 1 producto listo: publicación aún no finalizada. Se archivó una nueva lectura del historial de intentos y sus tiempos en performance/extraction-runs-20261020-1930.json para el informe final, sin alterar las mediciones iniciales de navegación. No se implementa inventario local ni se declara cerrada la carga mientras falten las fases previas.

## Seguimiento · 15:33 Colombia

Impedimenta está cerca de agotar su primera pasada: 303 completos, 45 incidencias, 1 activo y 10 pendientes. Las incidencias actuales son 36 ISBN físicos no localizados, 2 sin fecha, 4 sin autores, 1 sin autores/fecha y 2 consultas inválidas a colaboradores, que requieren revisar nombres vacíos en la fuente. No hay interrupciones ni errores HTTP transitorios nuevos que justifiquen un reintento automático. Evidencia: impedimenta-issues-20261020-2033.json.

Periférica conserva 255/13 y Acantilado 391/251. La consulta pública de Periférica a las 20:32:22 UTC sigue mostrando 1 libro listo, por lo que la tarea sigue abierta. No se informa todavía que Impedimenta haya terminado y no se inicia una extracción concurrente de Seix Barral.

## Seguimiento · 16:30 Colombia

Impedimenta agotó su primera pasada: 313 completos y 46 incidencias. Detalle: 37 ISBN físicos no localizados, 2 sin fecha, 4 sin autores, 1 sin autores/fecha y 2 consultas inválidas a colaboradores. No hay interrupciones ni fallos HTTP transitorios que reintentar en esa editorial. Seix Barral ya avanza con una sola extracción: 50 completos, 5 incidencias, 1 en proceso y 647 pendientes.

La validación pública de Impedimenta a las 21:28:53 UTC encuentra solo 1 producto listo de 359. Por tanto se informa fin de primera pasada, no publicación completa. Evidencia en impedimenta-public-validation.json; incidencias de ambas editoriales en los archivos *-issues-20261020-2130.json. Se mantiene el seguimiento de la publicación y las fases posteriores autorizadas.

## Seguimiento · 17:30 Colombia

Seix Barral continúa con el extractor único: 112 completos, 13 incidencias, 1 en proceso y 577 pendientes. Las incidencias son 5 sin autores y 8 sin ficha física de ISBN exacto localizada en el índice editorial; no se reintentan automáticamente ausencias bibliográficas. Periférica, Acantilado e Impedimenta mantienen sus cifras anteriores.

La consulta pública de Periférica a las 22:29:52 UTC sigue con 1 producto listo; la publicación aún debe validarse. Se inició una medición intermedia de navegación con el método y rutas de la referencia inicial, sin sobrescribirla y sin pruebas de estrés. Su archivo será performance/during-import-20261020-2230.json; sigue siendo una medición DURANTE la carga, no la medición final ni una prueba causal. Pendientes medición final, informe e inventario local después de completar la fase actual.

## Seguimiento · 18:30 Colombia

Seix Barral avanza con 173 completos, 19 incidencias, 1 extracción activa y 510 pendientes. No hay interrupciones nuevas; las tres editoriales previas mantienen sus cifras. La consulta pública de Periférica de las 23:29:22 UTC sigue mostrando 1 producto listo.

Ante la demora persistente se contrastó el bucle realmente desplegado en /opt/libreria/commerce_bridge.py: coincide con la consulta nativa de todos los artículos habilitados, sin límite explícito ni paginación truncada. Primero asegura la identidad en Directus y después envía cada snapshot a Medusa, de manera secuencial. No se reinició el ciclo para no perder su progreso; no se implementan cambios de rendimiento fuera del informe solicitado. Continúan pendientes la publicación completa y el diagnóstico final de su demora, además de las fases posteriores.

La medición intermedia de navegación terminó correctamente: las 15 muestras después del calentamiento devolvieron HTTP 200. Medianas de tiempo total del HTML: inicio 0,820 s; catálogo 0,689 s; búsqueda 0,786 s; editoriales 0,291 s; ficha de Cosamala 1,561 s. Son tiempos HTTP desde el mismo equipo, no renderizado/LCP ni comparación final; conservar sus limitaciones en el informe.

## Seguimiento · 19:36 Colombia (20 de octubre)

Seix Barral avanza: 245 completos, 26 incidencias, 1 en proceso y 431 pendientes. Las incidencias actuales son 10 sin autores, 13 sin ficha física de ISBN exacto localizada y 3 sin sinopsis. No hay interrupciones ni errores transitorios que justifiquen nuevos reintentos automáticos. Las tres editoriales previas mantienen sus cifras.

La nueva validación pública está tardando más que en consultas anteriores; todavía no ha generado un resultado nuevo y no se presenta la lectura previa como actual. Se añadió un tiempo máximo de 60 segundos por petición al verificador local para las siguientes ejecuciones; no se cambió el comportamiento de la aplicación ni la concurrencia del extractor. La sesión de la consulta iniciada sin ese límite es 58486, pendiente de recoger o detener si no termina. No se declara caída de la tienda ni finalización de la publicación por esta demora. Se conservan las fases posteriores pendientes.

## Seguimiento · 20:34 Colombia (20 de octubre)

Seix Barral continúa con 309 completos, 28 incidencias, 1 extracción activa y 365 pendientes. No hay interrupciones que recuperar. La consulta de publicación de la sesión 58486 terminó correctamente a las 00:37:24 UTC (19:37 Colombia), confirmando todavía 1 producto listo de Periférica; se recogió su resultado ahora, sin presentarlo como medición recién realizada a las 20:34. No quedó un proceso de validación pendiente de esa sesión.

Se mantienen las cifras de las tres editoriales previas y la validación final abierta. La extracción sigue avanzando normalmente; el seguimiento permanece activo para las fases de publicación, rendimiento e inventario local en el orden autorizado.

## Seguimiento · 21:38 Colombia (20 de octubre)

Seix Barral alcanza 378 completos, 32 incidencias y 293 pendientes; se consultó entre ciclos, sin extracción activa en ese instante. Hay avance de 26 completos desde la consulta del usuario de las 21:14 y no se interpreta la lectura entre ciclos como detención. No hay interrupciones que recuperar. No se repitió una validación pública completa tan cerca de la comprobación del usuario de las 21:14, que seguía encontrando 1 producto de Periférica listo.

Se preparó el borrador del informe solicitado en docs/validaciones/informe-rendimiento-carga-editoriales-2026-10-20.md con metodología, referencias HTTP durante la importación, tiempos parciales de extracción y snapshots y opciones priorizadas por impacto/esfuerzo/riesgo/validación. Está expresamente marcado INCOMPLETO: faltan cierre de carga/publicación, medición final, navegador y métricas de infraestructura. No se presenta como informe final ni se implementaron optimizaciones. La funcionalidad de inventario local sigue después de las fases previas.

## Seguimiento · 22:35 Colombia (20 de octubre)

Seix Barral alcanza 435 completos, 42 incidencias, 1 extracción activa y 225 pendientes. Incidencias: 19 sin autores, 19 sin ficha física localizada para el ISBN y 4 sin sinopsis. No hay interrupciones ni fallos HTTP transitorios que recuperar; no se reintentan indefinidamente las ausencias de datos.

La validación pública de Periférica a las 03:34:26 UTC conserva 1 producto listo. El proceso de extracción sigue avanzando, pero la demora de publicación permanece sin resolver y no se declara finalizada la tarea. Se conservaron nuevas evidencias en seix-barral-issues-20261021-0335.json y status-20261021-0335.json. El informe de rendimiento permanece como borrador, sin medición final ni nuevas funcionalidades de inventario local todavía.

## Seguimiento · 23:43 Colombia (20 de octubre)

Seix Barral registra 507 completos, 48 incidencias y 148 pendientes en una consulta entre ciclos. Sigue avanzando; no hay interrupciones que recuperar. Incidencias: 23 sin autores, 21 sin ficha física para el ISBN exacto y 4 sin sinopsis. Las otras editoriales conservan sus cifras; no se aprueban ni reintentan indiscriminadamente ausencias de datos.

Periférica permanece con 1 producto listo en la consulta pública de las 04:42:27 UTC. La demora de publicación continúa sin resolverse; no se declara finalizada la carga. Se conserva el informe de rendimiento en borrador, con la medición final y el inventario local aún pendientes. Evidencia de esta lectura en status-20261021-0443.json y seix-barral-issues-20261021-0443.json.

## Seguimiento · 00:44 Colombia (21 de octubre)

Seix Barral alcanza 574 completos, 54 incidencias, 1 activo y 74 pendientes. Sigue avanzando sin interrupciones: 25 incidencias sin autores, 25 sin ficha física de ISBN exacto y 4 sin sinopsis. No se fuerza aprobación ni se reinician extracciones sin causa transitoria. Las tres editoriales anteriores mantienen sus cifras.

Periférica sigue con 1 producto listo en la consulta pública de las 05:43:56 UTC. La extracción está próxima a agotar su primera pasada, pero siguen abiertas la propagación y publicación del catálogo y la revisión de incidencias; por tanto no se ejecuta ni presenta todavía una medición final tras la carga. El informe permanece en borrador y el inventario local se implementará después de esas fases.

## Seguimiento · 01:48 Colombia (21 de octubre): primera pasada terminada

Las cuatro editoriales agotaron su primera pasada y no quedan pendientes ni extracciones activas: Periférica 255 completos / 13 incidencias; Acantilado 391 / 251; Impedimenta 313 / 46; Seix Barral 646 / 57. Total de estas cuatro: 1.605 metadatos completos y 367 incidencias sobre 1.972 ISBN. Esto no significa publicación completa ni aprobación de las incidencias.

Periférica todavía tiene solo 1 producto listo en la consulta pública de las 06:46:57 UTC. Se contrastaron dos artículos directamente en ERPNext: los ISBN 9788418838750 y 9788432249938 tienen identidad correcta, ecommerce habilitado, modo bajo demanda y disabled=0. Esa comprobación descarta deshabilitación o ISBN comercial incorrecto para el ejemplo faltante. La demora de proyección a Medusa permanece abierta.

Se archivaron historial y errores en performance/extraction-runs-first-pass-complete.json e issues-first-pass-complete.json para cerrar los tiempos de primera pasada y revisar las incidencias. No se etiqueta ninguna medición como después de la carga completa mientras la publicación no esté verificada. El informe y la funcionalidad local siguen pendientes de las fases previas; seguimiento activo.

## Diagnóstico de propagación · 03:45 Colombia (21 de octubre)

Se comparó el conjunto completo de 3.626 artículos ERP habilitados con 1.695 SKU de inventario Medusa. El primero que falta en el orden actual de ERP es la posición 137, ISBN 9788432212550; las posiciones 134–136 existen y las siguientes consultadas faltan. Evidencia reproducible: bridge-boundary.mjs y bridge-boundary.json. Este punto es una pista de diagnóstico; todavía no demuestra que el artículo produzca una excepción ni que el bucle se detenga ahí.

El artículo tiene ISBN correcto, ecommerce habilitado, modo bajo demanda, PVP EUR 16,35, costes confirmados y plazo 15. Directus devuelve una sola ficha publicada para ese ISBN. Se descartan en ese ejemplo deshabilitación, identidad duplicada y ausencia de datos comerciales básicos.

La ejecución de diagnóstico nativo por SSH (sesión 91432) no llegó al contenedor: ssh.railway.com:22 terminó por timeout. No se ejecutó el cálculo transaccional y no se observó un bloqueo SQL; no debe atribuirse esa espera a la base de datos. La segunda lectura de procesos por SSH, sesión 66788, está pendiente de recoger su resultado. Las APIs HTTP siguen accesibles y se puede continuar el diagnóstico por esa vía. No se modificaron precios, disponibilidad ni concurrencia.

No quedan pendientes de extracción, pero la publicación completa sigue abierta; no se finaliza el informe ni se inicia inventario local antes de cerrar las fases previas.

La segunda sesión SSH 66788 también terminó con timeout de conexión al puerto 22, antes de ejecutar la consulta. No quedó diagnóstico remoto activo ni se obtuvo evidencia de bloqueo de base de datos.

## Recuperación del puente · 04:46 Colombia (21 de octubre)

La comparación de las 09:44:19 UTC mantiene exactamente 1.695 SKU y el primer ausente en posición 137, 9788432212550. Tras contrastar que no había avance en ese punto, se solicitó un reinicio de recuperación de ERPNext usando su versión actual, sin cargar código ni modificar existencias o precios.

Despliegue activo previo confirmado: c92f64c5-e6b1-4a89-a8aa-88db8ea0bbfb, SUCCESS. Esta versión difiere de la mencionada en las primeras fases; se registra como factor de despliegue para el informe, sin atribuir su origen a esta tarea. El reinicio conservó esa versión. Los logs confirman parada de commerce a las 09:45:19 UTC y nuevo arranque a las 09:45:51 UTC, RUNNING a las 09:45:52. /api/method/ping respondió pong tras el arranque. No se comprobó todavía avance más allá de la posición 137: la siguiente ejecución debe volver a correr bridge-boundary.mjs, contrastar stocks y publicación y revisar errores si el límite persiste.

La llamada CLI de reinicio (sesión 52727) sigue pendiente de devolver salida aunque el proceso ya arrancó y HTTP responde; recogerla en el siguiente seguimiento, sin solicitar otro reinicio. Puede existir una espera hasta caducar el bloqueo Redis del proceso anterior; es una posibilidad a verificar y no un resultado confirmado. No se declara resuelta la publicación ni se inicia inventario local antes de su validación.

## Seguimiento · 05:45 Colombia (21 de octubre): bloqueo externo de despliegue

El reinicio anterior terminó con código 0, pero bridge-boundary.json a las 10:42:48 UTC conserva 1.695 SKU y la posición 137 ausente. No se confirmó recuperación.

La lectura correcta de logs JSON estructurados (campo status, no solo búsqueda textual de message) sí muestra errores del puente: LockError tras el reinicio hasta las 09:53 UTC y luego LockNotOwnedError a las 10:09, 10:24 y 10:40 UTC. El bloqueo de 900 segundos caduca y su error al salir puede ocultar una excepción original. Esta es una causa de diagnóstico confirmada; no se afirma todavía cuál es el error original del ISBN faltante.

Se preparó un cambio mínimo de observabilidad en integraciones/erpnext/scripts/commerce_bridge.py y su espejo integraciones/erpnext/scripts/commerce_bridge.py: registrar error original con ISBN y progreso, repropagando la excepción y conservando la política comercial, concurrencia y criterio de parada. Se verificó sintaxis y que el único archivo de contenido distinto dentro del contexto de despliegue es scripts/commerce_bridge.py. Todos los archivos del contexto eran anteriores al despliegue activo c92f64c5-e6b1-4a89-a8aa-88db8ea0bbfb antes de este cambio. Evidencia de hashes: erp-source-before-diagnostics.json.

El intento de desplegar solo ese diagnóstico fue rechazado por Railway: «Deploys have been paused temporarily». La página oficial https://status.railway.com/ confirma una incidencia mayor: dashboard y API no disponibles y builds pausados en todas las regiones, identificada a las 09:28 UTC del 21 de octubre, iniciada en investigación a las 07:24 UTC. No fue un rechazo de aprobación de Codex ni un error de compilación de esta corrección. No se ha desplegado el cambio de diagnóstico.

Siguiente paso: comprobar resolución en la página oficial antes de reintentar el despliegue mínimo de erpnext-production; confirmar contexto y hashes si hubo cambios adicionales, verificar SUCCESS, y consultar status=commerce_item_error o commerce_progress en los logs estructurados. Identificar y corregir el error original sin aprobar fichas incompletas, después validar publicación. No repetir reinicios ni intentar eludir la pausa global de builds. El informe continúa como borrador y el inventario local sigue pendiente de sus fases previas. El seguimiento permanece activo.

## Seguimiento · 06:48 Colombia (21 de octubre)

La página oficial de Railway (https://status.railway.com/, actualización 11:33 UTC) informa que su API volvió, pero los builds siguen pausados y algunas funciones continúan indisponibles. No se reintenta el despliegue diagnóstico mientras la pausa siga declarada. No se reinician servicios adicionales.

Se avanzó trabajo independiente del despliegue: se consolidaron los 1.999 intentos de la primera pasada y se añadieron al borrador del informe. Medianas de intentos completados: Periférica 39,47 s; Acantilado 41,67 s; Impedimenta 38,66 s; Seix Barral 36,49 s. La suma de intentos incluye fallos y reintentos y no equivale a libros únicos ni a tiempo total de publicación. Evidencia: performance/extraction-first-pass-summary.json. Las fechas de primer intento pueden incluir el libro individual de validación y no se usan como throughput neto de la cola.

Se mantienen 1.605 fichas completas y 367 incidencias de las cuatro editoriales. No se etiqueta el informe como final ni se inicia inventario local antes de resolver la publicación y guardar las mediciones finales. El seguimiento permanece activo.

## Recuperación por endpoint nativo · 07:50 Colombia (21 de octubre)

Railway mantiene los builds pausados (estado oficial sin resolución, última actualización 11:33 UTC), por lo que el diagnóstico de código sigue sin desplegar. Se continuó por las APIs existentes sin alterar reglas ni stock ERP.

Se validó y reproyectó un único snapshot real del primer ausente 9788432212550 mediante /admin/erpnext/snapshot. Antes se comprobó identidad literaria/nuevo, ecommerce habilitado, modo bajo demanda, costes confirmados, oferta Celesa disponible, precio diario aprobado y coincidente con la fórmula nativa, Bin de la bodega en cero y ausencia de reservas activas. Precio COP 67.956, referencia EUR 16,35, tasa 20/10, plazo 15. La respuesta nativa fue ready. Esto confirma que ese ISBN se puede reconciliar por el flujo normal, pero no identifica por sí solo la excepción original del trabajador.

La misma recuperación se probó en Periférica con ISBN 9788410171015, Nadar. El endpoint devolvió ready y se validó en la API pública a las 12:50:26 UTC: HTTP 200, producto visible, estado ready, precio COP 61.124 y plazo 15. No se crearon pedidos ni pagos.

Se inició una sola recuperación local secuencial de Periférica, exclusivamente para pendientes con extracción completed y con las mismas guardas de ERP. Si tiene existencias/reservas locales no cero, precio no confirmado o datos no válidos, se omite con error para revisión; no se inventa disponibilidad ni se cambia stock en ERP. El endpoint crea o reconcilia las identidades nativas sin duplicar productos; la aprobación editorial y condiciones comerciales siguen verificadas por el workflow existente. El estado se guarda por ISBN y se omiten los ya ready al reanudar.

IMPORTANTE SIGUIENTE SEGUIMIENTO: la sesión local de recuperación de Periférica 9944 está activa; recoger su salida con write_stdin antes de iniciar cualquier otro proceso. El registro vivo es recovery-periferica.json. Ya se vieron respuestas ready para 9788410171039 y 9788410171053. No lanzar dos recuperaciones ni otra editorial hasta terminar esta. Scripts: project-publisher.mjs y reconcile-boundary.mjs. Verificar luego los 255 candidatos en la API pública y clasificar errores/awaiting_sources; solo entonces seguir con Acantilado, Impedimenta y Seix Barral, una a la vez. El puente automático original sigue pendiente de diagnóstico/corrección cuando Railway permita despliegues.

Esta recuperación es una intervención operativa que debe figurar en el informe de rendimiento: no atribuir su velocidad a un cambio de rendimiento desplegado. Las mediciones finales siguen pendientes y el inventario local se mantiene después del cierre de carga e informe.

## Periférica validada en catálogo público · 08:49 Colombia (21 de octubre)

La recuperación local de Periférica terminó (sesión 9944, salida 0): 254 ready y 1 awaiting_sources por fallo transitorio «fetch failed». Ese único ISBN, 9788410171879, se reintentó de forma controlada (sesión 96073, salida 0), conservando las validaciones ERP, y terminó ready. recovery-periferica.json registra ahora 255 ready, sin errores ni awaiting_sources.

La validación pública de las 13:49:19 UTC confirma 255 productos de Periférica visibles y ready con precio COP; completed_not_ready está vacío. Las 13 incidencias editoriales originales siguen en revisión y no se publicaron por omitir campos. No se confunde haber publicado los 255 metadatos completos con haber aprobado los 268 ISBN del archivo.

Tras terminar y validar Periférica se inició una sola recuperación secuencial de Acantilado para sus 391 candidatos completos: sesión activa 51658, mediante project-publisher.mjs 'ACANTILADO -' --apply --limit 500. SIGUIENTE SEGUIMIENTO: recoger esa sesión y leer recovery-acantilado.json; no iniciar otra recuperación hasta que termine. Clasificar errores/awaiting_sources, reintentar solo transitorios y validar públicamente Acantilado con verify-periferica.mjs 'ACANTILADO -'. Después seguir Impedimenta y Seix Barral en ese orden.

La pausa global de builds Railway continúa según estado oficial de las 11:33 UTC; el diagnóstico del puente automático sigue preparado pero no desplegado. Se mantiene pendiente su corrección persistente, el informe final y la implementación de inventario local.


## Seguimiento · 10:00 Colombia (21 de octubre)

Acantilado continúa en la sesión única 51658: checkpoint de esta revisión con 359 ISBN procesados, 355 ready y 4 awaiting_sources por «fetch failed» (9788416011131, 9788418370526, 9788419958532 y 9788496834750); quedan 32 candidatos de la primera pasada. No se inicia Impedimenta mientras esta recuperación siga activa. Al terminar, reanudar el mismo script para reintentar únicamente los no ready y validar los 391 candidatos públicamente antes de cambiar editorial. La corrección persistente del puente automático permanece pendiente.

Se guardó medición real de Chrome aislado durante esta recuperación, sin cambiar la tienda: performance/browser-during-recovery-20261021-1455.json. Cinco rutas en escritorio y viewport móvil emulado, todas HTTP 200. Es una observación por ruta, sin limitación artificial de red/CPU, y no constituye medición de campo ni referencia anterior a las cargas. La búsqueda por ISBN en una ejecución separada dio resultado visible en 70,17 ms escritorio y 53,61 ms móvil emulado; evidencia browser-during-recovery-search-20261021-1500.json. No hubo compra ni envío de formulario. Repetir el mismo método al cerrar la publicación.

Railway permitió obtener métricas CPU/memoria de backend y onix-sync para las últimas 24 horas, guardadas en performance/*-metrics-20261021-1500.json. No se extrapolan a base de datos, errores ni latencias no medidas. El informe sigue como borrador y el inventario local sigue pendiente de las fases previas. El seguimiento permanece activo.


## Acantilado validada · 10:53 Colombia (21 de octubre)

La sesión 51658 terminó correctamente: 391 candidatos procesados, 387 ready y cuatro awaiting_sources por fallos transitorios de conexión. El reintento controlado 34966 terminó con los cuatro ready; recovery-acantilado.json registra 391 ready, cero awaiting_sources y cero errores operativos.

Validación pública del 21/10 a las 15:53:07 UTC: 642 ISBN de origen, 391 con metadatos completos y 391 productos encontrados, ready y con precio COP positivo. completed_not_ready vacío. Evidencia preservada: acantilado-public-validated-391.json. Las 251 incidencias editoriales permanecen en revisión; no se aprobaron datos incompletos. Periférica y Acantilado suman 646 libros completos validados públicamente.

status.py volvió a consultar la fuente: no hay extracciones processing ni pendientes, y las cuatro editoriales mantienen 1.605 completed y 367 error. latest.json actualizado. Esto no equivale a publicación completa de todas las editoriales.

Tras esta validación se inició únicamente Impedimenta: sesión activa 42391, project-publisher.mjs IMPEDIMENTA --apply --limit 500, 313 candidatos completos. SIGUIENTE SEGUIMIENTO: recoger sesión 42391 y revisar recovery-impedimenta.json antes de cualquier otra recuperación. Reintentar solo fallos transitorios, validar públicamente los 313 candidatos y después iniciar Seix Barral. No iniciar otro proceso simultáneo. La reparación persistente del puente, mediciones e informe finales e inventario local siguen pendientes; automatización activa.


## Seguimiento · 11:55 Colombia (21 de octubre)

Impedimenta sigue activa en la sesión 42391. Checkpoint de esta revisión: 276 procesados, 259 ready, 6 awaiting_sources y 11 errores operativos. Once errores corresponden a HTTP 502/timeout consultando stock-locations, tres awaiting_sources a fetch failed y tres a discrepancias de fuentes. No iniciar Seix Barral hasta terminar y revisar esta pasada.

El diagnóstico de las tres discrepancias verificó que Directus conserva saltos de línea en los títulos y Akeneo los mismos títulos con espacios: ISBN 9788415979203, 9788415979357 y 9788415979531. Se preparó corrección mínima de título Directus condicionada a igualdad exacta después de normalizar espacios; no altera palabras, precio, stock ni aprobación. Evidencia impedimenta-source-diagnostics.json; comprobar finalización de sesión de corrección 32977 y archivo impedimenta-title-whitespace-corrections.json. Después de terminar 42391, reanudar project-publisher para los no ready (fallos transitorios y esas tres fichas), verificar catálogo público completo y solo entonces continuar Seix Barral.

El informe y el inventario local continúan pendientes; no se declara finalización. Mantener una recuperación activa y seguimiento habilitado.


## Recuperación de Impedimenta · 12:52 Colombia (21 de octubre)

La primera pasada 42391 terminó con 296 ready, seis awaiting_sources y once errores transitorios (502/timeout), sobre 313 candidatos. Se inició reintento único 64484 de los 17 casos no ready. Las tres discrepancias de título ya terminaron ready tras la corrección de espacios de la revisión anterior, y los tres fetch failed también se recuperaron. Checkpoint de esta revisión: 304 ready y nueve errores de la pasada anterior aún por reintentar; la sesión 64484 sigue activa. No iniciar otro proceso hasta recoger su finalización.

Se corrigió además el parser de Impedimenta para convertir los saltos de línea del encabezado a espacios, manteniendo los saltos editoriales en la sinopsis. Nueva prueba de regresión con título separado por <br>. Ocho pruebas de Impedimenta y suite completa de 70 pruebas pasaron usando /private/tmp/asteroide-venv/bin/python. El Python del sistema carece de pypdf; se usó el entorno existente completo sin omitir pruebas. Este ajuste de código está validado localmente, NO desplegado. No es un cambio de rendimiento. La recuperación en curso usa las correcciones de datos ya aplicadas.

SIGUIENTE SEGUIMIENTO: sesión 64484 y recovery-impedimenta.json. Al tener los 313 ready, ejecutar verify-periferica.mjs IMPEDIMENTA y preservar su evidencia; después iniciar exclusivamente Seix Barral. Pendientes reparación persistente del puente, cierre de rendimiento e inventario local. Seguimiento activo.


## Impedimenta validada · 13:58 Colombia (21 de octubre)

La recuperación 64484 terminó con salida 0: los 17 casos pendientes se recuperaron y el checkpoint final contiene 313 ready, cero awaiting_sources y cero errores operativos. Incluye las tres fichas cuyo título difería exclusivamente por saltos de línea; las correcciones de datos 32977 finalizaron correctamente y están documentadas en impedimenta-title-whitespace-corrections.json. El ajuste preventivo del parser tiene 70 pruebas locales satisfactorias y sigue pendiente de despliegue.

La validación pública a las 18:58:35 UTC confirmó 313 productos encontrados, ready y con precio COP positivo, completed_not_ready vacío, sobre 359 ISBN de origen. Las 46 incidencias editoriales no se aprobaron ni publicaron con datos incompletos. Evidencia preservada impedimenta-public-validated-313.json. Periférica, Acantilado e Impedimenta suman 959 libros completos validados en la API pública.

status.py volvió a comprobar extracción: processing y next vacíos; latest.json conserva 1.605 completed y 367 error en las cuatro editoriales. Tras terminar Impedimenta se inició una sola recuperación de SEIX BARRAL, 646 candidatos completos, sesión activa 42653, project-publisher.mjs 'SEIX BARRAL' --apply --limit 703. SIGUIENTE SEGUIMIENTO: recoger 42653 antes de iniciar cualquier otra recuperación, revisar recovery-seix-barral.json, recuperar solo incidencias transitorias y validar todos los candidatos públicamente. Conservar evidencia de tiempos y no iniciar inventario local antes de guardar la comparación y el informe de rendimiento finales. La reparación persistente del puente sigue pendiente. Automatización activa; alcance global aún incompleto.


## Seguimiento Seix Barral · 15:02 Colombia (21 de octubre)

La sesión única 42653 sigue activa. Checkpoint de esta revisión: 246 candidatos procesados, 241 ready y cinco errores operativos (cuatro respuestas 409 de conflicto/idempotencia y un timeout). Los ISBN afectados son 9788432232916, 9788432232954, 9788432232978, 9788432232985 y 9788432233050. No se presume que un timeout impida haber aplicado parte de la operación; al terminar la pasada deben revisarse y reconciliarse por el endpoint nativo idempotente, comprobando el estado existente y sin crear productos manualmente.

No se lanzó una segunda recuperación ni se cambiaron precios, cantidades o reglas de publicación. El origen del 409 requiere revisión si persiste tras el reintento; no se atribuye sin evidencia a un proceso concreto. Se mantienen 646 candidatos completos y 57 incidencias editoriales de Seix Barral. La publicación total y mediciones finales siguen pendientes.

SIGUIENTE SEGUIMIENTO: recoger sesión 42653 y recovery-seix-barral.json antes de otra recuperación; reintentar de forma controlada solo casos no ready al finalizar, validar catálogo público completo. Mantener seguimiento activo para informe e inventario local y reparación persistente del puente.


## Seguimiento · 15:57 Colombia (21 de octubre)

Seix Barral continúa en la única sesión 42653: 473 de 646 candidatos procesados, 466 ready y siete errores operativos (cuatro 409 y tres timeout). Los dos nuevos timeout son 9788432233074 y 9788432233081; el resto consta en la revisión anterior. Los siguientes ISBN continúan pasando a ready, por lo que no se detiene ni reinicia la pasada. No hay otra recuperación activa. Recoger 42653 antes de iniciar reintentos y comprobar los estados existentes para evitar duplicados.

La consulta de https://status.railway.com/ muestra como última actualización 20:35 UTC: validación de builds Enterprise y reapertura por etapas pendiente (Enterprise, Pro, Hobby, Free/Trial). No se informa de recuperación completa; no se reintentan despliegues mientras siga la restricción correspondiente. Esto mantiene pendientes el diagnóstico persistente del puente y despliegue del ajuste de títulos del parser. No se atribuyen sin evidencia los errores de aplicación a esa incidencia del plano de control.

Continúan pendientes validación pública de toda Seix Barral, comparación de rendimiento final, informe e inventario local. Mantener seguimiento activo.


## Reintentos de Seix Barral · 17:02 Colombia (21 de octubre)

La sesión 42653 terminó correctamente su primera pasada de 646 candidatos: 639 ready y siete errores operativos (409/timeout), sin awaiting_sources. Se inició únicamente la recuperación 34813 de los siete no ready mediante el mismo endpoint nativo. El primer afectado, 9788432232916, ya respondió ready en el reintento. No se lanzan otras recuperaciones ni mediciones finales hasta confirmar su cierre y validar públicamente todos los libros completos.

status.py confirmó nuevamente processing y next vacíos; latest.json actualizado. Las 57 incidencias editoriales originales de Seix Barral siguen separadas de estos siete fallos operativos.

SIGUIENTE SEGUIMIENTO: recoger sesión 34813 y recovery-seix-barral.json; con 646 ready ejecutar verify-periferica.mjs 'SEIX BARRAL', preservar evidencia y medir después measure-performance.py after-import y browser-performance.mjs con fase final única. No sobrescribir during-import ni mediciones iniciales. Cerrar informe antes de introducir inventario local. Reparación persistente del puente y despliegue del ajuste del parser aún pendientes. Seguimiento activo.


## Seix Barral validada · 17:57 Colombia (21 de octubre)

El reintento 34813 terminó con salida 0: siete casos recuperados y checkpoint final 646 ready, sin awaiting_sources ni errores operativos. Validación pública a las 22:57:12 UTC: 703 ISBN de origen, 646 completed y 646 productos encontrados, ready y con precio COP positivo; completed_not_ready vacío. Evidencia seix-barral-public-validated-646.json. Las 57 incidencias editoriales siguen sin aprobar.

Las cuatro editoriales suman 1.605 fichas completas validadas públicamente (255 Periférica, 391 Acantilado, 313 Impedimenta y 646 Seix Barral) y 367 incidencias de metadatos conservadas para revisión. status.py confirma que no hay extracciones activas ni pendientes. No se considera completo todo el archivo ni resuelto el puente automático por haber recuperado la publicación operativamente.

Se iniciaron mediciones finales antes de introducir inventario local: sesión HTTP 8302, measure-performance.py after-import, y sesión Chrome 24708, browser-performance.mjs after-import-20261021-2257. IMPORTANTE: estas dos mediciones arrancaron concurrentemente; declararlo como factor de carga y repetir la comparación HTTP con un nombre nuevo después de terminar Chrome para conservar una muestra sin esa concurrencia. No sobrescribir la primera referencia during-import.json ni el primer after-import.json. Recoger ambas sesiones, consolidar cifras y límites en el informe, métricas de infraestructura disponibles y tiempos de recuperación; luego implementar inventario local. Aún pendientes reparación persistente del puente, despliegue del ajuste del parser, validación funcional final en tienda, informe e inventario local. Seguimiento activo.


## Informe de rendimiento consolidado · 19:05 Colombia (21 de octubre)

Sesiones 8302 (HTTP final) y 24708 (Chrome escritorio/móvil emulado) terminaron correctamente. Se repitió HTTP sin concurrencia de Chrome en sesión 66790, también salida 0, guardando after-import-isolated-20261022.json y conservando after-import.json y during-import.json originales. Todas las muestras HTTP finales respondieron 200. La ficha varió de 5,574 s en primera medición a 0,809 s en repetición aislada; no se atribuye causalidad al volumen importado. Chrome final observó LCP de ficha 10.628/8.376 ms con TTFB 9.571/7.314 ms, una muestra por escritorio/móvil emulado. Recursos de búsqueda, condiciones de caché/red, concurrencia y límites están declarados.

Se consolidó docs/validaciones/informe-rendimiento-carga-editoriales-2026-10-20.md con comparación, evidencia, tiempos de recuperación y metadatos→ready, tasas por hora, reintentos, métricas disponibles CPU/memoria, ausencia de serie SQL/error completa y opciones priorizadas por impacto, esfuerzo, riesgo, coste y validación. El borrador anterior quedó preservado en performance/report-draft-before-final.md. El informe distingue publicación recuperada de reparación persistente del puente y validación funcional de compra aún pendientes. No se implementaron optimizaciones de rendimiento.

Próximo trabajo: implementar inventario local, extendiendo infraestructura ERP y variantes existentes, con precios COP, plantilla, revisión por fila, idempotencia, stock seguro y días hábiles por destino. No se dispone de cantidades reales locales; no cargarlas en producción con valores inventados. Aún pendientes Google Doc si recupera acceso, reparación del puente/despliegues pendientes y validación funcional de tienda sin compras reales. Seguimiento activo; no declarar finalización global.


## Inicio inventario local · 20:07 Colombia (21 de octubre)

Tras guardar el informe y mediciones finales se revisó infraestructura existente: ERP ya tiene Item, Stock Reconciliation y separación por librería; el snapshot comercial actual representa una sola variante por identidad y no resuelve aún coexistencia local/importado. No reutilizar esa única variante para sobrescribir precio o stock Celesa.

Se inició implementación local, aún NO desplegada ni disponible en ERP: nuevo módulo integraciones/erpnext/bookstore_imports/bookstore_imports/local_inventory_parser.py con revisión pura CSV UTF-8/BOM, columnas isbn,cantidad,precio_cop, checksum ISBN, cantidad entera no negativa, precio COP positivo finito de máximo dos decimales, errores por fila y duplicados que invalidan ambas filas. Política explícita absolute_per_isbn_preserve_absent: cantidades absolutas por ISBN presente, sin borrar los ausentes. Sin consultas FX ni efectos de stock. Seis pruebas unitarias de formato, duplicados, cantidades, COP, BOM e idempotencia de vista previa pasaron en integraciones/erpnext/bookstore_imports/tests/test_local_inventory_parser.py.

Trabajo pendiente: DocType y archivo adjunto seguro, revisión persistida y confirmación con huella, reconciliación ERP nativa con bloqueo/idempotencia y precio COP local independiente; variante local por mismo producto con inventario separado y selección según stock; propagación, reservas/agotamiento, plazos por destino en ficha/bolsa/checkout, plantilla descargable y documentación; pruebas de integración y despliegue/verificación. El parser aislado NO equivale a la funcionalidad terminada. No se cargó ninguna existencia ficticia en producción. Continúan pendientes reparación persistente del puente, ajuste del parser editorial y Google Doc si recupera acceso. Seguimiento activo.


## Inventario local: flujo ERP preparado · 21:08 Colombia (21 de octubre)

Se añadieron fuentes locales, todavía NO desplegadas: DocType Local Inventory Import en setup.py (empresa, bodega, adjunto, revisión, huella, conciliación); local_inventory.py con autorización de rol y documento, lectura exclusiva de adjunto ligado a esa carga, vista previa de artículos existentes por ISBN y rechazo de libros usados/desactivados, reservas activas y costos de valoración ausentes. El precio de venta COP no se usa como costo de inventario. Aplicación diseñada como una transacción ERP con bloqueo de fila de importación y bodega, Stock Reconciliation nativo y precio local guardado en campos independientes de la oferta Celesa. Repetir una carga importada devuelve la misma conciliación; cambiar archivo/bodega/stock exige revisar otra vez. Ninguna fila ausente borra existencias.

Se preparó local_inventory_form.js con descarga de plantilla, tabla de errores por fila y acciones Revisar/Aplicar; sus valores se escapan antes de mostrarse. Se validó sintaxis Python mediante AST, JavaScript con node --check y seis pruebas del parser satisfactorias. py_compile inicialmente no pudo escribir caché Python fuera del sandbox; AST permitió verificar sintaxis sin esa escritura. Esto NO acredita integración real ERP ni reserva concurrente, todavía pendientes. No se ejecutó conciliación ni se creó stock de prueba en producción.

SIGUIENTE TRABAJO: revisar validación de documentos e inmutabilidad servidor de una carga aplicada y probar transacciones/idempotencia/permiso/concurrencia en ERP de prueba. Completar proyección variante local del mismo producto con inventario propio, puente y pedidos/reservas (sin mezclar con oferta Celesa), selección principal por stock, precios/plazos por destino en ficha/bolsa/checkout, pruebas completas y despliegue seguro. Aún no publicar este flujo ERP aislado: tienda/puente no soportan todavía la variante local nueva. No declarar listo ni pedir al usuario cargar stock real antes de terminar esas fronteras. Seguimiento activo.


## Inventario local: integridad de carga · 22:12 Colombia (21 de octubre)

Se añadió local_inventory_policy.py, con contexto interno de acción y validación de transiciones: una carga nueva solo puede crearse en Borrador sin resultados fabricados; las revisiones/aplicaciones requieren los métodos del servidor; una carga Importado conserva inmutables archivo, bodega, empresa, huella, resultados y conciliación. Hook validate registrado para Local Inventory Import; analizar/aplicar usan el contexto interno correspondiente. Cuatro pruebas de política cubren intentos de falsificar estado/revisión, aplicación válida, inmutabilidad y limpieza del contexto tras fallo.

La suite ERP de parsers/política pasó completa: 18 pruebas, usando PYTHONPATH=integraciones/erpnext/bookstore_imports. El primer intento sin ese PYTHONPATH no importaba el paquete de la prueba existente; se corrigió el entorno y se repitió sin omitirla. No es todavía validación real de Frappe/Stock Reconciliation ni de compras concurrentes. Fuentes locales aún no desplegadas.

La revisión del adaptador commerce_orders.py confirma que busca ISBN desde variant_sku y actualmente usa bodega común y plazo del Item para todas las líneas. Para la nueva variante local debe resolver su SKU al mismo Item y bodega local, conservar precio/plazo de la variante y reservas por origen. No basta con añadir selector en ficha: hay que extender ese adaptador, la reconciliación Medusa y la proyección a tienda juntos. No se cambió ese flujo de pedidos ni se hicieron compras reales en esta revisión.

Siguiente: implementar variante local del mismo producto, SKU/inventory separados, snapshot local validado y puente, adaptar pedidos/reservas y lectura de todas las variantes en storefront (book-adapter.ts, books.ts, AddToCart), plazos por ciudad en ficha/bolsa/checkout, pruebas reales de integración, plantilla/documentación y despliegue. Mantener seguimiento activo; inventario local sigue incompleto y no disponible para cargas reales.


## Inventario local: frontera de variante · 23:13 Colombia (21 de octubre)

Se preparó local-supply-policy.ts en el backend: valida identidad ISBN y referencias ERP, cantidad entera no negativa, precio COP positivo finito de máximo dos decimales; genera SKU separado literaria-local-ISBN y metadatos de origen/bodega/aprobación y plazos locales de 1/5 días hábiles. La política fuerza inventario gestionado y allow_backorder=false, y rechaza asociar inventario Celesa/otro libro/librería o reducir cantidades por debajo de reservas. Es una frontera de validación, todavía NO una ruta ni un workflow conectado.

Nueve pruebas unitarias de esa política pasaron con Jest/SWC instalado en el monorepo, sin servicios simulados ni producción. Apareció advertencia de nombre de paquete duplicado por .medusa/server; la suite ejecutó las nueve pruebas y terminó con salida 0. La ejecución se acotó a esta política pura; no equivale a pruebas de integración ni al gate completo. No se creó variante ni stock real en producción.

SIGUIENTE: conectar política a workflow/ruta nativos para variante local dentro del producto existente, ajustar subscriber para no crear producto duplicado, sincronizar precio e inventario local desde ERP y conservar stock/precio Celesa; adaptar commerce_orders por SKU/bodega, storefront y destinos. Verificar APIs/tipos Medusa instalados antes de escribir llamadas de creación de opciones/variantes; no asumir métodos por nombre. Completar integración y concurrencia real, documentación, despliegue y validación final. Fuentes siguen locales y alcance incompleto; seguimiento activo.


## Inventario local: reconciliación Medusa preparada · 00:16 Colombia (22 de octubre)

Se verificaron las APIs en los tipos Medusa instalados (createProductOptionValues y createProductVariantsWorkflow). Se añadió reconcile-local-supply.ts y una bifurcación por metadata.supply_type=local en el workflow de inventario existente. La ruta local solo adjunta variante al producto canónico Literaria publicado/ready, no crea otro producto ni cambia sus metadatos. Usa SKU local separado, precio COP y stock propio, allow_backorder=false, valida ISBN/librería/reservas/enlace de inventario, rechaza opciones de producto no reconocidas. Para el esquema nativo actual (Formato: Libro) añade valor Inventario local sin reescribir la variante existente. Si faltan metadatos aprobados, queda awaiting_sources.

La comprobación TypeScript de backend pasó tras corregir dos incompatibilidades de tipos del código nuevo; nueve pruebas puras de política local volvieron a pasar. Se agregó después una guarda explícita para variantes existentes sin enlace único al inventario local; volver a comprobar tipos al continuar. La suite de política no verifica creación real de variantes ni concurrencia; esas pruebas permanecen pendientes. Ningún cambio está desplegado y aún falta ruta snapshot local, puente ERP/pedidos, storefront y reserva/agotamiento. No usar esta fase aislada en producción.

SIGUIENTE: crear endpoint local autenticado con validación estricta, stock/ubicación/reservas e idempotencia, enlazar snapshot local desde campos ERP y registrar origen por línea de pedido. Adaptar selector/preselección, precio y días hábiles según ciudad en ficha, bolsa y checkout; probar integración sin compras reales ni stock ficticio de producción. Completar permisos/rollback e idempotencia ERP y documentación. El seguimiento permanece activo.


## Inventario local: endpoint preparado · 01:15 Colombia (22 de octubre)

Se añadió POST admin/erpnext/local-snapshot, protegido por el límite autenticado admin existente. Usa la política local, exige ubicación con metadata supply_type=local y erpnext_warehouse coincidente; rechaza reutilizar identidad/bodega ajenas, varias ubicaciones y cantidades por debajo de reservas. Escribe cantidades absolutas y precio local COP en inventario separado y llama al workflow de reconciliación existente, cuya rama local adjunta variante al libro canónico. No modifica snapshot Celesa, productos ni metadatos editoriales. Comprobación TypeScript del backend completa pasó; se corrigió un acceso nullable de la guarda de enlace de inventario añadida en la revisión anterior.

Pendiente antes de desplegar: la recepción nueva necesita prueba real de idempotencia, fallo parcial y carrera reserva/actualización; el chequeo previo de reserved_quantity por sí solo no demuestra seguridad concurrente. Verificar transacciones/bloqueos nativos de inventario y adaptar si la prueba lo exige. Aún no se ejerció este endpoint contra producción.

La inspección del puente ERP confirmó un riesgo a resolver conjuntamente: el snapshot Celesa actual usa Bin físico de la bodega común. Cuando se active el stock local del mismo Item, debe enviar stock físico cero a la variante importada y mantenerlo únicamente en la variante local, conservando disponibilidad/precio Celesa. No conectar el nuevo endpoint al puente antes de separar esa proyección y adaptar pedidos/reservas por SKU/bodega; de lo contrario duplicaría disponibilidad física. Ese cambio aún NO se aplicó. Siguen pendientes storefront, plazos, integración real, documentación, despliegue y validación completa. Seguimiento activo.


## Inventario local: proyección ERP separada · 02:11 Colombia (22 de octubre)

Se refactorizó la lectura de stock del puente a stock_projection(item,warehouse), conservando la deducción de reservas externas y evitando descontar dos veces las reservas web. Para artículos con carga local, el snapshot de la variante base envía stock físico cero y modo bajo demanda: los ejemplares locales no se duplican en Celesa. local_snapshot lee aprobación Importado, bodega y precio COP propios, exige una única ubicación Medusa con metadatos locales coincidentes, cantidad entera y devuelve snapshot absoluto sin conversión EUR. El ciclo prepara envío al endpoint local después del snapshot base. No se crea bodega ni ubicación inventada; queda pendiente configurar ubicación real al desplegar.

El plan ERP también rechaza cambiar la bodega local de un libro por otra carga; requiere traslado explícito para no dejar stock en una bodega anterior. Sintaxis Python AST verificada, seis pruebas de política comercial existentes y 18 pruebas de parsers/política ERP pasaron. Estas pruebas no cubren integración Frappe real ni carreras de reservas. Fuentes aún NO desplegadas ni sincronizadas al contexto erpnext-production.

IMPORTANTE SIGUIENTE: la disponibilidad global del producto canónico todavía se deriva de la variante base/importada; al quedar Celesa no disponible, el workflow podría retirar el producto aunque su variante local tenga stock. Corregir la agregación de disponibilidad por variantes sin relajar aprobación editorial, conservando precio/estado de cada origen. Adaptar commerce_orders para SKU local y reserva/bodega/plazo por línea, storefront selector/preselección y ciudad. No desplegar esta fase aislada: endpoint/concurrencia, disponibilidad agregada, pedidos, carrito/checkout y pruebas reales siguen pendientes. Seguimiento activo.


## Inventario local: selección en ficha preparada · 03:17 Colombia (22 de octubre)

Se extendió Book con opciones de suministro por variante. book-adapter ahora conserva todas las variantes con precio COP válido y preselecciona local si tiene stock; de lo contrario busca proveedor disponible. La referencia EUR se conserva por opción importada y se omite en local. AddToCart prepara radios de disponibilidad con precio individual, cantidad reiniciada al cambiar origen y envío del variantId seleccionado; precio visible y referencia se movieron al componente interactivo para que cambien juntos. Una variante local agotada se muestra agotada y no cambia silenciosamente a Celesa ni permite añadir cantidad mayor al stock. Se corrigió además el límite mínimo de cantidad para no acabar en cero al incrementar una variante agotada.

bookDelivery distingue local: antes de conocer ciudad informa Bogotá aproximadamente 1 día hábil y resto de Colombia aproximadamente 5 días hábiles; admite ciudad explícita y la cantidad agotada no se transforma en pedido al proveedor. Plazos por proveedor ahora dicen días hábiles. La ficha aún no conoce ciudad y muestra ambos plazos locales; falta conectar ciudad real en bolsa/checkout. La comprobación TypeScript completa de storefront pasó y cuatro pruebas de entrega pasaron, incluyendo Bogotá/Medellín/destino desconocido/agotamiento local. No se ejecutó aún navegador real del selector ni prueba de precio variante/carrito contra servicios reales. Fuentes siguen sin desplegar.

Pendientes críticos: disponibilidad agregada del producto cuando Celesa se agota, transacciones/concurrencia endpoint local, adaptador ERP de pedidos por variante/bodega, plazos de bolsa/checkout con destino real, pruebas integrales y visuales, documentación, ubicación y plantilla, despliegue/verificación. No activar el flujo parcial en producción. Seguimiento activo.


## Inventario local: plazos por línea de compra · 04:12 Colombia (22 de octubre)

Se añadió line-delivery.ts y se conectó a bolsa y resumen de checkout. Deriva el origen del SKU de la variante elegida, por lo que una línea local conserva sus plazos aunque los metadatos generales del libro sean de importación. Usa ciudad de shipping_address cuando está disponible; antes muestra ambos plazos locales. Bogotá (incluido D.C.) aproximadamente 1 día hábil; otras ciudades de Colombia aproximadamente 5 días hábiles; variante importada conserva 15 días hábiles. Origen desconocido no inventa disponibilidad ni plazo. No cambia el variantId ni precio del carrito.

Siete pruebas puras de entrega/ficha y líneas de compra pasaron. TypeScript storefront detectó un acceso cart nullable en bolsa, se corrigió con acceso opcional y se repitió satisfactoriamente. Pendientes prueba visual y funcional con carrito/dirección reales de prueba y datos controlados, sin compras ni existencias falsas en producción.

Siguen abiertos disponibilidad agregada cuando Celesa no disponible, adaptador ERP de pedidos por origen/stock y días hábiles, carreras/reservas de inventario local, pruebas reales Frappe/Medusa, documentación/plantilla y ubicación operativa, reparación persistente del puente, despliegues y validación final. Fuentes locales NO desplegadas. Seguimiento activo.


## Inventario local: disponibilidad agregada · 05:20 Colombia (22 de octubre)

Se añadió hasAvailableLocalOffer: consulta variante local del mismo producto, un único inventario con identidad local/aprobación ERP, precio COP positivo y stock físico superior a reservas. El workflow canónico permite esa oferta local satisfacer disponibilidad/precio comerciales, conservando antes la comprobación completa de fuentes editoriales. No cambia precio Celesa por el precio local; la variante importada solo recibe precio aprobado propio y backorder cuando su propia oferta/precio lo permiten. Con local disponible, la ausencia comercial de Celesa no basta por sí sola para retirar el producto.

Comprobación TypeScript pasó al incorporar el helper y diez pruebas unitarias de política/disponibilidad local pasaron. Se añadió posteriormente el guardado separado de precio/backorder base; repetir tipos al continuar. Estas pruebas no acreditan integración ni SQL concurrente. Pendiente ciclo de agotamiento/reposición: reconcileLocalSupply aún exige producto ready para adjuntar/restaurar y el cambio de stock local debe disparar reconciliación del canónico para retirar/reabrir correctamente. Resolver sin eludir fuentes incompletas ni crear producto duplicado.

Siguen pendientes adaptador pedidos ERP por origen/bodega/días hábiles, seguridad concurrente del endpoint, integración real Frappe/Medusa, pruebas visuales y de carrito, documentación/plantilla, despliegue y verificación. Fuentes NO desplegadas; seguimiento activo.


## Inventario local: ciclo de disponibilidad preparado · 06:16 Colombia (22 de octubre)

El endpoint local comprueba ahora que exista inventario canónico antes de escribir cantidades. Después de persistir el snapshot local reconcilia primero el canónico (revalidando fuentes bibliográficas y disponibilidad agregada), y luego su variante local: la reposición puede reabrir el producto y el agotamiento puede retirarlo cuando Celesa tampoco está disponible. Para el primer alta local, hasAvailableLocalOffer acepta únicamente la identidad/inventario y precio aprobados del snapshot nativo cuando aún no existe variante, evitando depender circularmente de que ya estuviera publicada; si existe, exige su enlace único y precio COP válido. Los chequeos de fuentes del canónico siguen ejecutándose antes de los comerciales.

setStatus desactiva backorder de la variante base al retirar el producto, para no conservar compra bajo demanda después de perder aprobación/disponibilidad. Se mantiene separado su precio del local. Backend TypeScript pasó y diez pruebas puras de política/disponibilidad pasaron nuevamente. NO equivale a prueba real de agotamiento/reposición ni de llamadas graph/precios; deben validarse con Frappe/Medusa reales de prueba y concurrencia antes de desplegar. No se ha llamado al endpoint nuevo en producción.

Pendientes prioritarios: adaptar pedidos ERP a variantes y bodega/plazo local, seguridad concurrente de actualización/reservas, integración y pruebas de regresión del flujo canónico/retirada, selector/carrito/checkout visual real, documentación/plantilla/ubicación, despliegue y verificación. La reparación persistente del puente y acceso al Google Doc también siguen pendientes. Seguimiento activo; no declarar implementación completa.


## Inventario local: pedidos ERP preparados · 07:22 Colombia (22 de octubre)

Se añadió local_order_policy.py con resolución SKU local al mismo Item por ISBN y fechas hábiles (excluye fines de semana y feriados del calendario ERP configurado). commerce_orders ahora conserva tuplas por línea con bodega, reserva y plazo: local usa bodega propia y 1/5 días según ciudad; Celesa del mismo Item con local activo usa 15 días hábiles y no reserva existencias propias. El precio capturado en Medusa se mantiene por línea, con ignore_pricing_rule, sin consultar FX local. El pedido existente rechaza cambios de artículo, bodega, cantidad o precio; entrega acumulada sigue idempotente.

Condiciones explícitas, sin inventar datos: pedidos locales requieren calendario Company.default_holiday_list; Celesa requiere bodega de entrega diferente de la local (ERP_CELESA_WAREHOUSE o bodega común si ya es distinta), para que una entrega importada no descuente stock propio. No se crea inventario de entrada ni compromiso con proveedor. Se agregó shipping_address a la lectura de pedidos. Pruebas puras de SKU/ciudad/fin de semana/feriado y las comerciales existentes: nueve satisfactorias. AST de commerce_orders verificado. No se ha ejecutado aún un Sales Order/Stock Reservation Entry real con ambas variantes; esa prueba y la configuración real de bodega/calendario siguen pendientes antes de activar producción.

Pendientes: seguridad concurrente endpoint/reservas y transacciones ERP, pruebas integrales y visuales con servicios reales controlados, documentación/plantilla/ubicación y configuración, despliegue/verificación, diagnóstico persistente puente y Google Doc. Fuentes NO desplegadas; seguimiento activo.


## Bloqueo real de integración local · 08:19 Colombia (22 de octubre)

Se sincronizaron fuentes maestras al contexto ERP de pruebas con integraciones/erpnext/prepare.py y se añadió local_order_policy.py a la lista de copia. Esto NO es despliegue a Railway. Docker fue accesible mediante escalación de sandbox autorizada y respondió versión 29.2.1; los contenedores literaria-quality existentes estaban en su mayoría unhealthy.

Se intentó make qa-up QA_PATH=full (sesión 59244, salida 2). Falló antes de construir/preparar servicios: containerd no puede escribir /var/lib/containerd/io.containerd.metadata.v1.bolt/meta.db por input/output error. docker system df también falló al leer blobs con input/output error. df del volumen de datos macOS muestra 3,6 GiB libres, capacidad 100%, por debajo de los mínimos documentados de la suite (15 GB core, 25 GB y más recursos para ampliada). No se certifican pruebas de integración ni se despliega código nuevo con este bloqueo.

No se borraron imágenes/volúmenes ni se reinició Docker/Colima porque hay contenedores de otros proyectos y datos ajenos; no hay autorización para purgarlos. Se necesita liberar espacio suficiente y recuperar el almacenamiento del motor. No es rechazo de auto-review; es fallo real del almacenamiento local. Persisten las comprobaciones estáticas/unitarias previas, sin sustituir a integración. Se puede continuar documentación/revisión de código no dependiente del motor mientras se resuelve.

Pendiente técnico además de reparar entorno: validar/consolidar bloqueo y transacción del endpoint local frente a reservas (la implementación nativa inspeccionada separa lecturas y actualizaciones; no asumir seguridad por el chequeo previo), probar ERP/Medusa/tienda reales y visuales, configuración de bodega/calendario, documentación, despliegue/verificación y reparación persistente del puente. Seguimiento activo, alcance incompleto.


## Documentación y revisión sin Docker · 09:22 Colombia (22 de octubre)

El bloqueo de pruebas sigue confirmado: volumen macOS con 3,6 GiB libres (100%) y docker system df devuelve input/output error al leer blobs containerd. No se repitió construcción ni se borraron imágenes/volúmenes de otros proyectos.

Se completó trabajo independiente: docs/inventario-local.md explica política de saldos absolutos con conservación de ausentes, precios COP sin FX, revisión/aplicación, permisos, costo de valoración real, bodega/calendario, variantes y plazos, y marca claramente implementación NO desplegada y pruebas reales pendientes. Plantilla vacía docs/plantillas/inventario-local.csv con solo encabezados, sin existencias ficticias. La URL /desk/local-inventory-import es destino previsto tras despliegue, no se afirma disponible hoy.

El parser ahora rechaza EAN válido que no sea ISBN de libro 978/979; nueva prueba con EAN no bibliográfico. La lectura del adjunto convierte también errores CSV en mensaje de validación. Suite ERP de parsers/política: 19 pruebas satisfactorias. Cambios posteriores a prepare.py aún deben sincronizarse de nuevo al contexto productivo después de cerrar revisión, no desplegar copias antiguas.

Pendientes críticos no resueltos: atomicidad del endpoint ante reservas concurrentes, integración real ERP/Medusa/tienda y ciclo de publicación, pruebas de pedidos/reservas/agotamiento, visuales, configuración y despliegue/verificación. Seguir trabajo de código/pruebas no dependientes del motor mientras se recupera almacenamiento; no declarar terminado ni desactivar seguimiento.


## Inventario local: protección de reservas preparada · 10:28 Colombia (22 de octubre)

La lectura del código instalado Medusa confirmó que updateInventoryLevels y createReservationItems separan lectura de disponibilidad y escritura; no se trata el chequeo HTTP previo como garantía de concurrencia. Se preparó migration-scripts/local-inventory-guard.ts: funciones/triggers PostgreSQL limitados a inventarios SKU literaria-local con metadata local. El diseño bloquea la fila del nivel al reservar, compara suma de reservas activas y saldo físico, rechaza reservas por encima de saldo y reducciones de stock inferiores a compromisos. No cambia datos ni inventario proveedor. La instalación usa una transacción y nombres estables.

El endpoint local ahora falla cerrado con 503 si esos dos triggers no están habilitados, en lugar de aceptar existencias sin protección instalada. TypeScript backend pasó. IMPORTANTE: el SQL y comportamiento concurrente aún NO se han ejecutado/validado en PostgreSQL real por el fallo de Docker; el script NO se ejecutó en producción y no se afirma seguridad certificada. Revisar también orden nativo de fulfillment, cancelación, soft-delete y liberación de reservas para evitar bloquear entregas legítimas o introducir interbloqueos. Solo instalar tras superar pruebas aisladas de esos casos y carreras stock/reserva; si falla, corregir diseño, no omitir el guard.

El bloqueo de integración real sigue documentado. Pendientes pruebas de extremo a extremo, revisión visual, configuración/guía final, despliegue y verificación, y reparación persistente puente. Se puede continuar preparando pruebas/revisión; seguimiento activo y alcance incompleto.


## Revisión de despacho nativo · 11:30 Colombia (22 de octubre)

El disco muestra mejora a 16 GiB libres (antes 3,6), pero docker system df sigue fallando por input/output error en blobs containerd. El motor no está recuperado y la suite ampliada aún requiere más espacio/recursos que el mínimo core; no se reintentó la construcción ni se purgaron datos ajenos.

La revisión del código Medusa instalado encontró un fallo en el primer diseño del guard: create-fulfillment ajusta stock antes de actualizar/eliminar reservas. Un trigger que rechazara toda reducción bajo reservas bloquearía entregas legítimas. Se corrigió el diseño local NO desplegado: solo los snapshots ERP cambian metadata.local_snapshot_revision en el nivel y disparan la comprobación contra compromisos; las actualizaciones nativas de fulfillment conservan esa marca y pueden reducir saldo antes de liberar. El guard de reserva sigue serializando altas/incrementos contra el nivel físico; permite reducciones/liberaciones para que un despacho con varias reservas pueda terminar, y sigue rechazando cantidades negativas o mover reservas locales entre inventarios/bodegas. TypeScript backend pasó.

Esto es revisión de código y diseño, no prueba SQL/concurrencia. Aún no instalar triggers ni habilitar endpoint en producción hasta verificar en PostgreSQL/Medusa reales: dos reservas simultáneas por la última unidad, snapshot contra reserva, despacho parcial y de varias líneas, cancelación y compensación de fallo. Revisar también riesgo de snapshot ERP retrasado tras fulfillment para no reponer accidentalmente unidades ya entregadas. Pendientes integración/visual/configuración/despliegue y reparación puente. Seguimiento activo.


## Preparación de validación y recuperación del entorno · 12:26 Colombia (22 de octubre)

Colima sí está ejecutándose (consulta fuera del sandbox confirma Virtualization.Framework, aarch64 y runtime Docker). La lectura anterior sin escalación que decía no ejecutándose no era prueba del estado real del motor. El almacenamiento Docker sigue con los fallos I/O documentados y el volumen macOS tiene ahora 14 GiB libres, todavía insuficientes para el recorrido ampliado documentado. Se solicitó al usuario autorización explícita para reiniciar Colima/Docker porque interrumpe contenedores de otros proyectos; alternativa: recuperación manual. La autorización está pendiente y no se reinició ni borró nada.

Se preparó docs/validaciones/inventario-local-casos-integracion.md con casos concretos y resultados obligatorios, marcado SIN EJECUTAR. Incluye permisos/rollback/idempotencia, fuentes, última unidad concurrente, snapshot contra reserva, primera alta, agotamiento/reposición, despacho/cancelación/compensación, bolsa mixta, ciudad/calendario y visual. Destaca como crítico todavía abierto el snapshot ERP atrasado que podría reponer unidades ya despachadas en Medusa; el guard de reservas no resuelve por sí solo esa demora entre sistemas. No confundir plan de pruebas con evidencia aprobada.

Siguiente: esperar respuesta de reinicio, completar corrección de snapshot atrasado y probar con servicios reales aislados; sin habilitar inventario local ni desplegar fase parcial. Se mantiene seguimiento activo y alcance incompleto.


## Pruebas SQL reales aisladas · 13:28 Colombia (22 de octubre)

Se encontró PostgreSQL 16 instalado localmente y se creó un clúster temporal propio, con socket Unix privado, permisos de directorio 0700 y sin escucha TCP, sin Docker ni datos de producción. Se ejecutó el SQL exacto de local-inventory-guard.ts sobre tablas de prueba con las columnas nativas relevantes. El arnés inicial omitía separadores entre instrucciones (no era un fallo de los SQL enviados individualmente por Knex); se corrigió y repitió en sus tablas aisladas.

Pasaron: instalación SQL, dos transacciones concurrentes por última unidad (segunda rechazada), snapshot por debajo de reservas rechazado, ajuste de stock antes de liberación permitido, soft-delete de reserva permitido, backorder importado sin afectación y rechazo de reserva local negativa. Evidencia .production-integration/local-inventory-pg-test-result.json, 18:26:44 UTC. Alcance explícito: SQL/trasacciones PostgreSQL con fixtures mínimos; NO sustituye integración con módulos nativos Medusa/Frappe ni certifica todos los casos de compra/compensación. El clúster temporal se detuvo y se retiraron solo sus archivos propios, conservando el resultado.

El fallo Docker y la autorización pendiente de reinicio siguen separados; no se reinició Colima ni otro servicio. Sigue abierto el snapshot ERP atrasado tras despacho, y faltan integración completa/visual/configuración/despliegue. Continuar sobre esa frontera sin afirmar inventario local listo ni instalar guard en producción. Seguimiento activo.


## Snapshot local atrasado: guard comprobado en SQL · 14:33 Colombia (22 de octubre)

El trigger de nivel preparado mantiene local_fulfilled_quantity acumulado cuando operaciones nativas reducen/restauran stock, sin modificar el tipo numérico ni raw_stocked_quantity. Un snapshot ERP solo puede reemplazar saldo si incluye confirmación acumulada exactamente igual al consumo nativo actual. Si hubo despacho aún no confirmado en ERP, rechaza el saldo en lugar de reponer unidades. El endpoint requiere acknowledged_fulfilled_quantity y comprueba versión del trigger por definición registrada, no solo nombres. Falta conectar ese acumulado/baseline en ERP; mientras falte, el endpoint falla cerrado y no debe desplegarse aislado.

Se repitió el SQL exacto en otro PostgreSQL temporal privado. Pasaron los siete casos anteriores más rechazo de snapshot atrasado tras despacho y aceptación de confirmación acumulada coincidente (evidencia local-inventory-pg-test-result.json, 19:29:59 UTC). El clúster de esta revisión se detuvo y se retiraron solo sus archivos. La prueba sigue siendo de SQL real con fixtures mínimos, no integración nativa de servicios/compensación/carrito. TypeScript había pasado antes de la última comprobación de versión; repetir al continuar.

SIGUIENTE: persistir baseline de entregas locales al primer alta ERP y calcular entregas confirmadas acumuladas posteriores desde documentos nativos de entrega, enviarlas con snapshot local. Alinear compensación/devoluciones explícitas y probar carrera ERP→Medusa con servicios reales. No inventar baseline ni usar precio/stock de otra bodega. El reinicio Docker sigue pendiente de autorización; no se ejecutó. Integración completa/configuración/despliegue/verificación siguen pendientes; seguimiento activo.


## Confirmación de entregas ERP preparada · 15:35 Colombia (22 de octubre)

Se registró la respuesta del usuario: recuperará Docker manualmente. No autoriza reinicio; no reiniciar ni volver a solicitar la misma autorización. Continuar solo trabajo independiente y comprobaciones no destructivas hasta recuperación.

Se añadió local_stock_ledger.py para sumar stock_qty de Delivery Note confirmadas y marcadas con custom_medusa_fulfillment_id, limitadas al Item y bodega local. En el primer alta local se guarda baseline explícito y flag de inicialización en Item; nuevas cargas no lo reinician. Si ya hay alta local pero falta baseline, exige conciliación en vez de inventarlo. acknowledged_deliveries valida acumulados finitos, enteros y no decrecientes. El puente prepara acknowledged_fulfilled_quantity como diferencia real respecto al baseline y lee acumulado antes/después del saldo; si cambia durante esa lectura, rechaza el snapshot para reintentar tras sincronizar pedidos. El guard SQL compara esa confirmación con consumo nativo de Medusa y no acepta saldos atrasados.

Suite parsers/política ERP: 21 pruebas satisfactorias; sintaxis Python revisada. Aún NO se probó la consulta Delivery Note ni la carrera completa contra ERP/Medusa reales, ni devoluciones/compensación final; no afirmar resuelto integralmente por estas unitarias. Los campos nuevos y módulo deben sincronizarse con prepare.py al cerrar revisión; fuentes NO desplegadas.

Pendientes: integración completa cuando Docker se recupere, regresiones de despacho/compensación y altas simultáneas, visuales de selector/carrito, configuración real de ubicaciones/bodega/calendario, documentación actualizada, despliegue/verificación, reparación persistente puente y Google Doc. Seguimiento activo.


## Docker recuperado; regresiones disponibles · 16:31 Colombia (22 de octubre)

La recuperación manual del usuario surtió efecto: docker system df volvió a responder sin I/O error. No se reinició Colima/Docker desde este chat ni se borraron imágenes o volúmenes. Ahora solo aparecen contenedores sentences de otro proyecto. Recursos leídos: 18 GiB libres en macOS y 8.307.818.496 bytes de memoria del motor (~8 GB); la guía del recorrido full recomienda 25 GB libres y 12 GB de memoria. No se considera habilitado todavía el recorrido ampliado ERP/PIM completo bajo esos recursos; no repetir el fallo de almacenamiento llenando el disco. Puede evaluarse el recorrido core por separado si cabe, sin contarlo como sustituto de full.

Se ejecutaron regresiones no dependientes de Docker: suite completa storefront node --test tests/*.test.mjs, 91/91 satisfactorias; backend configuración oficial TEST_TYPE=unit, 22 suites y 168/168 pruebas satisfactorias; TypeScript backend sin errores. Se actualizó la guía de uso con el estado real del entorno. prepare.py volvió a sincronizar fuentes ERP actuales al contexto erpnext-production, sin desplegarlo.

Aún faltan pruebas reales del recorrido inventario local/ERP/Medusa/tienda, carreras y compensación, configuración, validación visual, despliegue/verificación y reparación persistente del puente. Las regresiones unitarias y SQL aisladas no sustituyen esas pruebas. Seguimiento activo; no afirmar listo ni habilitar carga de stock real.


## Seguimiento · 07:51 Colombia (26 de octubre)

La comprobación actual no pudo conectar con Docker: no existe el socket /Users/asuras/.colima/default/docker.sock. No se reinició ni intentó reparar el motor, respetando que el usuario lo recupera manualmente. Disco: 16 GiB libres; la integración full y el despliegue siguen pendientes. No se confunde esta comprobación con la recuperación observada el día 22.

Trabajo independiente realizado: cuatro pruebas nuevas del adaptador real de catálogo, ejecutado por transpilación TypeScript sin simular APIs de servicios. Cubren selección principal local con stock/precio COP propio, conservación del mismo producto/ISBN y referencia EUR solo en proveedor, fallback por agotamiento local sin backorders, exclusión de precios locales inválidos y rechazo de publicación con fuentes incompletas. Cuatro satisfactorias en tests/local-supply-adapter.test.mjs. No equivalen a selector visual ni carrito real.

Se mantienen 1.605 libros completos publicados previamente y el informe de rendimiento guardado; no se reejecutaron cargas ni se inventaron stock/metadatos. Inventario local continúa solo en fuentes locales, sin despliegue ni validación integral. Pendientes servicios reales/configuración, reservas y compensación ERP/Medusa, visual, reparación persistente del puente, Google Doc y cierre. Mantener seguimiento activo; evitar notificaciones repetidas del mismo bloqueo.


## Nueva limitación de acceso remoto · 08:47 Colombia (26 de octubre)

status.py no pudo autenticar/consultar el estado remoto: HTTP 404 en /auth/login. Una comprobación pública independiente a /server/health del origen Directus guardado devolvió 404 con mensaje Railway «Application not found». No es evidencia de contraseña incorrecta ni de pérdida de catálogo; puede corresponder a servicio/dominio retirado o cambiado y requiere confirmar su origen actual antes de reparar/reconfigurar. latest.json conserva la última evidencia válida; no se reemplazó por un estado vacío ni se reejecutaron cargas.

La petición HTTP simple al inicio www.literaria.com.co recibió 403 «error code: 1010»; puede ser una política de acceso al cliente de prueba y no acredita por sí sola caída para compradores. No se atribuye ese resultado a las cargas. No se cambiaron dominios ni despliegues. Debe restablecerse acceso de validación o confirmar URLs actuales para retomar la comprobación completa remota. Docker y pruebas integrales locales siguen pendientes de recuperación manual, sin autorización de reinicio desde el agente. Seguimiento activo y alcance incompleto.


## Diagnóstico remoto · 09:51 Colombia (26 de octubre)

Se consultó Railway en modo solo lectura, siguiendo use-railway y sin modificar el contexto local: railway status --json respondió Unauthorized, Please login with railway login. No fue posible obtener proyecto, dominios ni servicios actuales. No se inició login interactivo, no se recreó Directus ni se cambiaron URLs por conjetura. Se mantiene el bloqueo ya notificado: Directus guardado devolvió Application not found y hace falta acceso autenticado o confirmar origen actual para validación remota. No hay evidencia de eliminación de datos ni nueva publicación.

Las últimas validaciones públicas correctas de 1.605 fichas y el informe se conservan como evidencia histórica, no como estado verificado hoy. Inventario local permanece sin desplegar y faltan integración real/configuración/visual/despliegue. Recuperación de Docker sigue a cargo del usuario. No repetir notificación del mismo bloqueo sin cambio accionable. Seguimiento activo.


## Revisión independiente · 10:52 Colombia (26 de octubre)

Se continuó revisión de carga local sin depender del entorno bloqueado. El parser exigía precio decimal válido numéricamente pero aceptaba notación científica/signos que la guía no permite; ahora exige representación decimal COP simple con hasta dos decimales. Prueba adicional rechaza 1e3, +100, .50, 1_000 y 100. sin afectar el formato documentado. Suite parsers/política ERP completa: 22 pruebas satisfactorias. git diff --check sin errores. Guía actualizada para no presentar la recuperación Docker del día 22 como estado vigente: la comprobación del 26 no encontró socket.

No se repitieron solicitudes remotas fallidas ni intentos de autenticación tras el bloqueo ya documentado. Directus/origen remoto, sesión Railway y Docker siguen pendientes para validación integral. No hubo despliegue ni carga de stock real. El siguiente avance material debe ser integración real/recuperación de acceso y configuración, no declarar equivalentes las pruebas puras. Seguimiento activo.


## Comprobación de entorno · 19:32 Colombia (29 de octubre)

Docker continúa sin socket disponible; hay 16 GiB libres en el volumen local. No se reinició ni reconfiguró, conforme a la decisión del usuario de recuperarlo manualmente. No hay cambio que habilite integración completa o despliegue. Se conserva el estado histórico de las cargas y el informe; inventario local sigue sin desplegar, con validación integral y accesos remotos pendientes. Sin nuevas cargas, compras ni cambios de stock. Seguimiento activo, sin repetir notificación del bloqueo conocido.


## Preparación integral reanudada · 20:35 Colombia (29 de octubre)

Docker vuelve a responder y el volumen tiene 30 GiB libres; motor con ~8 GB de memoria. No se reinició desde el agente ni se tocaron contenedores newsletter del usuario. Los 12 GB de memoria de la guía son una recomendación para full, no una prohibición automática; con disco recuperado se reanudó la preparación real para comprobar qué permite el entorno, sin sustituir pruebas ni afirmar éxito por anticipado.

Se sincronizaron fuentes ERP actuales con prepare.py y se inició make qa-up QA_PATH=full, sesión activa 92139; salida en /private/tmp/celesa-local-inventory-qa-up-20261029.log. La construcción avanza (instalación pnpm de dependencias), sin el error I/O previo hasta este punto. SIGUIENTE SEGUIMIENTO: recoger 92139 y revisar log/espacio antes de lanzar cualquier otra construcción o prueba. No iniciar segunda suite simultánea. Si falla por recursos o servicios, registrar causa y reparar solo lo autorizado sin tocar otros proyectos.

La preparación aún no terminó ni ejecutó los casos nuevos del inventario local. Cuando esté lista, añadir/ejecutar casos reales de ERP/Medusa/tienda y reservas, guard SQL instalado solo en base de pruebas, revisar resultados y capturas; no convertir las unitarias previas en aprobación integral. Acceso remoto Directus/Railway sigue pendiente, inventario local sin desplegar. Seguimiento activo.


## Recuperación de estado QA · 16:13 Colombia (30 de octubre)

La sesión 92139 ya no existe y el log temporal de /private/tmp desapareció. Se recuperó evidencia persistente: .local-quality/ready.json indica recorrido full preparado a las 01:43:46 UTC del 30/10; runtime.json y fixture.json existen. Esto acredita una marca de preparación, NO aprobación de pruebas ni disponibilidad actual de servicios, y no se infiere salida del proceso a partir del ID perdido.

Las consultas actuales docker ps y compose ps fallaron porque no existe el socket Docker. No se lanzó otra preparación, no se reinició el motor ni se tocaron servicios ajenos; la recuperación manual sigue a cargo del usuario. Hay 28 GiB libres. Cuando vuelva el motor, revisar contenedores/huellas antes de reutilizar el fixture y ejecutar pruebas nuevas del inventario local con datos controlados. Conservar próximos logs de preparación/pruebas en .production-integration/ en vez de depender de /private/tmp.

La implementación local permanece sin desplegar y sin validación integral; siguen pendientes reservas/compensación/pedidos reales de prueba, visuales, configuración y acceso remoto. No se considera completada la solicitud ni se desactiva seguimiento.


## Integración activa en sesión compartida · 09:35 Colombia (31 de octubre)

Docker volvió a responder con acceso ampliado. Se identificó una ejecución actual test/quality/run.py all --path full (PID 30849); no se inició otra suite ni se modificó código funcional durante su preparación. PROGRESS.md, obligatorio según AGENTS.md actualizado, documenta continuidad y trabajo concurrente. El reporte ERP de 14:32 UTC registra una sola prueba real aprobada de artículo nativo → borrador/inventario, no los casos de inventario local. No se reutiliza como aprobación integral.

Seguir el resultado de esa ejecución antes de nuevas construcciones. Revisar la corrección compartida del commit ERP tras sync_orders y pruebas específicas de snapshot/rollback; no sobrescribir cambios de otra sesión. Último estado remoto leído de PROGRESS.md corresponde a otra revisión: no presentarlo como verificación propia de este seguimiento. Inventario local permanece sin desplegar y solicitud abierta.


## Ruta de continuidad corregida · 10:38 Colombia (31 de octubre)

La ruta antigua projects/libreria-onix ya no existe. PROGRESS.md confirma traslado del monorepo conservando historial/cambios a /Users/asuras/Documents/ChatGPT/BooksStores. Se actualizó la automatización existente por la herramienta oficial para usar la nueva raíz, leer PROGRESS primero, conservar alcance y horario, no repetir las cargas históricas y evitar QA simultáneo. Sigue ACTIVE. No se creó seguimiento duplicado ni se cambió la preferencia de avisos.

Compose actual muestra servicios ERP/Medusa/Directus/PIM/n8n y bases healthy; no aparece proceso test/quality/run.py, falta ready.json y el último integration.xml aún contiene una sola prueba ERP. Esto no acredita preparación full completa ni casos del inventario local. Revisar el fin de la preparación y completar la suite en la raíz nueva, coordinando por PROGRESS antes de iniciar procesos. No hubo despliegue ni cambios de inventario. Solicitud abierta.


## Preparación en rutas reorganizadas · 11:39 Colombia (31 de octubre)

PROGRESS documenta nueva organización por componentes: libreria/backend, integraciones/erpnext y test/quality; se usan esas rutas sin restaurar carpetas antiguas. Docker responde y no había otra ejecución QA activa. Se corrigió el comparador visual que fallaba en Pillow sin get_flattened_data usando getdata como fallback, sin cambiar tolerancia, imágenes de referencia ni reglas de aprobación. Las 17 pruebas existentes de guardrails pasaron, incluida diferencia visual real/referencia ausente.

Se inició preparación full única, sesión 58519, log persistente .local-quality/celesa-full-prepare-20261031.log. Recogerla antes de nuevas construcciones y registrar errores concretos si falla. La aprobación de unitarias no es aprobación visual ni integración del inventario local. No se desplegó ni se cargó stock real. Seguimiento activo.


## Rutas de pruebas corregidas · 12:40 Colombia (31 de octubre)

La preparación 58519 terminó con error al generar TLS; se preservó su log. Se encontró runner montando test/ como /workspace por usar .. tras mover Compose a test/quality. Se corrigió a ../.. y se verificaron proyectos/pytest/directorio TLS reales desde un contenedor aislado, salida 0. También se corrigió la ruta del proxy TLS a /quality/tls-proxy.cjs, coherente con su montaje. No se relajaron validaciones ni se cambiaron referencias visuales.

Reintento único make qa-up QA_PATH=full activo en sesión 98389, log .local-quality/celesa-full-prepare-20261031-retry.log. Recoger antes de otras construcciones; no lanzar QA simultáneo. Aún no hay aprobación integral ni despliegue del inventario local. Seguimiento activo.


## Scripts internos de QA corregidos · 13:40 Colombia (31 de octubre)

La sesión 98389 terminó con MODULE_NOT_FOUND: run.py y extras.py referían /test/quality/... dentro de contenedores cuyos scripts están montados en /quality. Se corrigieron esas referencias, incluidos bootstrap/seed/guard de stock y orquestación. Se verificaron scripts reales desde tools (salida 0) y 17 guardrails pasaron nuevamente. Sin mocks ni relajación de reglas.

Preparación integral única activa: sesión 56740, log .local-quality/celesa-full-prepare-20261031-retry2.log. La sesión compartida agregó un caso SQL de snapshot/rollback dentro del backend real; se conserva sin sobrescribirlo, pero no se cuenta como aprobado hasta ejecutarlo y revisar su alcance. Continúa pendiente validación integral completa, visuales, configuración y despliegue. Seguimiento activo.


## Imports de integración corregidos · 14:43 Colombia (31 de octubre)

El reintento 56740 terminó al configurar Akeneo: setup-akeneo importaba ../src desde una ubicación movida y buscaba /app/test/src. Se corrigieron los imports hacia catalogo-onix/src en los scripts y se conservó su árbol test/integracion/scripts dentro de tools, con aliases de código/fixtures para mantener compatibilidad del servidor existente. Extras llama ahora a las rutas de scripts coherentes. No se cambió el esquema editorial ni se simuló Akeneo.

Sintaxis Node revisada y 17 guardrails pasaron. Preparación full única activa en sesión 85042, log persistente .local-quality/celesa-full-prepare-20261031-retry3.log. Revisar resultado antes de nuevas ejecuciones. Aún no se valida el inventario local completo ni se despliega. Seguimiento activo.

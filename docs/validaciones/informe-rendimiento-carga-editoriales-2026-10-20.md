# Rendimiento de carga editorial y tienda

Corte: 22 de octubre de 2026, después de publicar las fichas completas de las cuatro editoriales y antes de introducir inventario local. Se validaron 1.605 libros publicados con precio COP: Periférica 255, Acantilado 391, Impedimenta 313 y Seix Barral 646. Quedan 367 incidencias editoriales sin aprobar. La recuperación operativa de publicación terminó; el diagnóstico persistente del puente automático y la validación funcional completa de compra siguen pendientes.

## Resultado y alcance de la comparación

Se observó mayor tiempo de descarga de HTML en catálogo y búsqueda y variabilidad elevada en la ficha. Los datos no permiten atribuir causalidad al aumento de libros: la referencia inicial corresponde a DURANTE la importación, no antes. No se encontró una referencia histórica comparable anterior. Intervienen caché, red, estado del servidor, tareas de sincronización y despliegues. No se hicieron pruebas de estrés ni optimizaciones de rendimiento.

## Método y evidencia

Mismo equipo de origen, HTTPS público, cinco rutas, una petición de calentamiento y tres muestras secuenciales por ruta; medianas descriptivas, sin p95 inferido. Se conserva during-import.json como primera referencia. after-import.json se obtuvo concurrentemente con Chrome; por esa diferencia de concurrencia se repitió HTTP después de cerrar Chrome en after-import-isolated-20261022.json, sin sobrescribir ninguna evidencia. La comparación principal usa esta última. El CDN no se vació y el calentamiento no demuestra caché fría. Red habitual sin throttling y sin controlar carga externa.

Chrome 155.0.8059.85 aislado: escritorio 1365×900 y móvil emulado 390×844, sin limitación artificial de CPU/red; una observación por ruta, contexto nuevo por dispositivo y caché reutilizada entre rutas. No equivale a teléfono físico ni a mediciones de campo. La prueba de búsqueda rellena un ISBN exacto y espera un resultado visible, sin enviar formulario ni comprar. Recursos con transferSize cero por caché o restricciones entre orígenes no se interpretan como tráfico inexistente. La prueba Chrome final coincidió parcialmente con la primera HTTP; es una limitación adicional.

Evidencias en .production-integration/celesa-sequential/performance/, preservadas localmente: during-import.json, after-import.json, after-import-isolated-20261022.json, browser-during-recovery-20261021-1455.json, browser-during-recovery-search-20261021-1500.json, browser-after-import-20261021-2257.json, extraction-first-pass-summary.json y recovery-timing-summary.json.

## Navegación HTTP: mediana de tres muestras

| Ruta | Total durante (s) | Total final aislado (s) | Cambio observado | TTFB final (s) |
|---|---:|---:|---:|---:|
| / | 0.678 | 1.175 | +73.4% | 0.680 |
| /coleccion/todos | 0.628 | 1.774 | +182.5% | 0.636 |
| /busqueda?q=Cosamala | 0.773 | 1.980 | +156.1% | 0.702 |
| /editorial | 0.273 | 0.504 | +84.8% | 0.448 |
| /producto/cosamala-alana-s-portero-isbn-9788432251436 | 1.527 | 0.809 | -47.0% | 0.689 |

Todas las muestras finales respondieron 200. La primera ficha HTTP final dio mediana total 5,574 s frente a 0,809 s en la repetición aislada: no se oculta esa variación ni se concluye mejora estable a partir de la repetición. TTFB mide respuesta inicial, no renderizado completo.

## Navegador final y recursos observados

| Dispositivo | Ruta | TTFB (ms) | LCP (ms) | CLS | Transferencia observada (KiB) |
|---|---|---:|---:|---:|---:|
| Escritorio | / | 534 | 1332 | 0.0000 | 396.2 |
| Escritorio | /coleccion/todos | 368 | 420 | 0.0000 | 379.9 |
| Escritorio | /busqueda?q=Cosamala | 518 | 580 | 0.0000 | 847.1 |
| Escritorio | /editorial | 178 | 232 | 0.0000 | 16.3 |
| Escritorio | /producto/cosamala-alana-s-portero-isbn-9788432251436 | 9571 | 10628 | 0.0000 | 24.0 |
| Móvil emulado | / | 3129 | 4116 | 0.0000 | 393.9 |
| Móvil emulado | /coleccion/todos | 454 | 488 | 0.0000 | 376.5 |
| Móvil emulado | /busqueda?q=Cosamala | 638 | 784 | 0.0000 | 842.2 |
| Móvil emulado | /editorial | 193 | 320 | 0.0000 | 14.0 |
| Móvil emulado | /producto/cosamala-alana-s-portero-isbn-9788432251436 | 7314 | 8376 | 0.0000 | 22.6 |

En la referencia Chrome durante recuperación, LCP de ficha fue 1.620 ms escritorio y 1.380 ms móvil emulado; en esta ejecución final fue 10.628 y 8.376 ms. El TTFB final de ficha, 9.571 y 7.314 ms, representa gran parte de esa espera: investigar renderizado/consultas de servidor y dependencias, antes de culpar solo a las imágenes. Inicio móvil también presentó TTFB 3.129 ms. Son observaciones individuales, no percentiles. CLS final observado fue cero; la búsqueda inicial tuvo 0,00946 escritorio y 0,08707 móvil. No demuestra estabilidad en todos los dispositivos.

Búsqueda por ISBN hasta resultado visible: 137,85 ms escritorio y 75,32 ms móvil emulado, frente a 70,17 y 53,61 ms durante recuperación. Una muestra por contexto no prueba degradación estadística. La búsqueda no alcanzó network-idle dentro de 15 segundos en ambos contextos finales, aunque sí mostró resultado: registrar y analizar las solicitudes pendientes antes de interpretar esa espera como indisponibilidad. HTML de búsqueda final en Chrome alrededor de 831–834 KiB, catálogo 366 KiB. Los totales observados de recursos son un límite parcial, no peso completo de todos los orígenes.

## Extracción, recuperación y propagación

1.972 ISBN únicos, 1.999 intentos de extracción registrados; 1.605 fichas completas y 367 con incidencias. Mediana de intento completado: Periférica 39,47 s, Acantilado 41,67 s, Impedimenta 38,66 s y Seix Barral 36,49 s. Excluye espera en cola y propagación, y no es tiempo total por libro publicado. El número de intentos excede en 27 los ISBN únicos; incluye reintentos e interrupciones, sin equiparar cada exceso a recuperación exitosa.

| Editorial | Publicados | Recuperación transcurrida (h) | Libros/h de recuperación | Mediana metadatos → respuesta ready (h) | Máxima (h) |
|---|---:|---:|---:|---:|---:|
| PERIFERICA | 255 | 1.00 | 256.3 | 33.81 | 36.14 |
| ACANTILADO - | 391 | 2.05 | 190.7 | 27.87 | 37.20 |
| IMPEDIMENTA | 313 | 1.98 | 157.7 | 22.16 | 38.41 |
| SEIX BARRAL | 646 | 3.08 | 209.7 | 18.45 | 43.46 |

Estas tasas corresponden a la recuperación operativa por endpoint nativo con una sola solicitud activa; incluyen esperas entre revisiones y reintentos, no capacidad máxima del sistema. El intervalo desde metadatos completos hasta respuesta ready de recuperación no identifica la primera publicación posible ni el primer acceso de un cliente; algunos ejemplares ya existían. La verificación pública completa ocurrió el 21/10 a las 13:49 UTC Periférica, 15:53 Acantilado, 18:58 Impedimenta y 22:57 Seix Barral. Se registraron reintentos operativos: 1, 4, 17 y 7 respectivamente; Impedimenta incluyó tres discrepancias de espacios en títulos corregidas sin cambiar palabras. No hubo compras ni cambios de stock real.

## Infraestructura y factores de confusión

Railway, ventana 20/10 14:57–21/10 14:57 UTC, backend: CPU media 0,1882 vCPU, máxima 0,8094; memoria media 670,52 MB, máxima/actual 1.897,64 MB. onix-sync: CPU media 0,000453 vCPU, máxima 0,003042; memoria media 144,44 MB, máxima 198,43 MB. Son agregados anteriores a la medición final y no series simultáneas que demuestren ausencia de saturación breve. No se obtuvo una serie SQL/base de datos ni conteo completo fiable de errores; no se sustituyen por cero. Los logs mostraron errores de sincronización, timeout, 409 y descarte de mensajes por volumen.

El puente secuencial tenía 3.626 artículos habilitados y se detenía cerca de los primeros 137; se detectó LockNotOwnedError que puede ocultar la excepción original al vencer el bloqueo. Treinta snapshots HTTP 200 tenían mediana 7.669,5 ms: multiplicarlo por 3.626 da una estimación ilustrativa de 7,7 horas, no un ciclo medido. La recuperación por APIs publicó lo válido, pero no prueba reparado el puente automático.

Se respetaron pausas/robots de editoriales y una sola extracción; sin estrés ni aumento de concurrencia. La disponibilidad Celesa y el stock propio se mantuvieron separados; no se inventaron existencias. La tasa diaria observada del 21/10 fue 3.554,167984 COP/EUR (evidencia native-9788432233081-request.json); cambios diarios de tasa y precios son factores a registrar, sin atribuirles por sí solos latencias.

Acantilado tuvo reparación del parser de etiquetas plurales desplegada en c508ab39-a231-419a-9fe3-f8c78de9e53d; ERP tenía despliegue c92f64c5-e6b1-4a89-a8aa-88db8ea0bbfb. El ajuste preventivo de espacios en título Impedimenta y el diagnóstico por ISBN del puente permanecen locales, no desplegados. La incidencia de Railway del 21/10 pausó builds y afectó su plano de control, según https://status.railway.com/; es posterior al inicio de la demora de publicación y no explica por sí sola todos los problemas. La recuperación manual por flujo nativo es una intervención operativa, no una optimización desplegada. No se inició inventario local durante estas mediciones.

## Opciones priorizadas de mejora

| Prioridad y opción | Impacto esperado | Esfuerzo | Riesgo | Coste | Cómo validar |
|---|---|---|---|---|---|
| P0: diagnosticar excepción original y recuperar progreso durable por ISBN, aislando errores | Alto en publicación y confiabilidad | Medio | Medio: saltos o efectos duplicados | Desarrollo y almacenamiento bajo | Interrumpir/reanudar en prueba; todos los ISBN cubiertos, precios/stock idempotentes; medir tiempo hasta ready |
| P1: instrumentar ficha y dependencias ERP/Medusa/Directus con tiempos por consulta | Alto para localizar TTFB variable | Bajo/medio | Bajo; no exponer datos sensibles | Desarrollo/retención de métricas | Misma ficha y origen, varios horarios, correlacionar TTFB con spans y SQL sin estrés |
| P1: sincronizar solo ISBN cambiado y mantener reconciliación completa periódica | Alto en propagación y llamadas | Medio | Medio/alto: pérdida de eventos | Desarrollo; potencial ahorro de cómputo | Cambios de tasa/precio/oferta/metadatos y cortes de red; comparar cobertura con pasada completa |
| P1: limitar/paginar payload de búsqueda y evaluar índice remoto | Alto potencial al crecer catálogo; no demostrado aún como cuello de CPU | Medio/alto | Medio: relevancia y cobertura | Desarrollo; posible motor de búsqueda recurrente | Misma consulta/ISBN y corpus; bytes transferidos, resultado visible y cobertura en móvil real |
| P2: caché de lectura e invalidación por cambios de ficha | Alto potencial en TTFB | Medio | Alto si sirve precio/disponibilidad obsoletos | Memoria/servicio opcional | Separar metadatos de precio/stock; cambiar datos y comprobar invalidación y reserva segura |
| P2: huellas para omitir snapshots idénticos y lecturas agrupadas | Medio/alto en trabajo repetido | Medio | Medio: huella incompleta o fallo parcial | Desarrollo | Cambiar cada campo comercial, repetir sin cambios y medir llamadas; aislar errores por fila |
| P2: resumir logs y conservar errores por ISBN | Alto en observabilidad; bajo en venta directa | Bajo | Bajo si se conservan errores | Bajo, puede reducir ingestión | Sin mensajes descartados, progreso contable y causa original visible |
| P3: aumentar recursos/concurrencia solo tras medir SQL, CPU y límites de origen | Condicionado; no justificado por CPU agregada actual | Variable | Alto: más conflictos/carga editorial | Gasto recurrente | Prueba controlada fuera de producción, reservas sin sobreventa y límites/robots respetados |

Ninguna de estas optimizaciones se implementó en producción. Conviene repetir las mediciones en una ventana estable, con móvil físico y series simultáneas de servidor/base de datos, antes de elegir cambios de capacidad. El siguiente alcance autorizado es inventario local; sus cambios deben llevar evidencia y pruebas separadas. La validación funcional de compra y la reparación persistente siguen abiertas y este informe no las da por completadas.

# Abada en Filosófica — 11 de diciembre de 2026

## Resultado comprobado

La recepción nativa [CELESA-REC-00029](https://erpnext-production-4dd6.up.railway.app/desk/celesa-receipt/CELESA-REC-00029) quedó **Aplicado**. Su único lote [CELESA-IMP-00030](https://erpnext-production-4dd6.up.railway.app/desk/celesa-import/CELESA-IMP-00030) quedó **Importado** a las 13:28:43 Bogotá. Esto acredita la carga de ofertas en ERPNext, todavía no su publicación en la tienda.

| Dato | Resultado |
|---|---:|
| Filas recibidas | 615 |
| ISBN válidos procesados | 610 |
| Códigos rechazados y conservados | 5 |
| Ofertas y costos actualizados | 610 |
| Artículos nuevos | 0 |
| Ofertas retiradas | 0 |
| Cambios de stock físico | 0 |

Se reutilizó el archivo manual `Abada.csv` del 8 de diciembre, sin descargar otro ni atribuirle una fecha nueva. Su SHA-256 es `b3234a9632a55d7823addc50ce83a6b45daee3377040c7f0528556c22d51f5d4`. Se cotejaron los bytes del original privado persistido en ERPNext. El derivado UTF-8 válido tiene SHA-256 `9c5aa5d91151c258cf73f69498ea5d12fe2dd1b84338964f7a5f14736a6c3889`. Se conservan ambos.

La importación siguió el flujo nativo: archivo adjunto → recepción ERPNext → identificación editorial por n8n → asociación ABADA/Filosófica → lote ERPNext. Los costos autorizados son PVP del CSV en EUR más 2 EUR y 3.000 COP, calculados con la política y tasa nativas. El plazo configurado es 15 días hábiles. No se cargaron cantidades ficticias ni se hicieron compras.

Los cinco códigos rechazados son `2000003713431`, `2000003713448`, `2000003713455`, `2000003713462` y `2000003713547`, en las líneas 559, 560, 561, 562 y 607. La recepción conserva código original, línea, editorial y motivo «ISBN-13 no válido». No se sustituyeron por identificadores inventados.

## Conservación e idempotencia

Se mantuvieron las huellas de Bin/stock físico, ofertas de otras editoriales y bibliografía ERP. Siguen existiendo 5.841 artículos, cero importaciones locales y 23 importaciones Celesa, una más que antes de esta recepción. Los 610 ISBN válidos ya tenían oferta; no hubo ISBN válidos ausentes que retirar. El original completo gobierna el alcance de la conciliación; el derivado no se interpreta como un catálogo completo independiente. No se repitió el lote para intentar forzar la publicación.

## Verificación de propagación

El verificador real de n8n confirmó Directus y Akeneo para los tres primeros ISBN del lote. Medusa y tienda devuelven `configuration_missing`: falta configurar `CELESA_STORE_ENDPOINTS` en onix-sync. No se cambió ese tercer servicio directamente bajo la autorización limitada a ERPNext/n8n. Esta limitación del verificador se distingue del fallo real de publicación que se describe abajo.

| ISBN | Título | Precio COP esperado al aplicar | Medusa a las 13:57:58 |
|---|---|---:|---|
| 9791387521493 | Los ángeles de la historia | 106.153 | Ausente |
| 9791387521165 | Odisea | 212.668 | Ausente |
| 9791387521455 | La Ilíada | 212.668 | Ausente |

La navegación visitante inicial a la ficha del primer ISBN devolvió 404. La lectura administrativa de las 13:57:58 encontró cero productos Abada y 97 productos totales en el canal Filosófica. Son mediciones actuales, independientes de cortes editoriales históricos. Una muestra de tres libros no certifica la publicación de todo el fondo. Los precios diarios pueden cambiar con la tasa; la comparación debe usar la expectativa nativa del momento.

## Estado editorial actual

La lectura completa por los 610 ISBN, a las 13:59:34 Bogotá, encontró 554 fichas en Directus: 460 `published` y activas, 94 `draft` y 56 ISBN sin ficha. El extractor tiene una asociación activa única `ABADA` → `abada_v1`. Sus 610 registros son 460 `completed`, 149 `error` y uno `interrupted`; no había una extracción Abada en curso al consultar.

Los 149 errores conservan causas concretas: 56 ISBN sin ficha impresa coincidente en la web editorial, 77 sin fecha de publicación, siete sin autores, siete sin páginas, uno sin autores/fecha y uno sin páginas/fecha. El registro interrumpido es ISBN `9788416160068`, detenido con el servicio el 8 de diciembre. No se aprobaron esos datos incompletos ni se reencolaron ISBN directamente en producción. La asociación existe; no hace falta duplicarla. Estas incidencias son independientes del bloqueo 401 de la propagación comercial.

## Bloqueo confirmado y corrección en validación

[Incidencia #190](https://github.com/AsurasDev/libreria-onix/issues/190): los logs estructurados del worker ERP muestran `GET /items/books HTTP 401` tras aproximadamente 90 artículos por ciclo, seguido de `LockNotOwnedError`. Una observación de solo lectura confirmó que una sesión nueva de Directus funcionó a las 13:37:31, tenía vigencia de 900 segundos y a las 13:52:32 recibió HTTP 401 con `extensions.code=TOKEN_EXPIRED`. El cliente no renovaba la autenticación; el lease global también vencía a los 900 segundos. No se deduce una carrera del 422 histórico ni se cambia el backend por esa hipótesis.

El [PR de política #191](https://github.com/AsurasDev/libreria-onix/pull/191) quedó fusionado en `97c0b8857b25c5fcdb4caa127954390092edfd49`, con los tres checks obligatorios aprobados. Clasifica el nuevo cliente HTTP y conserva las pruebas previas, añadiendo el caso nativo ERP existente.

El arreglo de aplicación está guardado en `2772ca2`, rama `codex/abada-commerce-auth`: renovación tras un único 401, login sin bearer caducado, un solo reintento del mismo request y renovación del lease nativo antes de cada petición. Un lease perdido impide enviar peticiones. Las credenciales permanecen únicamente en memoria. No se repiten 403, 422 ni errores de servidor.

`make verify-quick BASE=origin/develop` terminó 0. Pasaron 84 unitarias de scripts y 89 de ERP; esas pruebas no sustituyen integración real. El primer gate se bloqueó porque faltaba c8 en el nuevo worktree; se instaló mediante `npm ci --prefix test/unit-coverage`. La segunda ejecución de `make qa-pr-check BASE=origin/develop` terminó 0 sobre `2772ca2`: cinco coberturas aprobadas, Pact Literaria verificado y tres casos reales sin omisiones aprobados en 154,76 s (recepción Celesa 139,401 s; ERP/token caducado 3,252 s; copias compartidas 11,922 s). El caso nuevo comprobó el rechazo real `TOKEN_EXPIRED`, el login sin bearer caducado y la lectura renovada. El entorno aislado se retiró al terminar. Falta crear el PR de función, aprobar CI y verificar despliegue.

## Pendiente exacto

Completar QA real y gate, crear el PR mediante el wrapper, esperar los tres checks para su SHA exacto, fusionar lo autorizado y verificar el despliegue. Después comprobar que el worker supera el antiguo límite, cotejar publicación/precios de Abada y conservar la recepción/lote existentes. Resolver por separado la configuración del verificador y el texto público «días hábiles» pendiente de la extensión de Filosófica. No declarar la editorial terminada mientras la publicación siga pendiente.

Evidencia privada y sin tokens publicados: `.local-quality/abada-20261211/` en el repositorio compartido; incluye preflight, recepción/lote, huellas, muestras, lectura administrativa, logs estructurados y observación del rechazo por caducidad. Los logs de QA del arreglo están en su worktree aislado.

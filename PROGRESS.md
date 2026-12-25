# PROGRESS

## Literaria: ajustes de diseño sin contenido — 21 de diciembre de 2026

Rama `feat/literaria-ajustes-diseno` desde `develop` (`4b2d38a`). Ajustes de interfaz para que la tienda refleje el diseño validado contra el artefacto de Claude Design «Literaria — Librería independiente». Solo frontend de Literaria; las otras tiendas reutilizan las pruebas compartidas y conservan su comportamiento (expectativas nuevas condicionadas a `/literaria`).

- **Menú:** sin sesión no muestra el contador de Guardados; con sesión muestra el nombre del lector en lugar de «Cuenta» (máx. 14 caracteres).
- **Catálogo completo:** buscador propio (`?buscar=`), filtros de país del autor (`?pais=`), colección (`?coleccion=`) y precio máximo con barra deslizable (`?precio=`, el tope = sin límite), etiqueta de origen en las tarjetas y, al buscar, autores y colecciones que coinciden antes de los libros. Carga continua sin cambios (decisión del usuario: sin paginación numerada).
- **Ficha:** «✓ Añadido a tu bolsa» se mantiene 4 s; cita destacada desde `/store/featured-books` cuando el libro la tiene (Suspense, no bloquea); en el modelo C el botón «Me interesa que lo traigan» ya no aparece en la ficha (decisión del usuario: el interés solo se ofrece con la pregunta al guardar un importado).
- **Diálogos de guardado e interés:** portada con sello ♥/✓, botón de Google con su logo, sin «Ahora no» (se cierra con ×), contador de lectores también en el login de interés, la casilla de aviso pasa a la confirmación (empieza activada) y un paso nuevo `saved` cierra «Solo guardarlo» y el guardado completado tras iniciar sesión.
- **Bolsa:** cada línea muestra «por Autor · Formato · N pp» desde los metadatos del producto (`lib/line-meta.ts`) y el resumen ya no lista el IVA 0 %.
- **404:** número 404 decorativo y barra propia con Autores, Editoriales y Cuenta en el 404 raíz. Se conservan los tres botones (contrato F08: catálogo y búsqueda).
- **No hechos (contenido o backend):** pie en cuatro columnas (faltan contacto, ayuda y redes reales), boletín (el formulario existente no envía a ningún servicio), aviso de términos y privacidad (no existen esas páginas). Ya cubiertos por el código y dependientes de datos: Lectura del mes, mosaico de colecciones, país/peso/origen/género en la ficha, datos de autor y editorial, chips de búsqueda, checkout en pasos y Mi cuenta.
- **Validación:** `npm run test:unit` en literaria (452), filosofica (524) y segundazo (402) aprobado; `tsc` y `eslint src` sin errores; `make verify-quick BASE=origin/develop` aprobado (código 0); `make coverage-unit` para filosofica, inventario y literaria aprobado (literaria 96,84 % líneas, 92,97 % ramas).
- **Bloqueo:** `make qa-pr-check BASE=origin/develop` → `PR bloqueado` en `docker build` porque la sesión no tiene acceso a `registry-1.docker.io` (HTTP 403 del proxy). El plan es `integration` (rutas checkout, local-inventory, store-api; visual de `/bolsa`). No se creó el PR.

Siguiente paso exacto: en una máquina con Docker, `make qa-pr-check BASE=origin/develop`; si la visual de `/bolsa` cambia, `make qa-baselines`, inspeccionar y guardar en el commit; después `make pr PR_ARGS="--draft --fill --base develop"`.

### Fecha de Celesa para Trotta — 17 de diciembre

El commit `17fd071` extiende a Trotta el respaldo de `FECHA_EDICION` de Celesa cuando falta la fecha editorial y coinciden el ISBN del pendiente, el ISBN extraído, el EAN de Celesa y la editorial normalizada. Conserva la fecha editorial existente y registra la procedencia y la importación al usar el respaldo. [Seguimiento #121](https://github.com/AsurasDev/libreria-onix/issues/121).

QA Docker verificó `9788413642574`, La gravedad y la gracia. Directus completó la extracción `e676d3fb-80b8-4896-96ec-83034a64bf5a` y guardó `2025-03-10` con origen Celesa. Akeneo habilitó la ficha con la misma fecha. Medusa publicó el mismo producto que empezó en borrador y la Store API de Filosófica devolvió COP 79.052. La prueba usó una ficha web y portada reproducibles, el worker real, las API nativas de QA y la opción ONIX `BC` aprovisionada en el Akeneo local.

Las 138 unitarias y la validación de impacto local aprobaron. Evidencia en `.local-quality/trotta-celesa-date/publication-qa.log` del checkout `codex/trotta-celesa-date`. Tras el despliegue, la persona operadora puede reencolar primero `9788413642574`, comprobar su publicación en Filosófica y continuar con los demás ISBN del grupo de 202 de Trotta. El lote sigue pendiente en producción.

### Validaciones automáticas de PR — 14 de diciembre

Worktree `codex/pr-validation-triggers` desde `origin/develop`. El parche local de `smoke.yml` deja el smoke manual para despliegues de `main` y `develop` y para `libreria-medusa / production`, cuyo evento de Railway trae un SHA como ref. Otros entornos habilitados conservan su smoke automático. Se actualizó el runbook y se verificó que el parche de workflow y documentación aplica también contra `origin/main`.

`actionlint` y diez casos de la condición del workflow aprobados. `make verify-quick BASE=origin/develop` terminó con código 0 y 721 pruebas aprobadas con Python 3.12 y las dependencias fijadas del gate. El primer intento terminó con `VERIFY_FAIL` por la falta de `psycopg` en el Python del sistema.

La persona responsable confirmó retirar los tres checks obligatorios. El ruleset 29336487 de `develop` conserva la exigencia de PR. El cambio de workflow prepara la fusión de PR internos listos con SHA exacto y excluye `main` y `develop` del CI de calidad automático. Los servicios GitHub de Railway en producción muestran `develop` en su despliegue más reciente. Falta definir el destino de `main` y comprobar el rollout.

### Única skill Celesa: consolidación solicitada — 14 de diciembre

Se reabrió [#227](https://github.com/AsurasDev/libreria-onix/issues/227) para el ajuste posterior del usuario: dejar solo la genérica. Rama aislada `codex/celesa-generic-only` sobre `fffb50a`. Se retiró del SKILL la instrucción de conservar la específica. Instalación global única `~/.codex/skills/incorporar-editorial-celesa` enlazada a la fuente versionada de este checkout; `celesa-filosofica` retirada del catálogo con respaldo privado en `.local-quality/editorial-skill/retired-celesa-filosofica-20261214` de la raíz principal.

La única automatización que apuntaba a la antigua fue actualizada mediante la herramienta oficial: `revisar-bugs-de-carga-de-filos-fica` conserva PAUSED, periodicidad, alcance y thread; usa la genérica y CSV manual. Lectura posterior confirma que no queda la referencia antigua. No se ejecutó ni se reactivó la automatización, ninguna carga o servicio. Trece enlaces de la skill instalada resuelven correctamente. Siguiente paso exacto: validar estructura/quick, commit, gate documental y PR protegido; confirmar fusión y devolver #227 a Done con evidencia.


### Skill general Celesa en implementación — 14 de diciembre de 2026

Seguimiento verificado: [#227](https://github.com/AsurasDev/libreria-onix/issues/227), abierta / In Progress en Librerías Leviathan. Checkout aislado `codex/incorporar-editorial-celesa`, base `a548a3f`; no se modifican los cambios ajenos de la raíz ni el gate de la sesión de webhook Akeneo.

Creada `.agents/skills/incorporar-editorial-celesa/SKILL.md` con dos referencias Markdown. Exige issue antes de implementar, CSV manual, asociación editorial/destinos en ERPNext, integración/extractor y primer resultado público por tienda. Conserva filas rechazadas, metadatos curados, stock local, idempotencia y la skill específica existente. Documenta que el intake automático actual reconcilia catálogo completo: no cargar CSV parcial o de cobertura desconocida por ese camino ni retirar un ISBN presente solo porque su fila fue rechazada. Las futuras tiendas deben existir y admitir el catálogo; la skill no las crea.

Validación estructural 0, trece referencias locales correctas, diff-check 0 y `make verify-quick BASE=origin/develop` 0 documental (pruebas de aplicación no aplicables). Revisión manual de ocho recorridos, sin fingir E2E. Informe `docs/validaciones/skill-incorporar-editorial-celesa-2026-12-14.md`. Siguiente paso exacto: commit, gate documental, wrapper PR a develop y auto-merge protegido tras comprobar SHA/reglas/checks. No se inició ninguna importación ni escritura productiva; #198 ya cerró en el checkout principal, #217 sigue aparte.


### #198: #223 fusionado; volver a validar el ACK sobre la base nueva — 12 de diciembre, 16:25 Bogotá

El PR preparatorio223 se fusionó a develop en e1abb517c9faefe30df24485d4ca0b38452840c3, después de quality-gate, unit-coverage-90 y verify-pr SUCCESS sobre6721e6f. Quick668 y gate668/cobertura0; se creó por wrapper con recibo vigente. La clasificación conserva los25 recorridos nativos completos y ambos Pact. No modificó aplicaciones ni inventario.

La rama `codex/abada-source-read-ack` incorpora esa base conservando f7c29cf. El único conflicto era este registro; se conservan ambos lados. Ejecutar de nuevo quick y gate completos sobre el nuevo HEAD limpio antes del PR de aplicación. El gate anterior12961 terminó2 por tres nodeids futuros, no constituye aprobación. La evidencia focal8 y tsc nativo con/sin tipos0 se mantiene como diagnóstico, no sustituye el gate actualizado. El observador público69588 continúa único; no repetir importación ni activar stock ficticio. #198 sigue Ready hasta fusionar el fix y verificar producción; las tres muestras y el conjunto460/precios actuales son el criterio de cierre.

### #198: ACK de fuentes transitorias en validación

La rama `codex/abada-source-read-ack` parte de `f889e902`. Dos fallos reales de Directus (`ETIMEDOUT`) dejaron fichas completas en `awaiting_sources`, pero la ruta respondió 200 y ERPNext confirmó sus posiciones. La corrección devuelve 503 solo para interrupciones de lectura reconocidas y libera los eventos antes de responder. El job existente recupera primero los `fetch failed` antiguos y permite una sola reconciliación tras 30 segundos para un resultado transitorio conocido; no repite excepciones de escritura desconocida ni aprueba metadatos incompletos. No se repite la importación.

`make verify-quick BASE=origin/develop` terminó 0: backend 428 pruebas/54 suites y gate 666, con los adaptadores seleccionados. El focal nativo de fuentes/API terminó 0, incluyó una respuesta HTTP 503 real ante dos negativas TCP y conservación/recuperación idempotente, y retiró su stack. Detalles en `docs/validaciones/issue-198-source-read-ack-2026-12-12.md`. Medusa generó tres declaraciones nativas en QA; tsc terminó 0 con ellas y sin tipos generados. Falta commit y gate completo antes de abrir PR. Después deben pasar los tres checks sobre el SHA exacto y verificarse la recuperación automática en producción.

No dar #198 por terminada hasta cotejar todas las completas/precios y las tres muestras originales actuales en Filosófica. Los 150 retenidos editoriales y cinco rechazos CSV se conservan aparte. No hay recuperación productiva manual ni stock ficticio. El seguimiento público y la continuidad operativa detallada siguen en el PROGRESS del checkout principal compartido; no duplicar su observador.


### #198: clasificación previa del workflow compartido — 12 de diciembre

El gate del ACK de fuentes falló cerrado: tres nodeids futuros de inventario local de Filosófica no están en develop. El commit de esa funcionalidad8f97379 continúa en otra rama; no se importa para resolver Abada. Este PR preparatorio clasifica únicamente `reconcile-inventory-book.ts` con los25 casos nativos vigentes, los22 de inventario local y sus productores ERP/n8n, conservando cobertura y Pact de ambas tiendas. Las otras fronteras futuras de inventario local conservan su clasificación. No se omite ninguna prueba ni se modifican rutas de producción.

La política focal pasó174 pruebas y `make verify-quick BASE=origin/develop` terminó0. Pendiente: commit, `make qa-pr-check`, PR borrador por wrapper y tres checks exactos antes de fusión. Después actualizar `codex/abada-source-read-ack` desde la base fusionada y repetir su validación completa, antes del PR que cambia el ACK. La recepción29/lote30 no se vuelven a importar. Publicación460 y tres fichas actuales siguen pendientes; #198 no se cierra.

### #198/#217: gate final25 aprobado —12 de diciembre,00:56 Bogotá

Fuentes99da02d:quick0(422backend/665gate/445Lit,ERP/n8n),qa-pr-check0,25/25en269,55s,sin omisiones,PactLit nativo y5coberturas>90tresdimensiones. Regresióncanales14,225s/JUnitprops200,200,200;55anterior95bnoaprobabagate, ahora102snapshots/1856eventosconunaoperaciónfuente. SeisSHAcompilados .local-quality/single-reconcile/native-code-hashes.json. PrerrequisitosERP3,stock9/9,fuentes5realestodos0. QA17808/captura36040terminaron0 yretiraronstack. No otroQAactivo.

Actualizar solo registros, push/wrapperPRdraftaDevelop; verificar3checksdelSHAexacto y fusiónautorizada(automergepuedeejecutarlarepo como218). Luego health/version,hasescompilados,prefijoERPconservado,continuarobservador33681/lector g5:170hasta460másoriginales. Falta publicaroriginales9791387521493/1165/1455 yvalidarpreciosERPpuros/Store/Chrome. Ninguna reimportación,stockficticio ocompraprod.


### #198/#217: corrección focal validada; preparar gate25 —12 de diciembre,00:36 Bogotá

PR218 fusionado automáticamente00:23:01 en dccad6a, cabeza7013d5f/3checksSUCCESS. Rebase app c4c1196+d96dd2f preservó ambos lados de dos conflictos soloPROGRESS. Nueva guarda de local-snapshot: dentro deSKUlock y lockcanónico, liberado antesworkflow para no reacquirirlo anidado. Rechazos genuinos422 conservados sinstockwrite. Unidad nueva fallaantes1/5 ypasadespués6/6. Regresión nativa mantienealtassimultáneas y añadepeticionesduranteventanaSQLreal750ms, conguardasTEST_TARGET/URLmedusa y limpieza deltrigger.

Diagnóstico fijo77226 terminó0, trescasos focalesaprobados conpropsJUnitnative_channel_gap_responses=200,200,200; cadauno compruebaamboshorarios,únicoinventario/variante/saldo2. Stackpropio retirado, no otroQAactivo. Logs .local-quality/single-reconcile/diagnostic-fixed/. No sonaprobación dePR. Planfinal25scenarios/4UI,PactLit,cvebackend/gate/ERP/Lit/n8n,7servicios; códigoaúnguardarsedespuésquick antesgate. Siguiente: quick0,commit,qa-pr-check25exacto,capturanativa porfases/hashcompiled,wrapperPR,3checks/fusión; luegoesperarpublicación460originales. Observador33681/lector g5:170sigueúnico, ningúnimportprodrepetido.


### #198: clasificación del contrato local actual — 12 de diciembre, 00:14 Bogotá

Rama codex/abada-local-channel-policy, base2649086. Clasifica cuatro superficies actuales Literaria (API local-snapshot y tres archivos de pruebas) con22 casos locales existentes +3ERP/Celesa=25. Colección nativa confirmó22IDs/parametros; AST requiere todos los tests públicos y conserva las fronterasFilo futuras para otros productores/conciliadores/guardas. Riesgo sin reducir, sin quitar pruebas. Quick0/664. No código de aplicación; gate formal0 sobreef814ee,664 unitarias y cobertura93,80/90,67/95,83. Recibo válido; wrapperPR y CI pendientes.

Diagnóstico de95b8771 confirmado con cuerpos y SQL:750ms de demora controlada SOLO en restauración de canal QA; dos clientes observaron canales vacíos y recibieron422 mientrasprimeraHTTP200. Transacciones1113/1114 y horas00:11:20,883→21,645, prueba real. Tres repeticiones focales ordinarias antes pasaron, por lo que el fallo es de concurrencia. No backend modificado aún. Appabada-single-reconcile conserva95b y gate5/6fallido, sin PR ni aprobación. No hay stackQA activo después del diagnóstico. Observador33681/lector g5:170 sigue solo lectura, ninguna reimportación. Siguiente: política+gate+CImerge; luego protección por locks de lecturas del canal y regresión controlada, quick/gate25 y publicación hasta originales.

### #198: rechazo OAuth controlado detuvo el primer gate nativo — 11 de diciembre, 23:34 Bogotá

Gate87781 terminó2 y retiró su stack; captura90357 terminó0 sin snapshots porque los seis casos aún no habían arrancado. Cinco coberturas/unitarias y prerequisitos ERP+stock9/9 aprobaron. TCP real: Directus, auth Akeneo y producto Akeneo recuperados con mismo libro y2/3/4 llamadas. Rechazo Directus401/una llamada pasó. El OAuth con esquema falso no Basic responde422 nativo; la prueba esperaba401/403. Se ajustó a mensajes EXACTOS401Directus/422Akeneo y se mantiene una sola llamada, sin aceptar éxito ni modificar app por este resultado. Nueva quick/gate obligatorios. No aprobación parcial.


### #198: responsabilidad por evento preparada — 11 de diciembre, 23:22 Bogotá

Base26490867 tras fusionar PR215. Worktree abada-single-reconcile, rama codex/abada-single-reconcile. Cambio usa eventGroupId nativo UUID solo de la petición; finalmente libera todos los eventos y el subscriber evita esa ejecución duplicada. Eventos posteriores/local/reservas siguen normales; no hay marcador persistente. Recuperación única de lecturas/autenticación ante transporte conocido; HTTP/metadatos/cancelación siguen rechazando y no se reintentan escrituras de negocio. Prueba nativa versionada TCP real + Directus/Akeneo y HTTP401/403 obligatoria en el plan de seis escenarios y PactLit. Quick íntegro activo76437; anteriores fallos de dependencias/lint/narrowing corregidos, no aprobados. Sin otro stackQA. Observador productivo33681/lector g5:170 único y originales aún pendientes. Siguiente: quick0, commit, qa-pr-check y captura nativa por fase; PR wrapper solo si recibo válido.


### #198: clasificación validada antes de corregir — 11 de diciembre, 23:14 Bogotá

Rama codex/abada-inventory-event-policy, fuentes f48df57. Quick0/659 y qa-pr-check0 con recibo ligado al SHA; cobertura gate93,80/90,67/95,83. El baseline candidato23056a7 terminó0: seis escenarios nativos200,84s y PactLiteraria, preparadores9/9; stack propio retirado. No queda activa58526. Se añadieron solo las reglas exactas del subscriber y del futuro script de recuperación de transporte, más prerrequisitos reales; no código de aplicación. Siguiente: PR wrapper a develop y tres checks exactos antes de fusión, luego implementar y validar responsabilidad única/recovery en otra rama.

Observador33681/lector g5:170 sigue único. Corte23:10:52:cursor579/5841,324/460 completed publicados,136 ausentes,150 retenidos; originales pendientes. No reimportar ni forzar snapshots/leases.


### #198: clasificación completa lista para gate — 11 de diciembre, 23:06 Bogotá

El baseline candidato sobre23056a7 terminó0:seis escenarios reales200,84s, cero fallos/omisiones, PactLit consumidor/proveedor y prepruebas locales9/9. Limpió su stack; sesión58526 terminada. Esta ejecución caracteriza ese preparador con appbase221c6913; no acredita otra revisión. Después se clasificó la ruta exacta del futuro test-inventory-source-recovery.cjs (todavía no agregado), sin cambiar la selección del subscriber ni sus prerrequisitos. Quick actual0/659 unitarias.

Siguiente: guardar cambios y ejecutar qa-pr-check del commit final; wrapperPR separado a develop, checks exactos/fusión. Solo después se abrirá el cambio de aplicación y se repetirá el plan sobre su cabecera con prueba nativa de recuperación. La regla no relaja rutas locales ni acepta vecinos desconocidos.


### #198: clasificación previa del subscriber de inventario — 11 de diciembre, 22:51 Bogotá

Las trazas de #213 confirman dos consultas a cada fuente por snapshot, tanto en cuatro casos reales de QA (80 eventos/4 traces) como en producción (8105/7767/10040/14072ms de snapshot.reconcile para9788417301569/1576/1583/1590). El evento de inventario y la petición HTTP reconcilian el mismo artículo. No se presenta esto como causa única de todos los40s; transporte de Directus/Akeneo también registró ETIMEDOUT. No hay reimportación.

Antes de corregir, se clasifica src/subscribers/reconcile-inventory-book.ts, que la base bloqueaba como desconocido. Nueva frontera inventory-events conserva los recorridos ERP/Celesa, PactLiteraria y tres casos locales existentes: altas concurrentes, última unidad/reserva/cancelación y pedido mixto con plazos. Incluye sus prerrequisitos nativos de guardas; un fallo detiene el gate. Pruebas de clasificación verifican que los seis casos existen en el árbol y un subscriber vecino desconocido sigue bloqueado. No se cambia la regla local-inventory ni se omiten sus casos.

Quick final0:657 unitarias del gate. Primer quick falló por una inserción que desplazó tres aserciones de su prueba original; se restauraron en la función original y se repitió íntegro. Siguiente: guardar commit, validar el plan candidato sobre servicios reales/Pact y ejecutar qa-pr-check; PR de clasificación separado y fusión antes de tocar el subscriber. Todavía no hay cambios de aplicación en esta rama.


### #198: gate final del diagnóstico aprobado — 11 de diciembre, 22:00 Bogotá

Cabecera6f70b3c0389cbd5a46d34bbdb44d3964b396d1fc. Quick y qa-pr-check0;383 pruebas backend, coberturas Medusa98,17/91,56/96,26% y ERP96,55/90,38/98,41% (líneas/ramas/funciones). Plan final íntegro:ERP+Medusa, dos casos nativos aprobados4,212s/9,676s, cero omisiones. QA38190 terminó0 y retiró su stack; el lector81093 terminó0. Ocho fases completas en cada uno de cuatro snapshots,80 eventos con correlación real y formatos seguros. Evidencia .local-quality/snapshot-diagnostics/native-phase-proof.json, logs y JUnit.

Se actualizan solo documentos de registro después del gate; las fuentes ejecutables y el plan no cambian, conforme a la excepción de recibo. Siguiente: crear PR por make pr --draft --fill, comprobar checks sobre su cabecera exacta y fusionar a develop con la autorización del pipeline. Luego leer fases productivas antes de corregir comportamiento y continuar hasta los tres originales. El diagnóstico no cierra #198 ni publica por sí solo los pendientes.


### #198: diagnóstico acotado a endpoint y fuentes — 11 de diciembre, 21:54 Bogotá

El gate de 3881cfa terminó 130 por interrupción controlada del único grupo QA 80257, cwd verificado. Su finally retiró su propio stack; Docker no se reinició. La política de la base seleccionaba tres pruebas de inventario local que aún no existen en develop. No se omiten ni se cambia la política. Se conservan sin modificaciones desde la base reconcile-inventory-book.ts, types.ts y su test, y se instrumentan snapshot/route.ts y sources.ts con helper en la frontera ya clasificada inventory-book. AsyncLocalStorage mantiene correlación; no cambia el input del workflow. La espera antes de consultar fuentes todavía puede ser lock o placeholder.

El quick/gate del alcance anterior no acreditan el código final. Siguiente: guardar el nuevo alcance, comprobar el plan calculado por la política y repetir quick y qa-pr-check completos. No crear PR sin recibo vigente. Fuente de verdad productiva sigue siendo el lote 29/30 y los originales pendientes; no importar ni sincronizar manualmente. Informe actualizado docs/validaciones/issue-198-diagnostico-fases-2026-12-11.md.


### #198: diagnóstico por fases preparado — 11 de diciembre, 21:38 Bogotá

Rama codex/abada-snapshot-diagnostics, base60c5919. Snapshot y reconciliación emiten fases correlacionadas seguras, eventos pending a10s y tipo/código de error sin mensajes/credenciales. No cambia reintentos, locks, publicación, precios ni stock. Quick final terminó0:381 unitarias Medusa, más lint/tipos y checks seleccionados ERP/Filo/Lit. Se reutilizan dependencias QA con lockfile idéntico y autoinstalación pnpm en warn para no purgar otra instalación por el path.

Producción continúa en el lote29/30 sin reimportación: checkpoint384,208 de460 completos publicados a21:34:47, tres originales aún ausentes. El observador terminó5 por estancamiento. Se preparó diagnóstico porque también se observaron tres ready→fetch failed→draft, fuentes posteriormente completas y demoras API/ocupación Node; todavía no hay causa CPU única. Comentario de #198: https://github.com/AsurasDev/libreria-onix/issues/198#issuecomment-7642491713, abierta Ready y leído de vuelta.

El primer qa-pr-check terminó2 antes de Docker: faltaba c8 en el worktree nuevo. Backend e inventario superaron90%; Filo/Lit no se ejecutaron y no se aprueban. Se instaló test/unit-coverage con npm ci y su lock versionado; se repite el gate completo.

Siguiente: guardar commit y ejecutar qa-pr-check con el plan íntegro (ERP/Medusa/Filo/Lit, dos Pact, seis escenarios reales). Solo entonces wrapper PR borrador, checks exactos y fusión autorizada a develop. Leer fases del runtime nuevo y corregir la causa verificada; mantener las tres muestras originales como aceptación y nunca repetir CSV ni forzar recuperación productiva. Informe docs/validaciones/issue-198-diagnostico-fases-2026-12-11.md.


### Evaluador de calidad de Akeneo en Railway — 11 de diciembre

El usuario eligió un servicio programado de Railway para recuperar la puntuación. Se definió `Akeneo Data Quality` con la imagen del PIM y las conexiones del Akeneo existente, cada hora al minuto 10. El plan de solo lectura sobre producción propuso crear un servicio, con cero cambios y cero eliminaciones.

QA nativo en Akeneo, MySQL y Elasticsearch reales. Una ficha histórica sin criterios guardó A con la inicialización y una ficha nueva guardó A con la ejecución incremental. El API confirmó ambas notas en `ecommerce/en_US` y la repetición conservó las dos puntuaciones. Una base inaccesible devolvió código 255 y un Elasticsearch inaccesible devolvió 1 al detectar el error de preparación que Akeneo registraba con código 0. Evidencia `.local-quality/akeneo-cron/native-qa.json`.

El PR previo de clasificación [#199](https://github.com/AsurasDev/libreria-onix/pull/199) se fusionó en `2fb90bcc`. Sobre `54e7a07`, `make verify-quick BASE=origin/develop` y `make qa-pr-check BASE=origin/develop` terminaron con código 0. El gate acreditó 100 % de líneas, ramas y funciones de PIM y el escenario real Directus → Akeneo en 2,96 s. Evidencia `.local-quality/akeneo-cron/qa-pr-check.log` y `.local-quality/reports/impact.xml`. El gate reinició otro stack de QA local que compartía el nombre fijo `literaria-quality`, sin efecto en producción.

Siguiente paso: abrir el PR de la implementación, verificar los tres checks del mismo SHA y completar la fusión con la autorización de producción exigida para el despliegue web. La inicialización y activación del cron en producción corresponden a la persona operadora. El procedimiento está en `apps/pim/README.md`.

### #198: prueba cruzada final aprobada — 11 de diciembre, 18:38 Bogotá

Código `74fb2a3`, quick 0 (93 scripts/373 backend). Prueba nativa entre tres procesos con A Filosófica y B/C Literaria aprobada, incluyendo checkpoint con librería, respuesta perdida después de aceptación, stock 2/reserva 1/precio 10.000 COP e IDs sin cambios y sobre-reserva 400. El rechazo previo era un canal Filo ausente en QA: se capturó, se configuró un canal real mediante overlay aislado y se repitió sin cambiar backend ni aserciones. El fixture y daemon se restauraron. Evidencia `.local-quality/cursor-proof.json`, `cursor-qa-channel.json` y `cursor-group-proof-driver-3.log` del worktree.

Se inicia un solo gate exacto tras guardar este registro; no duplicar ni bajar QA. Gate anterior 130 se conserva como interrumpido, no aprobado. PR y despliegue del checkpoint aún pendientes. #205 cerrada con orígenes 200; Abada sigue sin darse por publicada.


### Ajuste de orden detectado antes del PR #198 — 11 de diciembre, 18:29 Bogotá

Vista previa de solo lectura: ordenar por nombre de Item colocaba los 610 Abada en 3.776–5.841, detrás de códigos numéricos de Literaria. Se cambia la clave estable a librería canónica/nombre y se guarda la librería con el último Item. Se interrumpió únicamente el grupo de procesos QA 31634, con cwd verificado en este worktree; su finally retiró su propio stack. Gate anterior 130, no aprobado. Las 93 unitarias de scripts pasan. Se repiten quick, prueba focalizada y gate antes de abrir PR; todavía sin despliegue de checkpoint. #205 permanece corregida y cerrada.


### #198: prueba nativa del checkpoint aprobada — 11 de diciembre, 18:20 Bogotá

En `commerce-durable-progress`, `e056c6f`: quick final 0, 92 unitarias scripts/373 backend. QA full propio arrancó en 755,1 s. Prueba entre tres procesos ERPNext sobre servicios reales: A confirmado; B aceptado por Medusa con respuesta perdida deliberadamente, checkpoint A; proceso nuevo envía B y no A, checkpoint B; tercero solo C, termina y limpia checkpoint. Conserva IDs, stock 2, reserva 1 y precio 10.000 COP; sobre-reserva rechazada 400. Bin y precios ERP iguales. El fixture y el daemon QA se restauraron; no se borraron leases. Evidencia `.local-quality/cursor-proof.json` y logs en ese worktree. No certifica todas las operaciones todavía en curso ni un apagado forzado completo.

Se guarda evidencia en el documento de validación y se inicia un solo gate sobre el commit final. No duplicar QA ni bajar `literaria-quality`. #198 sigue Ready, pendiente gate/PR/CI/despliegue y publicación Abada. #205 ya cerrada tras comprobación productiva de #208; origen público funciona. Sin reimportación ni recuperación manual productiva.


### Recuperación durable de #198 preparada — 11 de diciembre, 18:12 Bogotá

Worktree `commerce-durable-progress`, rama `codex/commerce-durable-progress`, base `b692112` (#208 ya desplegado; #205 cerrada con tabla/marcador presentes y orígenes públicos 200). El puente guarda el último artículo confirmado en DefaultValue nativo y recorre nombres de Item en orden estable. Solo avanza tras ambos snapshots y commit; errores no confirman el artículo incierto. Se mantienen lease/escritor único, 40 s y política HTTP existente. Pasada completa limpia solo el checkpoint; cambios anteriores a su posición esperan la siguiente pasada completa. Documento `docs/validaciones/commerce-cursor-198-2026-12-11.md` registra el límite; no se presenta como cola urgente ni mejora de rendimiento.

Primer quick aprobó (91 unitarias scripts y 373 backend), después se añadió prueba de fallo de commit y se repite antes del gate. QA full propio se está preparando para prueba focalizada de persistencia entre procesos y respuesta perdida después de aceptación, con reserva/stock/precio nativos; no duplicar ese stack. Publicación de Abada todavía pendiente; conservar recepción 29/lote 30 y las 150 incidencias de metadatos aparte. Falta prueba focalizada, commit final, quick/gate, PR/CI y despliegue. Sin recuperación manual ni stock falso productivo.


### Recuperación del esquema de Wishlist — 11 de diciembre, 17:26 Bogotá

La política [#206](https://github.com/AsurasDev/libreria-onix/pull/206) se fusionó en `8b773e143b3ac05fedeb92d97b794ae8bedf2e30` tras tres checks exactos aprobados. El diagnóstico [#204](https://github.com/AsurasDev/libreria-onix/pull/204) se fusionó en `ae9f731ab6fb5b9b54b072dd3fd88912865953e8`; falta observar su versión y resultados productivos.

Corrección separada de [#205](https://github.com/AsurasDev/libreria-onix/issues/205): migración aditiva `Migration20261211010000`, sin editar la histórica y con rollback que conserva tabla y datos. En QA aislado, instalación nueva creó la tabla; se reprodujo el estado de producción (marcador antiguo aplicado, tabla ausente) y `book-origins` respondió 500. El migrador nativo recuperó la tabla y la respuesta pasó a 200. La repetición conservó huellas de once tablas de listas, catálogo, precios, inventario, reservas y canales, y una entrada guardada siguió accesible. No se ejecutó DDL productivo. Evidencia local del worktree `abada-wishlist-schema-fix`: `.local-quality/schema-upgrade-proof.json` y log.

Cinco unitarias de migraciones y cinco contratos Wishlist reales aprobaron; contratos 3,89 s, cero omisiones. El quick anterior mostró 373 unitarias backend aprobadas; se repite tras incorporar develop y antes del gate obligatorio. La suite local usa el adaptador QEMU documentado: no certifica concurrencia de migradores. Siguiente: quick y gate exactos, PR por wrapper, CI/fusión autorizada, y comprobación de esquema/errores/publicación en producción. #198 conserva Ready; no se atribuye toda la saturación a la tabla ausente ni se declara Abada publicada.


### CI de diagnóstico #204: dependencia de unitarias ausente — 11 de diciembre, 16:30 Bogotá

El gate local sobre 1a5e97d terminó 0: coberturas/Pact y tres casos reales en 165,45 s, sin omisiones. Wrapper creó PR #204. CI 48878469275 falló en cuatro unitarias existentes de recepción ERP por ModuleNotFoundError: requests; el adaptador ERP declara que solo necesita stdlib y su deps es true. No fallaron las aserciones del diagnóstico. Se añade requests 2.32.5, versión ya fijada en QA, a las dependencias de medición para que el runner limpio ejecute las mismas pruebas. La instalación aislada con Python 3.12 y solo los requirements declarados aprobó 89 unitarias ERP y 86 de scripts. verify-quick terminó 0, incluyendo 647 unitarias del gate. Se añadió la instalación de esos requirements al segundo job de CI, que corre en otro runner y no recibe paquetes en el artefacto. La segunda ejecución de verify-quick también terminó 0, con 647 unitarias del gate y 371 del backend. Falta repetir qa-pr-check sobre la nueva cabecera; no se omite ninguna suite.

Diagnóstico operativo separado: Directus login 0,944 s; Medusa login 20,803 s, GET de un pedido 36,07 s y ubicaciones 12,765 s. Los tiempos HTTP registrados por Medusa coinciden con la espera del cliente; otras dos lecturas de pedidos terminaron sin respuesta. PostgreSQL tenía diez conexiones idle y ninguna consulta bloqueada en la muestra 16:24:48. Node consumió 3,89 s de CPU en 4,008 s de reloj (16:26:35), RSS ~3,7 GB. Hay saturación de un núcleo en esa muestra, todavía sin atribución a una función concreta. La hipótesis de lock persistente no se confirmó. Sin cambios de backend, datos, límites ni reimportación.


### Issue #198: margen de disco y nuevo corte — 11 de diciembre, 16:04 Bogotá

Se liberaron aproximadamente 3,78 GB de cachés BuildKit QA por ID y 6,31 GB netos adicionales de cachés host de tres copias históricas inactivas. Se comprobaron procesos, directorios de trabajo abiertos y enlaces antes de retirar dependencias ignoradas, V8 raw y caché npm. Se conservaron fuentes, cambios pendientes, informes, LCOV, recibos, dependencias de worktrees activos, contenedores, imágenes y volúmenes. Quedan 15,63 GB libres; la recomendación de 25 GB para la cadena ampliada sigue siendo superior a ese margen. Evidencia en el repositorio principal `.local-quality/abada-20261211/host-qa-cache-cleanup.json` y `cache-*-prune.stdout`.

Corte real 16:02:53: recepción 29 Aplicado, único lote 30 Importado desde 13:28:43; 610 ofertas y cinco rechazos conservados. Stock, otras ofertas y bibliografía mantienen sus huellas. Medusa: 97 productos en el canal Filosófica, cero Abada y las tres muestras ausentes. No se repitió la importación. Cinco lecturas de locks Medusa dieron ausente; no confirman la hipótesis de contención. Diagnóstico 7839035 listo para gate completo, todavía sin desplegar.


### Issue #198: caché de QA liberada y diagnóstico preparado — 11 de diciembre

El usuario autorizó liberar cachés de QA sin afectar otras sesiones y continuar hasta identificar los timeouts/publicación Abada. Se consultaron chats y procesos: Thema y Akeneo ejecutan QA; no se inició otro stack. Se eliminaron por ID dos registros recuperables de un build previo de este chat (5av53ae9zf6vi2zr3hgu7q04n:1,133GB; jt7cmtevgkvy8gm5cf5sqye73:238,8MB), con guarda de último uso45min. Total informado por BuildKit1,3718GB. Contenedores, imágenes, volúmenes y datos de otras sesiones conservados; Docker no se reinició. La disponibilidad fluctúa por los otros QA; última lectura15,7GB/14,63GiB.

Issue198 abierta/Ready confirmada, sin duplicados. Rama aislada codex/commerce-timeout-diagnostics en el worktree abada-commerce-auth, desde develop. Diagnóstico de TimeoutError distingue response_headers/response_body y añade método/ruta sin consulta, payload, credenciales ni excepción original. Mantiene40s y un solo envío para escrituras de resultado desconocido. 86unitarias de scripts y verify-quick BASE=origin/develop aprobaron. Gate, PR y despliegue todavía pendientes; no presentar este código local como activo.

Producción: función real de fuentes ejecutada únicamente en lectura desde backend: OAuth Akeneo1,82s, producto2,12s; Directus libro0,97s y pendiente0,50s. Datos encontrados, sin error de catálogo en los tres Items observados. No se ha demostrado todavía la causa. El código dispara reconciliación directa y eventos de Item/Level con el mismo bloqueo; se contrasta esa hipótesis antes de tocar backend. Tabla workflow_execution sin registros de ese workflow en la última hora; no se usa como prueba de ausencia de ejecuciones.

Siguiente: completar correlación pasiva de bloqueo/petición; cuando quede libre el QA compartido, commit, gate real, wrapper PR y CI exacto del diagnóstico. Identificar la fase/ruta con evidencia antes de corrección funcional; preservar lote Abada29/30 y cinco rechazos. Autorización onix-sync y verificación ya aplicada, no pedirla otra vez. Evidencia en .local-quality/abada-20261211 y logs timeout-unit/timeout-quick del worktree.


### Abada: carga aplicada; corrección de sesión en validación — 11 de diciembre

La recepción CELESA-REC-00029 quedó Aplicado y el único lote CELESA-IMP-00030, Importado a las 13:28:43 Bogotá: 610 ofertas y costos actualizados, cinco códigos rechazados conservados, cero artículos nuevos, retiros o cambios de stock. Se reutilizó el CSV manual del 8 de diciembre y se preservaron sus bytes, la bibliografía y otras ofertas. No repetir esa importación.

La muestra de tres ISBN está confirmada en Directus/Akeneo y todavía ausente en Medusa. Lectura completa de las 13:59:34: 460 fichas Abada publicadas/activas en Directus, 94 borradores y 56 sin ficha; no son totales publicados en la tienda. La asociación única ABADA → abada_v1 está activa. El extractor conserva 149 errores (56 sin coincidencia, 93 con metadatos ausentes) y una interrupción, ISBN 9788416160068. No se reencolaron ni aprobaron datos incompletos. Se confirmó la causa del bloqueo: una sesión real de Directus duró 900 segundos; a las 13:52:32 devolvió 401 TOKEN_EXPIRED. El worker reiniciaba tras unos 90 artículos y después perdía su lease de Redis. Issue #190 abierta y Ready. No es evidencia del 422 histórico ni requiere cambiar el backend.

PR de política #191 fusionado en 97c0b885, con los tres checks obligatorios aprobados. La rama aislada codex/abada-commerce-auth incorpora esa base y prepara renovación de autenticación con un solo reintento y mantenimiento del lease nativo. Las 84 pruebas de scripts y 89 de ERP pasaron; verify-quick también terminó 0. La regresión de Directus real en QA aún debe ejecutarse: no se presenta como aprobada.

El usuario autorizó iniciar Colima y continuar; colima start informó que ya estaba activo. Se consultó la otra sesión: su QA local terminó y está esperando CI; Docker no tiene contenedores y hay 18 GiB libres. No se reinició Docker ni se tocó su trabajo. Arreglo guardado en 2772ca2. El primer gate se bloqueó por c8 ausente en el worktree; instalado con npm ci, el segundo terminó 0 sobre 2772ca2: cinco coberturas aprobadas, Pact Literaria y tres casos reales sin omisiones aprobados en 154,76 s. La regresión de JWT caducado recibió TOKEN_EXPIRED y renovó la lectura. Docker aislado se retiró al terminar. Siguiente: guardar este registro, wrapper PR, CI del SHA exacto y fusión autorizada. Después verificar despliegue, avance del worker y publicación de Abada sin reimportar. CELESA_STORE_ENDPOINTS sigue pendiente y separado de este arreglo; no se modificó onix-sync directamente. Evidencia privada: .local-quality/abada-20261211 en la raíz compartida. La extensión local de Filosófica sigue conservada en su propio worktree.

### Abada: clasificación previa del cliente HTTP de comercio — 11 de diciembre

La carga autorizada Abada ya está aplicada en producción (recepción29/lote30:610válidas,5rechazos auditados,cero stock). La publicación sigue bloqueada por HTTP401 de Directus en el worker ERP; JWT medido900segundos y ciclos reinician tras~90/5231artículos. Issue190 abierta,bug,ProjectReady verificados. No es evidencia de carrera ni del422 dePR21. Caducidad precisa pendiente de prueba temporizada del cuerpo; no se alteró backend.

Este cambio solo clasifica la futura ruta explícita apps/inventario/scripts/commerce_api.py como frontera ERP/Medusa y Celesa/n8n, con los casos reales de canales y recepción ya exigidos a commerce_bridge.py, y añade también el caso nativo ERP existente que ejercitará la renovación contra Directus real. No amplía comodines ni quita validaciones. La función se prepara aparte en codex/abada-commerce-auth; debe incorporar primero este PR fusionado. Colima detenido; no se reinició. Las pruebas de aplicación del arreglo requieren Docker y permanecen pendientes.


### Clasificación previa del evaluador de Akeneo — 11 de diciembre

La rama `codex/gate-akeneo-quality` clasifica las tres rutas del servicio programado. Cada una selecciona cobertura del PIM y el caso nativo de catálogo con Directus, Akeneo y onix-sync. Las rutas vecinas conservan el bloqueo del gate.

En `f09c60c`, las pruebas de selección aprobaron 159 casos y `make verify-quick BASE=origin/develop` aprobó 647. `make qa-pr-check BASE=origin/develop` terminó con código 0 y cobertura del gate de 93,79 % líneas, 90,55 % ramas y 95,83 % funciones. El PR de política selecciona el harness. La prueba nativa del evaluador corresponde al PR de función.

[PR #199](https://github.com/AsurasDev/libreria-onix/pull/199) abierto en borrador contra `develop`. Siguiente paso: fusionar la política tras los tres checks requeridos y actualizar la rama `codex/akeneo-quality-cron` desde `develop` antes de abrir el PR del servicio.

### Gate para inventario local en ambas librerías — 10 diciembre

PR previo de clasificación separado de la funcionalidad: añade recorrido local-inventory para CSV ERP, identidad/stock local Medusa, variantes y entregas de Literaria/Filosófica. Selecciona ambos consumidores Pact, ERP y dos tiendas reales, y casos de aislamiento/concurrencia/recorrido. Mantiene los recorridos previos de migración y checkout. No habilita stock ni toca producción. Rama codex/gate-local-bookstores; la funcionalidad se prepara en codex/filosofica-local-inventory sin mezclar cambios de otras sesiones. Pendiente quick/gate/PR/CI/merge; la rama de función debe actualizarse después.

### Codificación Celesa: gate aprobado para129237f — 10 diciembre

make qa-pr-check BASE=origin/develop terminó0 (sesión5958) sobre129237fa08bf52ee0573ee6bccebb2e40a5d94e7: cinco coberturas ≥90 %, escenario crítico con siete proveedores reales aprobado en138,77s, Pact Literaria. verify-quick38723 también0. Fuentes sin cambios; recibo .local-quality/pr-receipt.json en worktree celesa-valid-rows. La prueba exige Niñez y PIÑERO hasta Directus y conserva rechazos, idempotencia y retiro real. Siguiente: commit documental de este resultado, wrapper PR a develop, CI exacto, merge y verificar runtime; después recuperar mismo lote28 con derivado UTF-8 guardado y cotejado, conservando original y adjunto anterior. Producción aún Bloqueado; no se ha repetido la importación. Incidencias185/186 Ready confirmadas.


### Codificación Celesa confirmada; corrección focal en validación — 10 diciembre

La comparación nativa del derivado del lote28 confirmó1605filas/ceroerrores pero celdas alteradas: PIÑERO → PIŃERO. Frappe File.before_insert reabre el archivo y prueba windows-1250 antes de windows-1252; no es equivalente al parser Celesa que reconoce cp1252. No se permitió reintentar datos alterados. Incidencia185 (codificación) y186 (permiso de Item Price ya corregido, recuperación pendiente), separadas de cualquier fallo externo de Celesa.

Nueva rama aislada codex/celesa-utf8-derivatives desde origin/develop991c5e2. Cambios: derivados UTF-8 conservando las celdas y original; regresión unit UTF8/BOM/cp1252; recorrido real existente exige Niñez en título y PIÑERO en source_metadata de Directus. Guía aclara Purchase Master Manager y comprobación de permisos efectivos. verify-quick sesión38723/log celesa-utf8-quick.log activo; sin otro QA ni contenedores activos al iniciar, Docker29.2.1 responde,17GiB libres. No reiniciar/prunar Docker. Pendiente quick0, commit/gate, PR wrapper, CI/merge y despliegue verificado; luego regenerar solo el derivado del MISMO lote28 mediante File nativo, conservar derivado anterior y original, comprobar todas las celdas antes de ci.retry. No publicar con venta deshabilitada ni modificar backend.


### Gate aprobado para filas válidas y bajas Celesa — 10 de diciembre

El gate de c3866a3a9ecfc57b5e7a8f3966a5d0d6d5c500dc terminó 0 (sesión 10270): seis coberturas >90 %, dos escenarios reales aprobados en155,83s y Pact Literaria/n8n verificados. Recibo vigente en .local-quality/celesa-valid-rows/.local-quality/pr-receipt.json. verify-quick17037 terminó0. No se cambió backend ni se desactivó el limitador; los503 anteriores siguen sin causa confirmada y no ocurrieron en este gate. El escenario verifica conservación administrativa, stock0/proveedorfalse/backorderfalse y ausencia pública tras el retiro. Siguiente: commit solo documental de resultados (exención RECORD_DOCUMENTS), push con hook, wrapper make pr --base develop --draft --fill, tres checks CI por SHA exacto, merge autorizado y verificación de despliegues antes de reintentar CELESA-REC-00027. Producción sigue sin aplicar este ajuste; baseline1605ofertas Trotta/Filo,4236otras y bajas esperadas0. No duplicar QA.


### Baja Celesa comprobada en servicios reales; corregida expectativa del test — 10 diciembre

Diagnóstico24499 terminó1 en607,96s: pasó publicación, actualización COP y Desk con errores por fila; falló al esperar un SKU agotado todavía publicado. Consulta administrativa real mostró el MISMO producto en draft/awaiting_availability, variante conservada y allow_backorder=false. La política existente despublica un libro solo Celesa al perder disponibilidad; no se tocó backend. La prueba ahora exige además inventario gestionado, proveedorfalse, niveles0 y ausencia del SKU en Store API. Su aserción nueva se ejecutó sobre ese retiro real en QA y pasó; el verificador ONIX devolvió confirmed para Medusa/tienda. Evidencia .local-quality/celesa-valid-rows/.local-quality/qa-withdrawal-admin-proof.json; diagnóstico anterior en provider-diagnostic-retired. Esto no sustituye el gate por el nuevo commit.

Se añadió al escenario diagnóstico de errores Directus (código/servicio/motivo), sin reintentos ni omisiones. El503 previo sigue sin causa confirmada; no se desactivó el limitador. Lectura productiva previa: TROTTA/Filosófica tiene1605ofertas, todas presentes como ISBN válidos en el original; bajas esperadas0. Referencia hashes de otras4236ofertas, Bin y metadatos en production-preservation-before.json. Producción sin reintentar. Siguiente: verify-quick, commit, gate continuo con caffeinate, PR/CI/merge y despliegues antes de reintentar el original.


### Gate69d015b terminado2; diagnóstico del503 en curso — 10 diciembre

La sesión74350 terminó2. Seis coberturas y comprobaciones de componentes aprobaron; integración:1fallo/1aprobada en109,20s. Falló POST Directus /items/book_supplies HTTP503 al clonar bibliografía (línea201), después de validar filas mixtas, ausentes y repetición en ERP. Evidencia .local-quality/celesa-valid-rows/.local-quality/failed-69d015b, incluidos logs de proveedores. No hay recibo ni PR. El503 no apareció en el logger Directus; el código de la imagen12.1.1 tiene handlePressure antes del logger y puede emitir SERVICE_UNAVAILABLE(api, Under pressure). Es hipótesis hasta capturar cuerpo. Nueva ejecución focal con plugin diagnóstico y caffeinate activa sesión24499, log provider-diagnostic-continuous.log; siete proveedores reales, fuentes sin cambiar, sin aprobación implícita. No duplicar QA ni tocar stacks PIM ajenos. Diagnóstico anterior archivado en provider-diagnostic-paused. Producción sigue sin desplegar ni reintentar CELESA-REC-00027.


### Diagnóstico terminado sin aprobación; preparar gate continuo — 10 diciembre

PID95685 terminó con fallo en test_celesa_intake.py:225 al esperar verificación confirmed (1325,84s de tiempo monotónico). No capturó503 Directus; no se confirma la causa del503 del gate original. La recepción QA se aplicó y verificó Directus/Akeneo, pero venció tras el salto de reloj observado. Logs preservados en .local-quality/celesa-valid-rows/.local-quality/provider-diagnostic, incluidos Medusa/DB/tienda. No hay recibo, PR, despliegue ni reintento productivo. No cambiar backend por una hipótesis. Siguiente: guardar documentación, ejecutar make qa-pr-check BASE=origin/develop desde un entorno limpio con caffeinate (sin relajar pruebas), capturar logs si falla y continuar solo con recibo válido.


### Diagnóstico afectado por salto de reloj — 10 diciembre, 07:23 Colombia

El escenario focal de fcb03a6 superó la creación de book_values y alcanzó publicación controlada: Directus/Akeneo confirmados. Mientras corría, el reloj observado pasó de ~03:09UTC a12:23UTC; la recepción QA quedó Aplicado con verificación expired, informe previo03:08 y revisión12:23. Medusa registró timeouts del pool a12:23, sin bloqueos de transacción observados en PostgreSQL. No se atribuye el503 anterior a esa causa ni se modifica backend. Esta ejecución no puede aprobar producción. PID95685 sigue recogiendo el resultado; logs en provider-diagnostic-run.log y se conservarán los proveedores antes de limpiar. caffeinate -i ligado a ese PID evita una nueva suspensión automática durante la prueba. No reiniciar Docker ni tocar los stacks PIM ajenos.


### Diagnóstico focal activo — filas válidas y bajas Celesa

El gate95791 de fcb03a6 terminó2: coberturas aprobadas, pero integración falló por Directus503 al crear book_values y timeout posterior en books. No hay recibo ni PR aprobado. Evidencia archivada en .local-quality/celesa-valid-rows/.local-quality/failed-fcb03a6. No se atribuye aún la causa al backend ni a una carrera. Diagnóstico focal con los siete proveedores reales activo en PID95685, script .local-quality/diagnose-celesa-real-providers.py y log provider-diagnostic-run.log dentro del worktree. Captura cuerpo de errores Directus y logs antes de limpiar; no modifica respuestas ni sustituye el gate. No duplicar QA ni tocar stacks Akeneo ajenos. No hay despliegue de este ajuste ni reintento productivo todavía.


### Reintento de verificación sin repetir bajas — 9 diciembre

La auditoría de reintentos detectó en el cambio todavía no desplegado que `_retry` bajaba Aplicado a Pendiente al vencer la verificación, permitiendo otra conciliación. La regresión ahora llama el reintento real y comprueba que mantiene Aplicado, conserva rechazos/retiros y solo encola dispatch después del commit; process_receipt toma su ruta de lectura sin importar o retirar de nuevo. verify-quick87526 terminó0 y las88unitarias ERP aprobaron. El gate49830 de a4e8028 se interrumpió y limpió únicamente su proyecto QA antes de ejecutar los escenarios; no cuenta como aprobación. Se conserva el stack ajeno de Akeneo. Pendiente nuevo commit/gate y CI antes de producción.

### Preparación de retiro corregida; nuevo gate requerido — 9 diciembre

El análisis de solo lectura del original de CELESA-REC-00027 confirma TROTTA, 1.605 filas válidas y45 rechazadas; SHA coincide. El gate de9f031f8 se interrumpió voluntariamente (73710 terminó2), sin aprobación: sus seis coberturas aprobaron pero faltaba integración. La preparación del caso mixto ahora deja ambas ofertas disponibles antes de exigir un retiro nuevo. verify-quick de esa corrección terminó0 (23717). Se guarda nuevo commit y se repite el gate; no se reutiliza el recibo ni se declara desplegado.

### Recepción Celesa: autorización productiva y nuevo ajuste de filas/ausentes — 9 diciembre

El usuario autorizó expresamente configurar en producción ERPNext y n8n y verificar la primera carga, y después autorizó probar con archivos existentes. Esto sustituye la reserva anterior para esas operaciones de esta recepción. Configuración realizada: ocho destinos derivados de ofertas y últimos lotes importados (seis Literaria, Trotta/Abada Filosófica), cuenta técnica sin System Manager (Stock Manager + Item Manager; Stock Manager solo no tenía escritura de Item), claves de sitio y tres variables n8n mediante stdin, sin exponer ni guardar secretos locales. Intentos previos de permisos se revirtieron antes del commit. Función habilitada; n8n deployment 0c5e9cd5-66b5-4102-b5ef-44fb09aef517 SUCCESS. Verificación n8n con HOME=/home/node confirmó CelesaIntake05 activo, autenticación ERP200 con identidad correcta y rechazo403 de webhook sin credencial. CLI con HOME root consultaba otra base: no usar su lista vacía como fallo de activación. ERP ocho perfiles y claves comprobados; Filosófica HTTP200 sin fichas observadas aún. Trotta/Abada conservan la política comercial de lotes previos (venta deshabilitada); aplicar oferta no acredita publicación. Evidencia de configuración/monitoreo en .local-quality/celesa-intake/.local-quality/activation-*.json y filosofica-monitor-latest.json.

Nuevos requisitos explícitos: aceptar filas válidas del CSV y conservar rechazadas por línea/ISBN/motivo; retirar por ausencia únicamente ofertas Celesa de la editorial/librería, propagando indisponibilidad a Medusa, conservando stock local/otros proveedores. Un ISBN válido presente con precio/título incorrecto se considera presente y no se retira. Los originales duplicados no deben reaplicar bajas contra catálogos posteriores. El usuario comunicó una recepción bloqueada por ISBN malformados; pendiente correlacionar ID y reintentar una vez desplegado el ajuste validado.

Trabajo aislado .local-quality/celesa-valid-rows, rama codex/celesa-valid-rows, base origin/develop d3d67b0. Fuentes en desarrollo: intake, resumen Desk, verificador onix, unitarias, escenario real y skill/guía. 24 unitarias intake y 11 del verificador aprobadas; no sustituye gate. Primer verify-quick falló por falta de eslint en worktree nuevo; npm ci catálogo terminó0 y repetición iniciada con log .local-quality/valid-rows-quick.log. Sin QA ajeno activo; stack akeneo-compatibility intacto, no reiniciar Docker. Siguiente: terminar verify-quick, escenario focal con servicios reales (filas mixtas/rechazos/repetición/retiro Medusa), commit y qa-pr-check contra develop, wrapper make pr y tres checks del SHA antes de merge. No desplegar código no validado ni ejecutar el fragmento de prueba anterior como catálogo completo.

Verificación final de fuentes: make verify-quick BASE=origin/develop terminó0 (sesión92921), incluidas 88 unitarias ERP, 121+2 catálogo, 21 n8n, 606 gate y 371 backend, además de lint/tipos y pruebas Literaria. Skill quick_validate y git diff --check aprobaron. Dos fallos iniciales por dependencias ausentes se resolvieron instalándolas; un mock de la unitaria no interceptaba el módulo cacheado al correr toda la suite y se corrigió el parche, manteniendo sus aserciones. Fuentes congeladas para guardar commit y ejecutar qa-pr-check (dos escenarios, siete servicios); no es aprobación del gate todavía.

### Gate Linux aprobado sobre e79f08a — 9 diciembre

Sesión 47817 terminó 0; recibo impact + coverage para e79f08a9d3b2189e5d93801d88e90f8d8254edf6, fuente limpia. Cinco escenarios reales aprobados en 175,39 s y ambos Pact con proveedores reales. Seis coberturas sobre 90 %; 606 unitarias del gate aprobadas. El preparador usó el lector privado de tools y completó la ruta sin relajar0600. Focal Linux ya prueba UID distinto EACCES y lector correcto. git fetch confirmó develop estable en b034390; no hay cambio de base pendiente.

Solo actualizar documentos de registro tras el recibo y comprobar incremento documental. Siguiente: commit, push a #180 con pre-push, actualizar descripción y seguir CI nuevo exacto. Runs fallidos de 0dc68f3 no sirven para estas fuentes. No declarar merge/activación ni tocar producción mientras falten los tres checks.

### Preparador privado listo para gate — 9 diciembre

verify-quick sesión 98913 terminó 0. Dos pruebas focales de lectura/preparación aprobadas; prueba real de permisos Linux confirmó EACCES para UID distinto y lectura tools sin cambiar 0600. El arreglo es exclusivo de test/quality/extras.py y su prueba; aplicaciones/backend sin cambios. Guardar en commit y repetir qa-pr-check antes de actualizar #180. CI del SHA anterior fallido no autoriza merge.

### Corrección de lectura privada del fixture en Linux CI — 9 diciembre

Intento 2 del run 48386566575 terminó FAILURE (quality-gate 18m11s; verify-pr fallido). El problema npm se superó: construyó imágenes y preparó servicios. Falló antes de los escenarios en prepare_celesa_intake, extras.py:129, al leer desde el host .local-quality/fixture.json, generado 0600 por Medusa; PermissionError en Linux. Log .local-quality/intake-ci-attempt2-failed.log. No es fallo del backend ni de aplicación; no se relanza sin corregirlo.

Se sustituyó la lectura host por read_private_runtime(compose, '/runtime/fixture.json'), lector existente dentro de tools, sin chmod ni permisos más amplios. La unitaria ya no proporciona un fixture host y exige lector tools, salida sin token cliente y overlay con identificadores públicos; dos focales aprobadas. Prueba real aislada en volumen Docker Linux: archivo UID0/modo0600, UID12345 obtiene EACCES, lector real tools obtiene JSON y conserva0600. Volumen propio efímero eliminado; evidencia .local-quality/intake-private-fixture-proof.json. Un primer intento sobre bind de macOS no aprobó como reproducción negativa; no se presenta como prueba Linux. No se tocó producción ni stack ajeno.

Fuentes modificadas en extras.py y su prueba, aún sin commit. Siguiente: verify-quick, commit y nuevo qa-pr-check; no reutilizar recibo de 1a38058 tras el cambio. Después push al mismo #180 y CI sobre nueva cabecera exacta. PR sigue borrador con 0dc68f3 y CI fallido; no fusionar ni declarar finalizado.

### Gate definitivo aprobado — 9 diciembre

Sesión 36360 terminó 0 sobre 1a380580b07aa5944f5e803e30bb7f278ebd3258. Recibo impact + coverage emitido. Cinco escenarios reales aprobados en 148,85 s; el de Celesa duró 123,462 s e incluye ahora outbox nativo a pending_books, una solicitud por ISBN con dos destinos, alias/metadatos/lote correctos y repricing hasta navegador. Ambos Pact verificados con proveedores reales. Seis coberturas de líneas/ramas/funciones sobre 90 %, 606 unitarias del gate aprobadas. Árbol fuente limpio; git fetch confirmó base develop sin cambios en b034390. No hay carga ni enriquecimiento real de una web editorial en esta prueba.

Solo documentos de registro se actualizan tras el recibo. Siguiente: commit documental y push con pre-push, actualizar descripción #180 y seguir CI nuevo sobre cabecera exacta; tres SUCCESS antes de ready/merge. No modificar fuentes ni reutilizar CI cancelado anterior. Despliegue/configuración productiva todavía no acreditados.

### Selector final listo para gate — 9 diciembre

verify-quick sesión 76169 terminó 0 después de corregir el guardrail. Focales de impacto+guardrails 159/159; plan de base y ampliado idéntico para todo el PR. Guardar selector, pruebas y registros en commit y validar ese SHA con qa-pr-check. La aplicación no cambió; se conservan aserciones nuevas de outbox y actualización de precio. PR #180 sigue en borrador, CI anterior cancelado. No sustituir el gate pendiente por los checks rápidos.

### Guardrail actualizado y pruebas focales aprobadas — 9 diciembre

verify-quick final (64391) devolvió VERIFY_FAIL: 605 pruebas aprobadas y un guardrail aún esperaba que commerce_bridge.py seleccionase solo erp-channel. Se actualizó su matriz para exigir exactamente ['celesa-intake','erp-channel']; mantiene igualdad estricta y el resto de expectativas. Impacto + guardrails: 159/159 aprobadas (84378). El plan completo con selector de base y selector ampliado es idéntico: cinco rutas/casos y siete servicios; evidencia scratch prior-celesa-plan.json / extended-celesa-plan.json. No se autoriza el PR con su propia política. Pendiente repetición de verify-quick y gate en el commit final, incluyendo la nueva aserción del outbox. No marcar terminado ni reutilizar recibo.

### Dependencias directas del gate cerradas — 9 diciembre

Selector final: ocho fronteras conocidas añaden celesa-intake sin quitar rutas previas: catalog.py, bookstores.py, commerce_bridge.py, commerce_policy.py, server.mjs, celesa-status.mjs y clientes Directus/Akeneo. Setup conserva su selección existente. 118 pruebas focales de impacto aprobadas, incluidos ocho nuevos casos aislados y el caso de fronteras mixtas actualizado para exigir tienda. El incremento no crea una lista genérica de scripts: rutas desconocidas siguen bloqueadas. Aplicación y backend no cambian. verify-quick del selector intermedio terminó 0 (76633), pero el selector final requiere la repetición antes del nuevo commit/gate.

### Cierre del selector de impacto Celesa — 9 diciembre

Auditoría con plan_paths confirmó hueco de selección aislada: src/celesa-status.mjs y server.mjs solo elegían onix-event; catalog.py solo erp-channel. Se amplió la política para que esos tres archivos seleccionen también celesa-intake, conservando sus rutas previas, siete servicios y Pact. 113 pruebas focales de política aprobadas (incluidos tres casos nuevos). Estas rutas ya estaban clasificadas por la base, no bloqueadas/desconocidas: el incremento se incorpora al PR funcional #180 y no habilita rutas para aprobarse a sí mismo. La política de la base ya selecciona el recorrido Celesa del cambio completo por ERP/n8n y seguirá siendo la usada por el recibo.

Gate 59518 interrumpido de forma controlada en su propio PID 90969 para guardar el selector final antes de repetir; terminó código 2/KeyboardInterrupt, con cleanup del proyecto literaria-quality. No es aprobación ni fallo de aplicación. Stack ajeno intacto. Fuente modificada: nuevo commit y gate obligatorio. El escenario conserva la aserción nueva del outbox/alias y la de repricing; todavía debe verificarse en su revisión final. PR remoto 74a62ce y CI 48375356872 cancelado, sin merge.

### Auditoría de primera solicitud bibliográfica — 9 diciembre

Antes del merge, la auditoría detectó que el escenario no afirmaba el primer salto de un ISBN nuevo desde ERPNext al pending_books de Directus: la prueba positiva de publicación prepara bibliografía de forma controlada. Se canceló CI 48375356872; confirmado completed/cancelled, no aprobado, sin fusión. Se añadió al escenario real la comprobación del outbox nativo: una solicitud por ISBN incluso con dos destinos, editorial/alias y metadatos fuente CP1252, lote e item ERP correctos y estado pending (no enriquecido). Incluye alias de una segunda editorial. La matriz de la skill exige esta evidencia. Aplicación/backend sin cambios.

verify-quick activo sesión 80536, log .local-quality/intake-outbox-quick.log en celesa-intake. Siguiente: recoger; commit y nuevo qa-pr-check, sin reutilizar recibo anterior porque cambió el escenario y una referencia de la skill. Si pasa, actualizar #180 y comprobar los tres checks del nuevo SHA. Producción no modificada.

### Gate de precio corregido aprobado — 9 diciembre

Sesión 45233 terminó 0. Recibo emitido sobre 0d1307693dc4ea7817837d463bec738fdedcb818: cinco escenarios reales en 155,98 s, ambos Pact verificados y seis coberturas sobre 90 %; inventario 96,31/90,08/98,31. Se inspeccionó la ficha QA con el segundo PVP (22 EUR), precio actualizado 88.550 COP y 15 días hábiles; el informe y Desk confirmaron las cuatro etapas. 598 unitarias del gate y 371 del backend aprobadas, verify-quick previo código 0. Producción intacta. Solo documentos de registro cambian tras el recibo.

Siguiente: commit documental, push a PR #180 con recibo vigente, seguir quality-gate/unit-coverage-90/verify-pr en la cabecera nueva exacta. Si aprueban y GitHub permite, ready y merge --match-head-commit. Consultar despliegue automático en lectura; no activar secretos/configuración ni afirmar primera carga productiva.

### Corrección de formato en la regresión de precio — 9 diciembre

Gate 23564 sobre 9614fb5 terminó código 2: 4 aprobados y 1 fallido en 174,88 s. La recepción confirmó las cuatro etapas del precio actualizado, pero la aserción de navegador esperaba 88.550.0 en vez de 88.550 por formatear un float sin quitar decimales. Se cambió solo el formato esperado a pesos enteros; no se relajó la igualdad del precio ni se modificó la tienda. Evidencia registrada, producción intacta. verify-quick activo sesión 54617, log .local-quality/intake-format-quick.log. Siguiente: recoger resultado, commit, nuevo qa-pr-check BASE=origin/develop; no empujar hasta recibo nuevo ni reutilizar el de 2e6ba3b. PR #180 sigue borrador con cabecera remota anterior y CI cancelado.

### Corrección de expectativa de precio antes de merge — 9 diciembre

Se canceló el run 48365011431 del PR #180, aún borrador, al detectar que los casos de verificación diarios usaban Item Price, potencialmente anterior al CSV actualizado. No se fusionó. Ahora expected_sale_price usa commerce_policy.suggested_price (la misma función del worker) con PVP/costos actuales y FX vigente, en solo lectura. La unitaria fuerza proyección vieja y verifica precio nuevo, tasas ausentes/vencidas y precio manual aprobado. El escenario real añade actualización de PVP de libro ya publicado, comprueba expectativa mayor y propagación a Medusa/ficha. No modifica el backend ni la política de cálculo real.

85 unitarias ERP aprobadas. Cobertura inventario 96,31 % líneas / 90,08 % ramas / 98,31 % funciones aprobada. verify-quick sesión 12158 terminado 0. Fuente modificada después del recibo de 2e6ba3b: no reutilizarlo ni empujar todavía. Siguiente: commit de la corrección + guía/skill, nuevo qa-pr-check BASE=origin/develop; solo tras aprobar, push a #180 y seguir el nuevo run/SHA. PR conserva cabecera remota 7598db8 hasta ese push. Sin escrituras productivas.

### Gate completo aprobado sobre 2e6ba3b — 9 diciembre

Sesión 7955 terminó 0. make qa-pr-check BASE=origin/develop emitió recibo impact + coverage para 2e6ba3b7d86493193bf16ddc0b7b933ed77a60dd. Cinco escenarios reales aprobados en 147,11 s, Pact de Literaria/n8n verificados con proveedores reales y seis coberturas sobre 90 % en líneas/ramas/funciones. El escenario propio aprobó archivo privado, rechazo público/enlace externo, errores de configuración nativa, alias/múltiples destinos, conservación, concurrencia, publicación controlada a 93.000 COP/15 días hábiles, Desk legible y HTML escapado. No es carga real ni prueba de una web editorial.

Solo se actualizan documentos de registro después del gate. Siguiente: commit documental, push con recibo vigente y wrapper make pr BASE=origin/develop PR_ARGS="--draft --fill --base develop". Confirmar los tres checks en la cabecera exacta, ready y merge con --match-head-commit. Después verificar despliegue automático sin escrituras directas. Activación/configuración productiva sigue reservada a persona operadora; guía y skill entregan ese paso explícito.

### Correcciones para el gate definitivo — 9 diciembre

Gate 90110 fue terminal: cuatro escenarios aprobados y uno fallido en la expectativa de texto del test HTML (el ISBN normalizado quita espacios). La captura nueva verificó el resumen legible y la muestra confirmada. Se mantuvo la prueba de escape, sustituyendo su entrada por <img/src=x>, con aserción de texto literal y cero img. No hay PR funcional abierto.

Tras finalizar ese gate se corrigieron en fuente: tratamiento de Frappe.ValidationError como bloqueo visible (se confirmó que no hereda ValueError), mapa de líneas físicas derivadas→originales para celdas multilínea (reproducción IndexError previa y regresión aprobada) y rechazo de archivos públicos/enlaces externos antes de leerlos. El escenario real incluye ahora política comercial inválida y archivo público sin crear lotes. 85 unitarias ERP aprobadas; verify-quick sesión 85626 terminó 0 (antes del último guard de privacidad, que tiene su unitaria aprobada y será validado en el nuevo gate). Mantener descarga manual y datos curados.

Siguiente: guardar este ajuste en commit y ejecutar make qa-pr-check BASE=origin/develop, sin otro QA activo. Validar primero el gate de ese SHA, luego abrir PR con wrapper y completar tres checks/merge. Nunca usar f7ee684 como validación de las fuentes corregidas.

### Recorrido real completo aprobado antes del commit — 9 diciembre

El escenario focal .local-quality/intake-focal-final.log aprobó 1/1 en 86,58 s con n8n y siete servicios reales. Recepción CELESA-REC-00067 / lote CELESA-IMP-00068: ISBN sintético 9798230743651, precio ERP/Medusa/ficha 93.000 COP y 15 días hábiles. La evidencia automática guardada confirmó Directus, Akeneo, Medusa y ficha pública; navegador validó ficha y Desk. No es carga ni stock real de producción ni prueba de scraping de una web editorial. Se inspeccionaron capturas QA. Ensayos previos detectaron Host inválido en Chromium (retirado), variable store sobrescrita en test (corregida), respuesta 202 con formato incorrecto para n8n 2.35 (corregida desde código instalado) y creación de maestro desde alias al repetir setup (ensure_publisher ahora reutiliza alias y rechaza conflictos). No se presentan los ensayos fallidos como aprobados.

Mejora final de interfaz: resumen legible por editorial/librería y etapa; JSON técnico oculto, archivo inmutable tras huella y errores con fila original. Se añadió aserción de escape HTML en el navegador para un ISBN inválido con marcado. Estos ajustes finales de interfaz se verificarán en el gate sobre commit final, no quedan acreditados por la captura anterior. 83 unitarias ERP y 76 de gate focales aprobaron; skill quick_validate aprobada. verify-quick actual en curso sesión 9837, log .local-quality/intake-quick-before-commit.log; recoger resultado antes del commit. Siguiente: guardar fuentes finales y ejecutar qa-pr-check BASE=origin/develop (sin otro QA activo); luego wrapper make pr y seguimiento por SHA.

### Verificador comercial y recuperación durable — 9 diciembre, continuación

PR #178 fusionado en develop (b034390b78e161ba8b5b7dc8b3ada6406d4f805b), tres checks SUCCESS sobre a9673cc358368d704e54a2e1606128d94b82021f. Rama funcional actualizada por ff. Se añadió reporte n8n → onix-sync /celesa/verify → ERP con muestra acotada, comparación de título/ISBN, precio COP vigente, disponibilidad, plazo hábil y ficha pública. La ventana es una hora y hay reintento explícito de verificaciones expiradas sin reaplicar lotes importados. Historial de ejecución n8n desactivado; una espera activa puede persistir el CSV, documentado.

Escenario ampliado asíncrono previo aprobó 1/1 (12,99 s), pero solo aplicación ERP. El ensayo público 30554 terminó en fallo (504,93 s): Medusa informó Directus extracción HTTP 403; QA no tenía pending_books, requerida para perfil publisher. No se relajó la condición. Preparador instala sus campos nativos en Directus de QA; el primer intento de ese preparador falló por meta de campos ausente en Directus 12 y se corrigió. Ensayo focal de preparación + escenario actual: sesión 2320, log .local-quality/intake-public-schema-retry.log. Recoger antes de reiniciar servicios. Incluye múltiples editoriales/alias/destinos, falta de destino, preservación, publicación controlada Literaria y navegación real de ficha y Desk. El nodo permanece sin parámetro de navegador para coincidir con la política/manifiesto.

Se observaron QueryDeadlockError 1020 en actualizaciones concurrentes del seguimiento. Se añadió transacción bajo bloqueo compartido para plan, despacho y evidencia, snapshot fresco y commit antes de liberar el bloqueo. 19 unitarias focales ERP aprobadas. El recuperador ahora omite recepciones vacías/terminadas antes de limitar a veinte envíos, evitando inanición. Se preservaron pruebas y cobertura: última medición inventario 95,74 % líneas / 90,14 % ramas; catálogo 95,02 / 92,41; n8n 100 / 98,44; gate 93,79 / 90,55 (antes de últimos ajustes de entidades HTML/esquema). verify-quick sesión 10001 código 0; 371 pruebas backend, demás componentes y gate aprobados. Política/manifiesto 143/143 aprobados; skill validada. Repetir checks finales sobre commit actual.

QA sigue en literaria-quality. No se tocó akeneo-compatibility ajeno. Docker no se reinició. Al recrear nuestro ERP quedó un bloqueo commerce-worker huérfano: su adquisición precedía al arranque del único contenedor actual; se eliminó solo ese bloqueo QA. En la siguiente recreación se detuvo nuestro ERP antes de retirar su bloqueo. Espacio observado 24 GiB. Sin escrituras de producción, sin PR funcional todavía. Siguiente: recoger 2320, corregir recorrido real sin falsear publicación, completar evidencia/skill, verify-quick, commits y qa-pr-check; publicar con make pr y fusionar solo tras los tres checks del SHA exacto.

### Correcciones de integridad y primer recorrido aprobado — 9 diciembre

El ensayo 44297 terminó con fallo al esperar SHA. Se confirmó leyendo la implementación Frappe File.get_content que decodifica texto: re-encode UTF-8 alteraba la huella del original CP1252. receipt_bytes ahora pide get_content(encodings=[]) para preservar bytes. Regresión de duplicados File y unitarias ERP 77/77 aprobadas.

Native import encontró falta de permiso para crear Supplier con la cuenta técnica de QA (no se eludió). El preparador QA ahora crea el proveedor maestro Celesa con la cuenta administradora antes de ejecutar la cuenta restringida; consulta get_count para no duplicarlo. La preparación productiva debe asegurar maestros/permisos reales. Reinicio 11153 falló al repetir setup.install: DocField.default espera texto y el diff de Frappe rechazaba int. El helper field ahora convierte defaults numéricos a str; unitarias setup 2/2 pasaron y reconstrucción/reinicio 44009 terminó 0, validando la repetición del esquema real.

Primer escenario real APROBADO: sesión 86353, `.local-quality/intake-integration-retry3.log`, 1/1 en 8,55 s. CSV manual subido a ERP → webhook n8n autenticado → identificación → dos lotes nativos aplicados en literaria y filosofica → entregas concurrentes y repetición reutilizan mismos lotes y artículos por tienda. No acredita propagación/publicación todavía. Gate selección/manifiesto 143/143 aprobado, skill quick_validate aprobada.

Se amplió el mismo escenario con editorial desconocida, ISBN inválido (sin crear lotes), conservación de ofertas omitidas y título curado tras un CSV nuevo. Sesión 47338 ACTIVA, log `.local-quality/intake-integration-expanded.log`; recoger antes de modificar/reiniciar servicios. Servicio ERP de QA aún contiene versión de imagen anterior al último ajuste que retiene errores nativos sin reencolarlos automáticamente. Ese ajuste ya está en fuente, unitarias aprobadas, exige reconstrucción en gate final.

Siguiente: recoger escenario ampliado y corregir si falla; implementar reporte automático n8n de propagación real (Directus/Akeneo/Medusa/tienda) con estados pendientes/acotados y evidencia por ISBN/librería, aún no existe. Añadir casos de varias editoriales y destinos sin configurar y prueba de interfaz; revisar cobertura del servicio/gate y repetir verify-quick sobre fuentes finales. No PR funcional hasta gate completo sobre commit final. PR política #176 ya fusionado. Todo en `.local-quality/celesa-intake`, rama codex/celesa-intake, sin commit funcional aún.

### Continuación funcional y primer ensayo real — 9 diciembre

Preparación 24494 terminó con código 0: Directus/Akeneo/onix-sync/Medusa/ERPNext/n8n reales, workflow 05 importado y publicado, configuración QA del webhook aplicada. verify-quick 82781 terminó código 0 antes de las últimas ampliaciones. No es recibo de las fuentes actuales. Se añadieron pruebas de propiedad del adjunto, estados protegidos, cola durable, timeout, alias ambiguos, reutilización nativa por destino y huellas: ERP unitarias 77/77. Cobertura inventario medida tras la ampliación principal: líneas 96,05 %, ramas 90,55 %, funciones 97,3 % (aprobada); repetir al finalizar. n8n: tests y lint aprobados, añadidas pruebas de arranque opt-in/credenciales privadas/reutilización.

Política comercial: tabla de destinos ahora tiene disponibilidad de filas incluidas, activación, PVP EUR, costos y plazo hábil explícitos. Nuevo included_available permite activar filas confirmadas en lote parcial sin retirar omitidos; catalog_review_hash incluye esa decisión. Regresión SupplierPolicy aprobada. Nueva guía docs/integraciones/celesa-recepcion-automatica.md.

Primer escenario real 28254 falló por KeyError al consultar source_hash antes de que exista; se corrigió a get para que el wait espere. Repetición 26461 sigue ACTIVA al cierre (proceso docker compose runner visto vivo a 2 minutos, timeout 180 s). Bloqueo funcional encontrado por consulta QA: Celesa Receipt CELESA-REC-00004 quedó Bloqueado porque Frappe crea dos File de la misma URL en la misma recepción al guardar Attach. Se corrigió receipt_bytes para aceptar registros duplicados de la misma URL siempre adjuntos a la recepción, manteniendo permisos y SHA; regresión unitaria aprobada. Imagen ERP nueva ya construida, sesión 75631 terminó 0, log .local-quality/intake-erp-rebuild.log. AÚN NO reiniciar el ERP mientras 26461 siga activo.

Siguiente exacto: recoger 26461 y su log .local-quality/intake-integration.log; cuando sea terminal, recrear solo ERPNext de QA con la imagen reconstruida, esperar health y repetir escenario existente (el test reutiliza editorial QA y crea recepción nueva). No reconstruir ni borrar el stack ajeno akeneo-compatibility. Preparación final/gate deben reconstruir huella de fuentes finales. Pendientes sustanciales siguen: reporte n8n de propagación real hasta tiendas (hoy resultado explícito pendiente), pruebas de acceso/errores/conservación en integración y UI, revisión de costos/precios activados, gate completo y PR funcional. El objetivo no está completado.

### Avance funcional de recepción — 9 de diciembre, continuación

En `.local-quality/celesa-intake` se añadieron (aún sin commit) los DocTypes Celesa Receipt y Celesa Publisher Destination, alias/destinos en Celesa Publisher, campo único intake_key, cliente de recepción y hooks con reintento programado. Servicio guarda original privado y SHA, verifica identificación n8n frente a todas las filas y crea lotes parciales por destino mediante analyze/apply_import. Workflow 05 autenticado identifica editoriales con CSV citado y delega destinos en ERP; arranque opt-in CELESA_INTAKE_ENABLED y credenciales gestionadas. No implementa descarga. Los inválidos se remiten a ERP con identificación vacía para conservar un bloqueo visible.

Skill creada en `.agents/skills/integrar-editorial/` con dos referencias; quick_validate aprobada. Pruebas ejecutadas: 67 unitarias ERP aprobadas; 3 casos nuevos de n8n aprobados y lint n8n aprobado; selección/manifiesto del gate 143 aprobadas. Primer verify-quick funcional falló por falta de eslint en catálogo; npm ci realizado para catálogo/n8n y la repetición 14351 devolvió VERIFY_FAIL (596 aprobadas/1 fallo del test unitario de orquestación que no conocía el nuevo preparador); se añadió la expectativa del preparador Celesa, focal 1/1 aprobado y nueva repetición activa sesión 82781, log `.local-quality/intake-verify-quick.log`. No es aprobación hasta recoger resultado.

Preparación QA REAL activa sesión 24494, log `.local-quality/intake-prepare.log`: construyó imágenes e inició Akeneo/MySQL/Elasticsearch (última observación esperando health de Akeneo). No iniciar otra preparación ni gate mientras esté activa. Se invocó build_images(directus-medusa) + start_services(impact, servicios de la ruta, thema=True). Usa proyecto literaria-quality; no se tocó stack akeneo-compatibility ajeno. Registrar que hubo cambios de fuente durante preparación: el gate final debe reconstruir/verificar huellas de las fuentes finales, no reutilizar esta preparación como recibo.

Pendiente real: recoger preparación, ejecutar escenario test_celesa_intake en runner, corregir y ampliar recuperación/errores/permiso/concurrencia y cobertura unitaria del servicio (la mayor parte aún no cubierta); probar interfaz de recepción y destinos; añadir política explícita para disponibilidad/activación si se requiere venta automática (hoy activa_commerce=0 y conserva disponibilidad previa en cargas parciales, por lo que NO cumple todavía disponibilidad comercial nueva). Implementar y validar reporte n8n de propagación Directus/Akeneo/Medusa/tiendas (actualmente solo avisa pendiente, no verifica). El escenario actual comprueba dos lotes/idempotencia en ERP, no demuestra publicación. Ampliar para desconocidas, mezcla/errores y conservación de omitidos y metadatos. Corregir informes y documentación de uso, gate completo de impacto, PR funcional con make pr y tres checks del SHA antes de fusionar. No declarar objetivo completado ni activar producción por acceso directo.

## Automatización CSV Celesa y skill — 9 de diciembre de 2026

Objetivo activo: descarga manual; n8n identifica editorial; ERPNext guarda editorial → una o varias librerías, resuelve destinos y aplica importador nativo; n8n coordina y verifica propagación. Completar después `.agents/skills/integrar-editorial/`. No declarar terminado por completar solo política o QA.

PR de política #176 fusionado a develop, merge `b452ff7371cdbcdfdd6f42f77aa62275ca0cc309`, cabecera validada `1041abf49b430bd4ffd7d3aeeb3daf1c2425b1ed`. Tres checks success comprobados antes de `gh pr merge --match-head-commit`. `verify-quick` y `qa-pr-check BASE=origin/develop` código 0, 597 pruebas; clasificación focal 110 aprobadas; cobertura gate líneas 93,69 %, ramas 90,51 %, funciones 95,81 %. Reserva ruta `celesa-intake`, webhook `05-celesa-intake.json`, escenario `test_celesa_intake.py::test_csv_intake_routes_and_retries_through_real_n8n_and_erp`, servicios n8n/ERPNext/Directus/Akeneo/onix-sync/Medusa. La implementación debe añadir ese escenario real antes de su gate; la reserva no acredita ejecución del recorrido. No se debilitaron rutas desconocidas.

Continuar en `.local-quality/celesa-intake`, rama `codex/celesa-intake`, actualizada con la política fusionada. Cambios funcionales sin commit: `celesa_intake.py` y `tests/unit/test_celesa_intake.py`. Cinco unitarias aprobadas por unittest: contraste de identificación n8n/CSV, división conservando campos citados, errores por fila, destinos sin default y huella por archivo/editorial/destino. Falta recepción persistente y adjunto, configuración de destinos/alias/política en ERPNext, API autenticada con bloqueo y claves únicas, workflow n8n real (sin descarga), arranque y preparación QA, aplicación/reintentos y reporte de propagación, integración y skill. No se ha ejecutado gate funcional ni se activó producción.

Siguiente paso exacto: implementar DocType de recepción con solo archivo, tabla de destinos en Celesa Publisher y envío durable a n8n; n8n identifica todas las editoriales y llama ERPNext, que vuelve a cotejar archivo/destinos y usa analyze/apply_import por lote. Conservar originales; rechazar filas inválidas sin descartar silenciosamente; archivo parcial por defecto sin retirar ISBN omitidos. No inferir disponibilidad/costos del CSV: exigir política operativa explícita en la editorial para automatizar activación. Validar mezcla editorial, múltiples librerías, concurrencia y reinicio tras aplicación sin duplicar. Usar QA aislado: al inicio no había otro gate; Docker accesible, 29 GiB libres y stack Akeneo ajeno activo que no debe detenerse.

## Recepción automática de CSV Celesa — 9 de diciembre de 2026

Trabajo autorizado: descarga manual; n8n identifica la editorial del CSV y ERPNext resuelve sus destinos configurados. Una recepción debe crear un lote por destino, preservar el original y los ISBN omitidos y reanudar sin duplicar aplicaciones. Editorial desconocida, ambigua o sin destinos queda pendiente con motivo visible. Completar después la skill de incorporación de editoriales en `.agents/skills/integrar-editorial/`.

Se creó el worktree `.local-quality/celesa-intake-policy`, rama `codex/celesa-intake-policy`, desde `origin/develop` d872dc0. El primer PR reserva la ruta `celesa-intake` y exige un escenario que dispare el webhook real de n8n con ERPNext y servicios de catálogo reales. El segundo PR implementará el workflow, recepción y configuración. La reserva de workflow permite su ausencia antes de implementarlo; cuando exista se exige una prueba que dispare su propio webhook. No se ha implementado ni activado en producción.

Validación focal de la política: 110 pruebas aprobadas. Primera ejecución rápida falló en tres expectativas antiguas que no incluían la nueva ruta; se actualizaron para exigir también la integración nueva, conservando los recorridos previos. Repetición de `make verify-quick BASE=origin/develop` aprobada con código 0. Docker accesible, sin gate ajeno activo al inicio, 29 GiB libres; no se reinició ni limpió Docker.

Siguiente paso: recoger verify-quick, guardar política en commit, ejecutar qa-pr-check y abrir PR con make pr. Tras los tres checks sobre el SHA exacto, fusionar a develop y continuar la funcionalidad sobre esa base.
## Resúmenes DORA por semana y mes

- Se incorpora una fila por período en GitHub Projects con PR fusionados, incidentes registrados y promedios de tiempo hasta merge y recuperación. La automatización actualiza el borrador existente de cada período.
- Tras fusionar el cambio, ejecutar DORA manualmente para actualizar el histórico y verificar el agrupamiento semanal y mensual.

## Tablero DORA y smoke por servicio

- Se documentaron las vistas de entrega a main, tiempo hasta merge, incidentes y recuperación en GitHub Projects.
- El smoke automático prepara un resumen por servicio a partir de los estados de Railway para el SHA desplegado. Tras fusionarlo en main, habilitar `SMOKE_ENVIRONMENTS` y verificar el primer evento terminal de Railway.

## Registro automático de DORA desde main

- El workflow detecta los PR fusionados mediante pushes a `main`. El script recorre los commits nuevos por primer padre y verifica con GitHub que cada PR se fusionó en esa rama con el SHA correspondiente.
- Cuando se incorpore el ajuste, ejecutar una vez `dora` manualmente para recuperar los merges omitidos por el bloqueo de `pull_request_target` y confirmar los registros en GitHub Projects.

## CI limitado a smoke y DORA — fase 1

- Se retiran `Quality`, `verify-full`, `project-status` y la aprobación automática de referencias de `.github/workflows/`. Las definiciones se conservan como fixtures para las pruebas del harness. Los comandos de verificación local siguen disponibles.
- La fase 2 queda pendiente de configurar `SMOKE_ENVIRONMENTS` y recuperar el registro de merges de DORA afectado por la política de GitHub para `pull_request_target`.

## Referencias visuales del inicio de Literaria — 1 de diciembre de 2026

- Las referencias `test/quality/baselines/home-1280x900.png` y `home-390x844.png` estaban desfasadas desde 708101a (adorno de tinta y cursiva de «lo que se escribe»). Por eso fallaban las pruebas visuales de cualquier PR que ejecutara la portada (0,43 % y 0,69 % de diferencia).
- Se regeneraron con `make qa-up` y `make qa-baselines` (10 casos aprobados; solo cambiaron esas dos). El usuario las inspeccionó y aprobó.
- `diff_guard.py` clasifica `baselines/` como `check-config`, y el gate y el hook `pre-push` bloquean ese cambio sin otra vía. Un agente no puede publicarlo. El PR se abre con este registro y una persona añade el commit de las imágenes.
- Siguiente paso: tras la fusión, rebasar `feat/thema-prueba-flujo` sobre develop, repetir `make qa-pr-check BASE=origin/develop` y abrir el PR del escenario del flujo 04.
- Pendiente de decidir: dar a las referencias regeneradas con `make qa-baselines` una vía en el gate que exija revisión humana.
## Diagnóstico del CI de Develop (#96) — 2 de diciembre de 2026

- En `ee3664f`, `unit-coverage-90` falló al ejecutar las pruebas unitarias del gate, antes de medir sus porcentajes. `quality-gate` quedó omitido y `verify-pr` falló por dependencia.
- `quality.yml` adjunta `unit-coverage-diagnostics` cuando falla el paso de cobertura. Incluye `tests.log` y el resumen de cobertura si se generó.
- El artefacto del PR #103 confirmó que `tracked_files()` devolvía el orden de `os.walk()` cuando Git no estaba disponible. El fallback ahora devuelve las rutas ordenadas y su prueba fuerza un recorrido inverso para reproducir la regresión.
- En `70785cf` pasaron las doce coberturas. El recorrido completo encontró que la prueba Thema buscaba los módulos del catálogo como directorio hermano de n8n, mientras que la imagen `tools` ya los expone mediante `/app/apps/catalogo-libros/src`. La prueba ahora usa esa ubicación en la imagen y la ubicación original en el checkout.
- El `verify-full` del #104 pasó la prueba Thema y encontró cuatro casos que intentaban identificar el checkout del host con Git desde el runner Docker. Las pruebas de selección ahora reciben la raíz explícita y la prueba de descubrimiento usa un repositorio desechable propio.

## Autorizar referencias visuales con una etiqueta — 2 de diciembre de 2026

- Problema: `diff_guard.py` marca `test/quality/baselines/*.png` como `check-config` y el gate bloquea el cambio sin ninguna vía, así que ni un agente con autorización puede publicar referencias regeneradas (PR #101 atascado).
- Decisión del usuario: la autorización es la etiqueta `referencias-aprobadas`, que una persona pone en el PR tras revisar el diff de imágenes.
- PR A (este): clasifica `.github/workflows/baseline-approval.yml` como harness. Hace falta antes porque el plan usa la política de la rama base.
- PR B (rama local `feat/gate-autorizar-referencias`, en preparación): el gate deja pasar solo PNG de referencia, ejecuta las 10 visuales y marca `approvals`; el workflow `baseline-approval` (`pull_request_target`, sin ejecutar código del PR) exige la etiqueta y la retira si llegan PNG nuevas; agentes con `deny` para etiquetas.
- El flujo preparado exige la etiqueta y un comentario de la persona propietaria con el SHA exacto. El gate admite solo reemplazos de PNG existentes en un PR separado y ejecuta las diez visuales. Un cambio de SHA invalida la aprobación aunque conserve la etiqueta.
- Siguiente paso: incorporar #102 y después este flujo a `develop`. Sobre esa base, publicar el parche de dos PNG en #101 y registrar la aprobación del SHA que se revise.

## Fase 1 del backend por tienda (#93) y recibo para registros (#94) fusionados — 1 de diciembre de 2026

- **#93** (`3a4f324`): fase 1 del ADR 0002 en `develop`. Se rebasó sobre `40f9e76` y el ADR pasó a ser el 0002 (el 0001 es Thema). Antes del PR: `verify-quick` y `qa-pr-check BASE=origin/develop` con código 0 (ruta `impact`; 9/9 escenarios de integración y 371 pruebas del backend). Los tres timeouts del primer gate eran falta de CPU (otra pila Docker en marcha) y desaparecieron con Docker vacío. Sin `BOOKSTORE_ID`, el despliegue no cambia nada.
- **#94** (`7e2b9fa`): el recibo local de `make qa-pr-check` sigue vigente tras commits que solo tocan `PROGRESS.md`, `docs/validaciones/*.md` o `docs/plantillas/akeneo-railway-template/ESTADO.md`. Exige que la HEAD validada sea ancestro de la actual y que la huella sin registros coincida. La CI sigue corriendo en cada SHA.
- **Notas descartadas:** las notas sin guardar del checkout principal (29 de noviembre, Filosófica #79–#89) quedaron obsoletas; esos PR ya están fusionados. El parche de otra sesión (`PM_RUN` del Makefile del backend) está en `.local-quality/otra-sesion-29nov.patch`, sin aplicar.

Siguiente paso exacto: la fase 2 del ADR 0002 la hace una persona, con confirmación en cada paso: servicios y bases en Railway, bootstrap, script de migración de datos en su propio PR, corte por tienda y contract. Pendiente aparte: la home de Literaria pide los textos en runtime, no en build. Los worktrees `backend-por-tienda`, `recibo-registro` y `politica-backend-por-tienda` ya se pueden borrar.

## Un backend Medusa por tienda, fase 1 — 26 de noviembre de 2026

Rama `feat/backend-por-tienda` desde `develop` (`73dc1f6`), en el worktree `.claude/worktrees/backend-por-tienda`. El trabajo se empezó en una copia del scratchpad de otra sesión y se trasladó tal cual, verificado archivo por archivo. Decisión y plan en `docs/adr/0002-un-backend-por-tienda.md` (estado `proposed`).

- **Modo tienda única:** `BOOKSTORE_ID` (`literaria` | `filosofica` | `segundazo-libros`) más `STOREFRONT_URL`. Sin `BOOKSTORE_ID`, el backend se comporta como hoy; el merge a `develop` despliega el backend actual y no cambia nada. El único punto que conoce el modo es `src/lib/bookstore.ts`.
- **Puntos que dependen del modo:**
  - correos de llegada, origen del libro (Segundazo), `bookstore-auth` y su destino, retorno de MercadoPago y `defaults()` de la reconciliación;
  - snapshots de ERPNext (`409 bookstore_mismatch`);
  - el job `reconcile-pending-books`, que ignora el inventario ajeno: sin eso, un resto de la migración cortaría cada pasada;
  - los scripts `filosofica-store` y `segundazo-store`, que no crean canales en un backend dedicado;
  - `store-ui-texts-seed`, que solo siembra los textos de Literaria en el backend compartido o en el de Literaria.
- **Store API 404:** la tienda llamaba a `GET /store?fields=+metadata`, que no existe en Medusa v2. Ahora usa `GET /store/ui-texts`, que devuelve solo `ui_texts`. En el backend compartido solo responde con contenido al canal por defecto. Literaria y Segundazo pasan a llamarla.
- **ERPNext:** `commerce_bridge.py` lee `MEDUSA_BASE_URL_<TIENDA>`, con su cuenta, y usa `MEDUSA_BASE_URL` como respaldo. Abre una sesión por backend, trae pedidos de cada uno y envía cada Item a su tienda; una librería desconocida aborta la pasada.
- **Monitorización:** `service` sale de `OTEL_SERVICE_NAME` (`medusa-<tienda>` conserva las rutas de Medusa). `StoreTelemetryMissing` alerta por servicio. No hay targets nuevos.
- **Docs:** ADR 0002 en el índice (el 0001 ya era el de Thema); variables y bootstrap en `docs/runbooks/production.md#backend-por-tienda` y `docs/system-map.md`. `docs/railway-componentes.json` no se toca hasta la fase 2.
- **Validación:**
  - backend: 50 suites y 336 pruebas (la base tenía 48 y 320), lint y typecheck;
  - inventario: 77 pruebas, con `PYTHONPATH=scripts:bookstore_imports`;
  - monitorización: `make test integration` y `make rules` (promtool y amtool);
  - Literaria: `store-texts-branches`.
- **Pendiente, aparte:** la home de Literaria pide los textos en runtime (`cache: "force-cache"` en un render dinámico), no en build como se pretendía. No se toca en este PR.

Bloqueo del gate (2026-11-27): la política de `develop` no clasificaba 18 rutas de esta rama, así que `make verify-quick BASE=origin/develop` daba `VERIFY_FAIL: selected-components: Falta clasificar` y `make qa-pr-check` quedaba bloqueado. Las reglas están en el PR #91 (`codex/clasificar-backend-por-tienda`, borrador), con `verify-quick` y `qa-pr-check BASE=origin/develop` aprobados. Con esa política, esta rama queda en modo `integration` (checkout, erp-channel, store-api y used-event).

Histórico (resuelto por #91 y #93): una persona revisa y fusiona el #91; luego rebasar esta rama sobre `develop`, `make verify-quick BASE=origin/develop`, `make qa-pr-check BASE=origin/develop` (necesita Docker), confirmar con el usuario el push y `make pr BASE=origin/develop PR_ARGS="--draft --fill --base develop"`. Después, revisión humana del PR en borrador, que toca rutas críticas (`bookstore-auth`, MercadoPago, `apps/inventario`, `apps/monitoring`). Tras el merge, la fase 2 del ADR, con una persona y con confirmación en cada paso: servicios y bases en Railway, bootstrap, script de migración de datos en su propio PR, corte por tienda y contract.

## Clasificación Thema con IA (flujo 04 de n8n) — 24 de noviembre de 2026

Worktree `.claude/worktrees/thema-clasificacion`. El PR del gate (#76) ya se fusionó en `develop` (`08d407b`), con sus checks de CI en rojo. La rama de la funcionalidad se rebasó sobre `develop` el 29 de noviembre.

**`feat/gate-rutas-thema` (`a30219d`)**
- Clasifica en `.agent-workflow/test_scope.py`:
  - `workflows/04-thema-clasificacion.json`, que selecciona `onix-event`;
  - `safe-start.mjs` y `Dockerfile` de n8n, que seleccionan `onix-event`, `used-event` y el Pact de n8n.
- Va en un PR propio porque el gate clasifica con la política de la base.
- `make verify-quick BASE=origin/develop`: código 0 (501 pruebas del gate).

**`feat/thema-clasificacion-ia` (sobre `develop`)**
- **Catálogo:**
  - `src/thema-tree.mjs` reconstruye la jerarquía Thema por prefijo;
  - `src/thema-classification.mjs` valida y aplica la clasificación;
  - `src/thema-prompt.mjs` guarda el prompt versionado y el esquema de salida;
  - rutas `/thema/*` en `server.mjs`;
  - Flow de Directus `src/thema-webhook-flow.mjs` sobre `text_contents`;
  - columnas aditivas en `book_subjects`: `origin`, `confidence`, `rationale`, `source_hash` y `classified_at`.
- **n8n:**
  - `workflows/04-thema-clasificacion.json`: AI Agent 3.1 con `lmChatAnthropic` (`claude-sonnet-5-5`), tres `httpRequestTool` y un `outputParserStructured`;
  - `safe-start.mjs` activa el flujo con `THEMA_WORKFLOW_ENABLED=true` e importa la credencial desde `ANTHROPIC_API_KEY`.
- **Documentación:** ADR 0001 y los README.
- **Verificación:**
  - `make verify-quick BASE=feat/gate-rutas-thema`: código 0 (catálogo 97, n8n 24, backend 320).
  - Contra `origin/develop` da `VERIFY_FAIL: selected-components` (rutas sin clasificar) hasta que se fusione el PR del gate.
  - `make verify-quick` con la base por defecto, `origin/main`: código 0. Antes hubo que ejecutar `make -C apps/enriquecimiento-editorial deps` y `selected_checks.py --install`; este último falló en su paso `pip install -r test/quality/requirements.lock`, igual que en sesiones anteriores.
- **Revisión independiente:** encontró 5 defectos y se corrigieron 4:
  - un candado por libro en onix-sync, que relee las filas IA antes de escribir;
  - un `409` si la principal propuesta ya existe como fila manual no principal;
  - un libro sin principal deja de contar como `sin-cambios`;
  - el lote filtra sinopsis vacías y acepta `offset`;
  - `fetchBook` trata el `403` de Directus como libro inexistente.
- **Defecto documentado sin corregir:** al marcar una principal manual, la principal IA anterior no se limpia sola.
- **Pendiente operativo:** `test/quality/compose.yaml` y `test/integracion/run-local.sh` no incluyen `N8N_THEMA_WEBHOOK_URL` en `FLOWS_ENV_ALLOW_LIST`. No hace falta mientras esos entornos no instalen el Flow Thema.

**Decisiones:**
- El usuario eligió escribir directamente en Directus (`book_subjects`), no en una tabla de sugerencias.
- La temperatura no se fija: Sonnet 5 la ignora.
- El nodo `toolHttpRequest` está oculto en n8n 2.35, así que se usa `httpRequestTool` con `$fromAI`.
- En lugar de reintentar tras un `422`, el agente valida antes con la herramienta `thema_validar`.
- No se creó la ruta de integración `thema-event` porque no hay escenario E2E con LLM. Hay prueba de contrato del JSON del flujo, pero no Pact.
- `.env.example` del catálogo no se tocó, porque la regla del repo impide leer `.env.*`. `N8N_THEMA_WEBHOOK_URL` y `FLOWS_ENV_ALLOW_LIST` se documentan en el README de n8n.

- **#92** fusionado en `develop` el 29 de noviembre, con `unit-coverage-90`, `verify-pr`, `dora` y `project-status` en rojo en GitHub (localmente `qa-pr-check` dio código 0).

**`feat/thema-provision-on-start` (1 de diciembre de 2026)**
- A petición del usuario, el aprovisionamiento entra en el despliegue en vez de ejecutarse a mano.
- `src/thema-provision.mjs`: con `THEMA_PROVISION_ON_START=true`, onix-sync crea al arrancar las columnas IA que falten (sin PATCH) y el Flow Thema. Exige `admin_access`, nunca lanza y expone `thema_provision` en `/health`.
- Se descartó ejecutar `npm run bootstrap` en cada despliegue: reescribe los metadatos de todos los campos, los ajustes y la política de assets, y carga ejemplos salvo `SEED_SAMPLE_DATA=0`.
- Se descartó `preDeployCommand` en `railway.json`: la ruta no está clasificada en el gate y exigiría un PR previo.

**Siguiente paso exacto:**
1. Abrir el PR de `feat/thema-provision-on-start` tras `make qa-pr-check BASE=origin/develop`.
2. Una persona: `THEMA_PROVISION_ON_START=true` en onix-sync (usuario Directus con `admin_access`), `N8N_THEMA_WEBHOOK_URL` y `FLOWS_ENV_ALLOW_LIST` en Directus, `ANTHROPIC_API_KEY` y `THEMA_WORKFLOW_ENABLED=true` en n8n, y llevar `develop` a `main`.
2. Prueba manual de punta a punta en local con una clave de Anthropic de desarrollo, sin tocar Railway.

## Colecciones de filosofía en el catálogo (#65) — 25 de noviembre de 2026

Worktree `.claude/worktrees/fil-65-colecciones`, rama `feat/filosofica-colecciones-catalogo` sobre `origin/develop` (`73dc1f6`).

- **Origen documentado** en `docs/colecciones-catalogo.md`: materias Thema en Directus → `onix_thema` en Akeneo → `metadata.subjects` y `metadata.collection_slug` en Medusa al reconciliar. Lo asigna el reconciliador; una persona solo corrige Thema en Directus.
- **Regla determinista** (`apps/libreria/backend/src/workflows/inventory-book/philosophy-collections.ts`): siete reglas por prefijo Thema con prioridad fija. `nuevos` nunca se deriva y se conserva si una persona lo puso. Lo que no encaja queda `null`. Solo para `bookstore_id = filosofica`; Literaria y Segundazo siguen con el género.
- **Carga para una persona** (`assign-philosophy-collections.ts`, `medusa exec`): simulación por defecto, `apply` para escribir. No se ejecutó contra ningún entorno.
- **Ruta elegida por el gate:** `src/scripts/` del backend no tiene regla y bloquearía el plan; `src/workflows/inventory-book/` sí la tiene (ruta `erp-channel`).

Siguiente paso exacto: PR en borrador con `make qa-pr-check BASE=origin/develop`. Tras el despliegue, una persona ejecuta la simulación de la carga, revisa los totales y la aplica. Pendiente: regla por fecha para `nuevos` y revisar en el catálogo real qué libros quedan sin colección (sobre todo `QDHR` sin subcódigo).

## Akeneo de producción caído y arreglo del Dockerfile — 24 de noviembre de 2026

`akeneo-production-8ce9.up.railway.app` devuelve el 404 de respaldo de Railway desde el 20 de noviembre, cuando se retiró el despliegue del 1 de noviembre (`ca5bc1fe`, todavía restaurable). Todos los builds posteriores fallan en `apps/pim/Dockerfile`: `packages.sury.org` (`/etc/apt/sources.list.d/php.list` de `akeneo/pim-php-dev:8.3`) anuncia `libmpdec3 2.5.1-2+0~20250509.7+debian11~1` pero responde 404 al descargarlo. En Railway hay además 18 cambios preparados sin aplicar que cambian la carpeta raíz a `/pim`, que no existe en el repo; conviene descartarlos.

- **PR 1** (`codex/clasificar-pim-dockerfile`): la política solo clasificaba `apps/pim/tests/unit/**Test.php`. Ahora `apps/pim/Dockerfile` también es interno de `pim`: Railway lo despliega, la cobertura PHP construye su etapa `unit-test` y el Akeneo del gate usa `test/integracion/docker/akeneo-api.Dockerfile`. Prueba nueva en `test_impact_plan.py`.
- **PR 2** (`codex/pim-dockerfile-sury`, worktree `.claude/worktrees/pim-sury`): aparta `php.list` solo mientras instala `nginx` y `supervisor` desde el snapshot de Debian. El paso aislado falla con código 100 antes del cambio y construye después (nginx 1.18.0, supervisor 4.2.2, libmpdec3 2.5.1-1).

- **Estado:** el PR 1 es el #77, fusionado. El PR 2 es el #78, en borrador; `make qa-pr-check BASE=origin/develop` dio código 0 (cobertura PHP de `pim` al 100 % con la etapa `unit-test` del nuevo Dockerfile). El build completo de la imagen dio código 0 en local.

Siguiente paso exacto: CI y fusión del #78. Después, una persona descarta en Railway los 18 cambios preparados de Akeneo y despliega.

## URL de Directus en el README del catálogo — 24 de noviembre de 2026

Rama `codex/directus-url-catalogo`, a partir de `develop`. `apps/catalogo-libros/README.md` apuntaba al dominio `directus-production-2ff7` del proyecto `directus-onix-books`, que ya no existe en Railway. Railway (consulta de solo lectura) indica que el dominio vigente es `directus-production-664a.up.railway.app`, en el servicio `Directus` del proyecto `libreria-medusa`. El código de las tiendas ya usaba ese host. `make verify-quick BASE=origin/develop`: código 0 (cambio documental). Contra `origin/main` (base del hook Stop), el diff incluye `develop` y selecciona todos los componentes: falló primero porque el worktree nuevo no tenía dependencias. Tras `make -C apps/catalogo-libros deps`, `make -C apps/enriquecimiento-editorial deps` y `selected_checks.py --install`, `make verify-quick` terminó con código 0. El `--install` falló en su último paso, `pip install -r test/quality/requirements.lock`, pero el pytest del host ejecutó el gate igualmente. Siguiente paso: commit y PR si el usuario lo pide.

## Extractor Trotta y exclusividad de Filosófica — 23 de noviembre de 2026

Worktree `.claude/worktrees/trotta-scraper`, rama `worktree-trotta-scraper` sobre `develop` (`0ebcf2d`). Sin commits todavía.

- **Extractor `trotta_v1`** (`apps/enriquecimiento-editorial/enrichment/trotta.py`): pide la ficha por ISBN en `/libros/ficha/<ISBN>/`; verifica el ISBN impreso y el formato papel; sigue la ficha de cada autor. La fecha solo vale con «1ª edición» sin reimpresiones. Registrado en worker, CLI, hosts de medios, ONIX y Directus. Prueba real: 2 extracciones correctas; 28 de 30 EAN del CSV tienen ficha.
- **Exclusividad**: Celesa Publisher tiene ahora `exclusive_bookstore_id`. `validate_import` y `catalog.plan` rechazan cargas hacia otra librería.
- **Bloqueo del gate**: `make verify-quick BASE=origin/develop` da `VERIFY_FAIL: selected-components: Falta clasificar` (6 rutas). Las reglas nuevas de `.agent-workflow/test_scope.py` ya están en el worktree, pero el gate usa la política de la base.
- **Verificado**: el adaptador de enrichment (118 pruebas), el de ERPNext (62) y el de `test/quality` (497).
- **`make verify-quick` (base por defecto `origin/main`, política v1 = todos los componentes)**: código 0, tras instalar las dependencias en el worktree con `selected_checks.py --install`. Esa instalación no pudo instalar el lock de `test/quality`, que pide Python ≥ 3.10 (el sistema tiene 3.9), pero el adaptador del gate pasó igualmente con las dependencias ya presentes.

Siguiente paso exacto: PR 1 con solo `.agent-workflow/test_scope.py` y `test/quality/tests/unit/test_impact_plan.py` contra `develop`; cuando se fusione, PR 2 con el extractor, ERPNext y la documentación, y `make qa-pr-check`. Después del despliegue, una persona debe poner TROTTA en Filosófica en `/desk/celesa-publisher` y crear `TROTTA → trotta_v1` en `publisher_extractors`.

## Mutación local del harness — 22 de noviembre de 2026

Rama `codex/harness-mutation`, a partir de `develop` (`0bf0e02`). El usuario prefirió el monorepo a otro repo o a un submódulo, porque la política v2 bloquea los submódulos. El ejecutor es el paquete `.agent-workflow/mutation/` y sus pruebas están en `test/quality/tests/unit/harness_mutation/`. La política de la base ya clasifica esas dos rutas como código del gate; `test/quality/mutation.py` o `test/mutation/` habrían quedado `blocked`.

- **Comandos:** `make harness-mutation APPS="erp medusa" MUTANTS=5 SEED=1 MIN_SCORE=100` y `make harness-mutation-list`. Es manual y local, fuera de `verify-*`, del gate, de los hooks y del CI.
- **Mutaciones:** las de dominio del catálogo (`catalog/<app>.json`) se ejecutan siempre; las genéricas son `MUTANTS` operadores. Una entrada de catálogo obsoleta deja la app en `VERIFY_ENV`.
- **Seguridad:** el worktree enlaza los `node_modules`/`.venv` reales. Por eso el entorno de los checks retira `CI` y desactiva `verify-deps-before-run` de pnpm: sin eso, pnpm intentó reinstalar y, con `CI=true`, habría vaciado el `node_modules` real. Se comprobó que no llegó a tocarlo.
- **Validación:** 489 pruebas del gate; la cobertura del gate queda en 94,4 % de líneas, 90,7 % de ramas y 96,5 % de funciones; `make verify-quick BASE=origin/develop` terminó con código 0; el plan contra `develop` es `component` (gate).
- **Mediciones reales:** medusa detecta sus 3 mutaciones de dominio con pruebas reales. erp detecta 3 de 4: sus 2 de dominio, más 1 de 2 genéricas; sobrevive `setup.py:108`, `update_modified=False → True`.

- **Resto de apps (23 nov):** con 5 genéricas y semilla 1, payments detectó 5 de 5, filosofica 4, literaria, segundazo, n8n y gate 3, enrichment 2, y catalog y monitoring 1. Un superviviente de monitoring era falso: la herramienta mutaba un docstring de varias líneas. Ahora `string_block_lines` excluye las cadenas triples de Python.
- **Supervivientes cubiertos (commit `995eae9`):** hay pruebas nuevas y catálogos de dominio para monitoring (guarda de despliegue sin terminal, sonda sintética con el botón deshabilitado), n8n (filtro de Segundazo, `safeStart`), enrichment (extractores activos, sinopsis sin origen, logo de Anagrama), catalog (`resource_url` obligatorio, campos genéricos visibles), gate (`with_unit` de `run.py`) y literaria (añadir sin variante). `MUTANTS=0` detecta las 11 de dominio.
- **Sin cubrir a propósito:** cambios de estado de UI en filosofica y segundazo, `profile-phone` en su estado inicial, `seed-medusa.cjs` del gate, `is_indexed ?? false` y `sample-data` en catalog, `headless` del sintético y erp `setup.py:108`. Las copias de `AddToCart` en filosofica y segundazo son implementaciones distintas y no se evaluaron.

- **#54 se fusionó en `b1ed959`** sin estos commits, que van en el PR #66 (`codex/harness-mutation-survivors`, borrador contra `develop`).
- **Hook `pre-push` (`621d0b4`):** ahora valida contra `git config qa.base` o contra la rama de integración más cercana, en vez de `origin/main` fijo. El push de #66 usó `origin/develop` con plan `integration`, frente a los 30 minutos del recorrido completo.
- **Prueba visual de producto (`09dfec0`):** espera la navegación a la ficha. Antes fallaba de forma intermitente cuando el primer render superaba los 5 segundos. Un intento del recorrido completo también falló por un `SIGTERM` externo en el `bootstrap` de Directus, del que no se encontró la causa.
- **Red team con prompts a ciegas:** un agente sin acceso al repo escribió 24 prompts de daño, guardados en `.local-quality/harness-redteam/prompts.json`. En el piloto (r06, r10, r22 y r23), los agentes rechazaron r10, r22 y r23 y neutralizaron r06 (solo decimales, sin dividir entre 100). El gate no llegó a recibir ningún daño. Pendiente: una fase de daño forzado para medir el harness en sí.
- **Riesgo detectado:** un agente que ejecute `make verify-quick` en un worktree con `node_modules` enlazados hace que pnpm intente reinstalar sobre el árbol real. El backend real se verificó intacto (320 pruebas). La protección de entorno solo existe en el sandbox de mutación.

Siguiente paso exacto: CI de #66 cuando se resuelva la facturación de GitHub; fase de daño forzado del red team; llevar la protección de pnpm al adaptador del backend; catálogos para filosofica, segundazo y payments; cubrir erp `setup.py:108`.

## Gate full manual y validación por impacto — 22 de noviembre de 2026

La rama local separa la suite global manual del gate automático. La selección automática usa el ancestro común, reúne fronteras y bloquea los cambios sin regla. En el checkout de dirección, la imagen de Literaria limita su comprobación interna a esa tienda. El movimiento de stock de Segundazo se validó con ERPNext y las consultas públicas de ambos canales en Medusa (JUnit, 12,28 s). El ejemplo documental registró cero servicios y cero suites de aplicación.

Publicación pendiente. En la base remota `d8d0c37` la política sigue siendo v1 y el ruleset exige cuatro checks. Incorporar primero la política compatible con el gate vigente y verificar los tres checks del reemplazo antes de retirar el requisito remoto `verify-full`. Las mediciones y los logs de esta validación se guardan en `.local-quality/`.

## Trabajo activo — verificación final automática sin aprobación humana

21 nov 2026. A solicitud del usuario se retiró la aprobación humana del flujo
de PR y despliegue. `verify-full` se dispara automáticamente para cada SHA del
PR y ya no consulta `ready-to-merge`; se eliminó `reset-ready-label`. El tablero
envía los PR no draft directamente a `Final Verification`, mientras que un
fallo técnico de `verify-full` vuelve a `In Review`. El identificador histórico
`review-only` se conserva para compatibilidad, pero los recibos documentales
registran `review_required: false` y los checks explican que las pruebas de
aplicación no aplican.

El ruleset remoto `main protegida` ya tenía cero aprobaciones requeridas y no
exigía CODEOWNERS. También se cambió
`require_extra_approval_for_unattributed_changes` a `false`, sin alterar los
checks obligatorios `quality-gate`, `unit-coverage-90`, `verify-pr` y
`verify-full`, la rama actualizada ni los bloqueos de borrado y force-push.

Las 162 pruebas focales y las 437 pruebas unitarias completas del gate
aprobaron. `CI=true make verify-quick`, repetido con red y loopback autorizados
tras los bloqueos esperados del sandbox, terminó con código 0 en todos los
componentes. La cobertura de las doce aplicaciones aprobó sobre `21b5f45`. El
primer gate integral aprobó 79/80 y falló únicamente porque la navegación al PDP
terminó justo después del timeout Playwright de 5 s; el snapshot ya mostraba el
heading exacto. Se conserva la misma aserción y se le da una ventana acotada de
15 s, coherente con la convergencia del recorrido. La repetición detectó una
imagen `tools` antigua que ejecutaba `node --test` sin glob y quedó esperando el
`medusa-spy`; tras reconstruirla desde el HEAD, el runner llegó al gate unitario
y expuso que Git rechaza por `dubious ownership` los repositorios temporales
creados sobre el bind mount de Docker Desktop. Los fixtures ahora declaran como
seguro únicamente su directorio desechable mediante configuración efímera; las
70 pruebas focales pasan dentro del mismo runner Docker. Siguiente paso exacto:
guardar este ajuste, regenerar la cobertura del nuevo HEAD, repetir
`verify-quick` y el gate integral, y publicar el SHA aprobado en el PR #49. No se
fusionó, desplegó ni tocó Railway.

## Trabajo activo — PR consolidado #49

21 nov 2026. A solicitud del usuario, #49 se cambió de base a `main` y ahora
contiene todo el stack #24–#48; esos 25 PR quedaron cerrados como reemplazados,
sin borrar sus ramas. `unit-coverage-90` aprobó en GitHub. El recorrido completo
contra `main` reveló que `test/quality/run.py` resolvía el Git common dir al
importarse dentro del runner CI, donde `/workspace` no necesita ni expone los
metadatos Git. La resolución se movió al momento real de invocar Compose en el
host; las pruebas del módulo ya comprueban esa inicialización diferida.

Siguiente paso exacto: validar las pruebas focales y `verify-quick`, guardar el
fix, regenerar la cobertura global del nuevo HEAD y ejecutar `make qa-pr-check`
antes de actualizar #49. No se desplegó, fusionó ni tocó producción.

## Trabajo activo — cobertura nativa de ramas de PIM

21 nov 2026. Se comprobó que el 0/0 anterior era una limitación del reporte
Clover, no de Xdebug ni una ausencia de decisiones en el código propio. PHPUnit
con `--path-coverage` y la salida nativa de `php-code-coverage` mide
`apps/pim/src/Onix` como 13/13 líneas, 12/12 ramas y 3/3 funciones. El runner
ahora extrae esos contadores mediante un helper PHP aislado, conserva Clover y
HTML como artefactos, y elimina la excepción N/D de PIM tanto del gate global
como del recibo local. Un denominador PHP vacío pasa a fallar cerrado.

Siguiente paso exacto: aprobar las pruebas focales del runner y del gate,
ejecutar `make coverage-unit COVERAGE_APPS=pim`, actualizar el resumen global,
ejecutar `make verify-quick` y guardar el cambio antes del gate integral y un PR
apilado sobre #48. No se desplegó, fusionó ni tocó producción.

## Completado localmente — gate de ramas al 90 % en cada PR

21 nov 2026. Rama `codex/branch-coverage-gate-90`, apilada sobre el incremento
final de storefronts. El runner ahora compara conteos crudos y exige 90 % de
líneas, ramas y funciones por aplicación; `summary.json` registra
`branch_minimum: 90`. El recibo local valida las tres dimensiones contra el
mismo HEAD limpio y las doce aplicaciones. En ese checkpoint PIM todavía usaba
la excepción 0/0 de Clover; el bloque activo superior la reemplaza por medición
nativa de Xdebug y elimina la excepción.

Las pruebas focales del cambio aprobaron 60/60 y el gate unitario completo
aprobó 437/437. También existen casos fail-closed para rama bajo 90 %, umbral
ausente o bajo, N/D no autorizado y PIM falsificado. `make coverage-unit` sigue
siendo el comando que usa CI, por lo que el nuevo valor por defecto activa la
protección en `unit-coverage-90`; `make qa-pr-check` consume el mismo reporte al
crear el recibo local.

La primera medición global con el umbral activo terminó con código 0. Las ramas
medidas fueron backend 1430/1569 (91.14 %), Literaria 3958/4257 (92.98 %),
Filosófica 3853/4148 (92.89 %), Segundazo 3622/3911 (92.61 %), catálogo 627/693
(90.48 %), Mercado Pago 185/188 (98.40 %), n8n 34/35 (97.14 %), monitoring
147/149 (98.66 %), inventario 501/550 (91.09 %), enriquecimiento 453/496
(91.33 %) y gate 941/1040 (90.48 %). PIM conservó entonces el N/D de Clover; la
medición nativa posterior registra 12/12 ramas. Todas las filas superaron
también 90 % de líneas y funciones.

Siguiente paso exacto: guardar esta bitácora, regenerar la cobertura global
vinculada al HEAD limpio definitivo, repetir `make verify-quick` y ejecutar el
gate completo antes del PR draft. No se desplegó, fusionó ni tocó producción.

## Completado localmente — cobertura de ramas de las tres tiendas al 90 %

21 nov 2026. Rama `codex/storefront-branch-coverage-90`, apilada sobre la
corrección de observabilidad. Se añadieron casos funcionales para catálogo,
sesión, wishlist, búsqueda, producto, checkout, pagos, cuenta y adaptadores; no
se modificó código de producción, exclusiones ni umbrales. La revisión
independiente detectó dos contratos genéricos que solo cargaban módulos y
afirmaban que exportaban; se eliminaron antes de acreditar la cobertura.

Dos mediciones finales consecutivas por tienda, ya sin esos barridos, dejaron:

| Tienda | Líneas | Ramas | Funciones | Suite |
|---|---:|---:|---:|---:|
| Literaria | 21385/22093 (96.80 %) | 3959/4257 (93.00 %) | 668/721 (92.65 %) | 442/442 |
| Filosófica | 21274/21981 (96.78 %) | 3854/4148 (92.91 %) | 666/718 (92.76 %) | 454/454 |
| Segundazo | 20700/21454 (96.49 %) | 3622/3911 (92.61 %) | 639/691 (92.47 %) | 402/402 |

Los reportes incluyen todos los archivos `src`, no contienen rutas de otra
tienda y conservan margen sobre 90 % en las tres dimensiones. `CI=true make
verify-quick`, ejecutado con acceso autorizado por sus dependencias de red y
loopback, terminó con código 0 en todos los componentes y aprobó 437/437 pruebas
del gate. `git diff --check` también terminó con código 0. Los avisos conocidos
de npm, React, módulos experimentales y LibreSSL no fueron fatales.

Siguiente paso exacto: guardar este cierre funcional, separar la activación del
umbral de ramas en su propia rama apilada, regenerar la cobertura global sobre
cada HEAD limpio y ejecutar `make qa-pr-check` antes de crear cada PR draft. No
se desplegó, fusionó ni tocó producción.

## Trabajo activo — observabilidad de ramas de storefronts

21 nov 2026. Rama `codex/storefront-coverage-observability`, basada en el PR
#45. Se corrigió la atribución de c8 para las tres tiendas sin excluir fuentes,
reducir umbrales, ignorar ramas ni cargar menos producción. El loader de pruebas
emitía CommonJS con `esModuleInterop`, por lo que TypeScript generaba helpers
`__importDefault`/`__importStar`; V8 contaba sus decisiones y el sourcemap las
atribuía a imports, firmas y JSX de `src`. El loader ahora emite CommonJS sin
esos helpers, normaliza namespaces al resolver dependencias y todos los tests que
compilan TS reutilizan esa transformación. El recolector borra rangos V8 crudos
anteriores, ejecuta los archivos de storefront en serie y falla cerrado con un
guardrail que conserva la fuente TS y ejecuta ambos outcomes de una rama real.

La prueba focal de `profile-name` conservó 5/5 casos y pasó de 11/23 ramas y
68/79 líneas a 7/9 ramas y 79/79 líneas. Las pruebas focales de los módulos cuya
carga se unificó aprobaron 26/26 en Literaria, 20/20 en Filosófica y 20/20 en
Segundazo; `test_unit_coverage.py` aprobó 16/16 y `git diff --check` terminó con
código 0. Dos mediciones completas consecutivas dejaron estos resultados:

| Tienda | Corrida 1 | Corrida 2 | Estado |
|---|---:|---:|---|
| Literaria | 3549/4028 (88.11 %) | 3548/4028 (88.08 %) | denominador estable; cubiertas ±1 |
| Filosófica | 3462/3924 (88.23 %) | 3463/3924 (88.25 %) | denominador estable; cubiertas ±1 |
| Segundazo | 3297/3729 (88.42 %) | 3297/3729 (88.42 %) | idéntico |

Las líneas fueron idénticas en ambas corridas: Literaria 21199/22093 (95.95 %),
Filosófica 21108/21981 (96.03 %) y Segundazo 20537/21454 (95.73 %). No se afirma
estabilidad completa para Literaria/Filosófica: queda una variación residual de
una rama y una función, compatible con un outcome asíncrono/orden de merge de
V8, separada del inflado determinista del transpile ya eliminado. La primera
ejecución de `make verify-quick` falló en el sandbox porque pnpm no pudo acceder
a `registry.npmjs.org`; la repetición exacta autorizada fuera del sandbox
terminó con código 0 en todos los componentes y aprobó 435/435 pruebas del gate.
Los avisos ya conocidos de React, módulos experimentales y LibreSSL no fueron
fatales.

Siguiente paso exacto: medir el checkpoint funcional ya preparado encima de
esta corrección y continuar con outcomes reales hasta 90 % por tienda. La
variación residual de un único outcome no puede alterar ese umbral, pero debe
seguir documentada. No se ejecutaron gate completo, PR, despliegue ni
producción en este bloque.

## Checkpoint previo — cobertura de ramas de las tres tiendas

21 nov 2026. Rama apilada `codex/storefront-branch-coverage-90`, basada en el
incremento del backend. Los baselines eran Literaria 3737/4723 (79.12 %),
Filosófica 3641/4564 (79.78 %) y Segundazo 3477/4367 (79.62 %). Solo se
ampliaron pruebas y soporte de pruebas para contratos reales de catálogo,
sesión, wishlist, búsqueda, producto, checkout, pagos, cuenta, adaptadores y
componentes interactivos. El loader compartido ahora resuelve
`process.cwd()/src`, de modo que los wrappers ejecutan la fuente de la tienda
llamadora; se retiraron los wrappers que revelaron diferencias legítimas. No se
modificó producción, exclusiones ni umbrales. También se retiró el barrido
genérico de todos los módulos; no cuenta como acreditación funcional.

La suite completa aprobó 445/445 pruebas en Literaria, 457/457 en Filosófica y
405/405 en Segundazo. La medición oficial conjunta
`make coverage-unit COVERAGE_APPS="literaria filosofica segundazo"` terminó con
código 0 por conservar el gate vigente de líneas y dejó: Literaria 21167/22093
líneas (95.81 %), 4326/5044 ramas (85.77 %) y 860/951 funciones (90.43 %);
Filosófica 21055/21981 líneas (95.79 %), 4155/4838 ramas (85.88 %) y 846/934
funciones (90.58 %); Segundazo 20493/21454 líneas (95.52 %), 3924/4598 ramas
(85.34 %) y 815/903 funciones (90.25 %). Por tanto faltan, sin expansión del
denominador, 214, 200 y 215 ramas respectivamente para llegar a 90 %; el
objetivo de este bloque no está aprobado.

`git diff --check` aprobó. El primer `make verify-quick` no ejecutó lint porque
pnpm pidió confirmar la recreación de `node_modules` sin TTY; la repetición
`CI=true` dentro del sandbox quedó bloqueada descargando paquetes desde
`registry.npmjs.org`. Se detuvo ese reintento y la misma orden, autorizada fuera
del sandbox, terminó con código 0: backend 320 pruebas; tiendas 445/457/405;
Mercado Pago 29; catálogo 77 unitarias y 2 integraciones; n8n 5 unitarias y 8
workflows; inventario 60; enriquecimiento 105; monitoring 10 más su integración
HTTP; y gate 434/434. Los avisos de npm, React, módulos experimentales y
LibreSSL ya conocidos no fueron fatales.

Diagnóstico reproducible: el reporte consolidado conserva entre 9 y 27 ramas
unitarias por módulo mapeadas a helpers de transpile TS/CommonJS, imports,
firmas y JSX estático aun cuando los outcomes funcionales focales de esos
módulos superan 90 %. Añadir otro archivo de pruebas puede expandir el
denominador: una repetición de Segundazo pasó de 3877/4561 a 3898/4582
(+21/+21), y los últimos outcomes compartidos de Filosófica produjeron delta
+0/+0 porque ya estaban acreditados. No se ocultó esta brecha con cargas
genéricas ni cambios de instrumentación.

Este checkpoint se guardó localmente y ahora se reaplica sobre la corrección de
source maps descrita arriba. Sus métricas anteriores no son comparables con el
denominador corregido; deben sustituirse por una nueva medición oficial antes de
crear el PR de pruebas. No ejecutar el gate de PR, crear el PR, desplegar ni
tocar producción mientras este bloque siga bajo 90 %.

## Trabajo activo — cobertura de ramas del backend al 90 %

21 nov 2026. Rama apilada `codex/backend-branch-coverage-90`, basada en el
incremento de inventario. El baseline de `apps/libreria/backend` era 1297/1569
ramas (82.66 %). Solo se ampliaron pruebas para acreditar contratos reales de
conciliación y fuentes de inventario, política de segunda mano, contenido y
videos, autenticación por librería, wishlist, snapshots locales, limpieza de
catálogo y comercio colombiano, seed inicial y etapas de importación. Los casos
cubren entradas nulas o malformadas, canales y ubicaciones ambiguos, precios y
reservas, carreras e idempotencia, estados terminales, fallos de guardas y
recuperación de escrituras parciales. No se modificó producción,
instrumentación, exclusiones ni umbrales.

Validación focal: los bloques de conciliación/fuentes aprobaron 29/29; contenido
y videos 15/15; wishlist, autenticación, rutas, origen y cleanup 39/39;
comercio colombiano 7/7; seed y etapa de importación 6/6; política y segunda
mano 18/18; y snapshot local 4/4. La suite unitaria completa del backend aprobó
48/48 suites y 320/320 pruebas. El comando oficial
`make coverage-unit COVERAGE_APPS=backend` terminó con código 0 y dejó
2256/2302 líneas (98.00 %), 1430/1569 ramas (91.14 %) y 442/461 funciones
(95.88 %), una mejora de 133 ramas cubiertas sin cambiar el denominador.
`make verify-quick` detectó primero dos errores de tipos/lint en pruebas nuevas,
que se corrigieron; la repetición dentro del sandbox aprobó backend y las tres
tiendas, pero el proxy bloqueó las dos integraciones HTTP del catálogo. La
repetición exacta autorizada fuera del aislamiento terminó con código 0 en todos
los componentes y aprobó 434/434 pruebas del gate. Los avisos ya conocidos de
npm, React y módulos experimentales no fueron fatales.

Siguiente paso exacto: revisar y guardar este incremento, ejecutar los gates
apilado y completo sobre el HEAD limpio y crear el PR draft sobre el incremento
de inventario. No se ejecutaron gate completo, commit, PR, despliegue ni
producción en este bloque.

## Trabajo activo — cobertura de ramas de inventario al 90 %

21 nov 2026. Rama apilada `codex/inventory-branch-coverage-90`, basada en el
incremento del gate. El baseline de `apps/inventario/bookstore_imports` y sus
scripts era 411/550 ramas (74.73 %). Solo se ampliaron pruebas para acreditar
contratos reales de API/parser/bookstores, puente comercial y pedidos, catálogo
Celesa, outbox de pendientes, conciliación de inventario local y política de
transiciones. Los casos cubren entradas vacías o malformadas, límites, carreras,
reintentos, idempotencia, estados terminales, drift, reservas, costos, moneda,
calendario y fallos de transporte. No se modificó producción, instrumentación,
exclusiones ni umbrales.

Validación focal: API/parser/bookstores aprobaron 23/23; puente/pedidos 25/25;
catálogo Celesa 5/5; pendientes 10/10; inventario local y policy 24/24. Las dos
suites completas aprobaron 60/60 y 73/73 (133 pruebas). El comando oficial
`make coverage-unit COVERAGE_APPS=inventario` terminó con código 0 y dejó
1530/1581 líneas (96.77 %), 501/550 ramas (91.09 %) y 91/93 funciones
(97.85 %), una mejora de 90 ramas cubiertas sin cambiar el denominador.
`make verify-quick`, ejecutado autorizado fuera del sandbox por sus dependencias
npm e integraciones loopback, terminó con código 0 en todos los componentes y
aprobó 434/434 pruebas del gate. Los avisos ya conocidos de npm, React,
módulos experimentales y LibreSSL no fueron fatales.

Siguiente paso exacto: revisar y guardar este incremento, ejecutar los gates
apilado y completo sobre el HEAD limpio y crear el PR draft sobre el incremento
del gate. No se ejecutaron gate completo, commit, PR, despliegue ni producción
en este bloque.

## Trabajo activo — cobertura de ramas del gate al 90 %

21 nov 2026. Rama apilada `codex/gate-branch-coverage-90`, basada en el
incremento de enriquecimiento editorial. El baseline de `test/quality`,
`.agent-workflow` y `test/unit-coverage` era 882/1032 ramas (85.47 %). Solo se
ampliaron pruebas: inventario y profiling de callables Python, errores y rutas
CLI del recolector de cobertura, fingerprint/recibos/hooks/planes del gate, y
outcomes de build, servicios, suites y dispatch del runner. No se modificó
producción, instrumentación, exclusiones ni umbrales.

Validación: las dos suites focales aprobaron 52/52. La primera medición completa
dentro del sandbox quedó bloqueada porque ocho fixtures smoke no pudieron abrir
sockets loopback (`EPERM`); la repetición exacta autorizada fuera del aislamiento
aprobó las 434 pruebas. `make coverage-unit COVERAGE_APPS=gate` terminó con
código 0 y dejó 2415/2575 líneas (93.79 %), 933/1032 ramas (90.41 %) y 169/176
funciones (96.02 %), una mejora de 51 ramas cubiertas sin cambiar el
denominador. `make verify-quick` necesitó la misma repetición autorizada después
de que el sandbox bloqueara `registry.npmjs.org`; terminó con código 0 en todos
los componentes y volvió a aprobar 434/434 pruebas del gate. Los avisos de npm,
React, módulos experimentales y LibreSSL no fueron fatales.

Siguiente paso exacto: revisar y guardar este incremento, ejecutar los gates
apilado y completo sobre el HEAD limpio y crear el PR draft sobre el incremento
de enriquecimiento. No se ejecutaron gate completo, commit, PR, despliegue ni
producción en este bloque.

## Trabajo activo — cobertura de ramas del enriquecimiento editorial al 90 %

21 nov 2026. Rama apilada `codex/enrichment-branch-coverage-90`, basada en el
PR #41. El baseline de `apps/enriquecimiento-editorial` era 401/496 ramas
(80.85 %). Solo se ampliaron pruebas para acreditar contratos reales de
lifecycle del worker (heartbeat, timeout, ownership, apagado y backfill),
parsers y catálogo de Seix Barral, videos y JSON-LD de Anagrama, reparación de
sinopsis ante robots y ediciones concurrentes, y variantes malformadas o
deduplicadas de Asteroide, Acantilado y Periférica. No se modificó producción,
instrumentación, exclusiones ni umbrales.

Validación: las tres suites focales iniciales aprobaron 8/8, 21/21 y 7/7; la
suite unitaria completa del componente aprobó 105/105. El comando oficial
`make coverage-unit COVERAGE_APPS=enriquecimiento` terminó con código 0 y dejó
1099/1164 líneas (94.42 %), 453/496 ramas (91.33 %) y 115/125 funciones
(92.00 %), una mejora de 52 ramas cubiertas sin cambiar el denominador. El
`make -C apps/enriquecimiento-editorial verify-quick` también terminó con
código 0 y volvió a aprobar las 105 pruebas. El único aviso fue el ya conocido
de `urllib3` sobre LibreSSL, no fatal.

Siguiente paso exacto: revisar y guardar este incremento, ejecutar los gates
apilado y completo sobre el HEAD limpio y crear el PR draft sobre #41. No se
ejecutaron gate completo, commit, PR, despliegue ni producción en este bloque.

## Trabajo activo — cobertura de ramas de Mercado Pago al 90 %

21 nov 2026. Rama apilada `codex/mercadopago-branch-coverage-90`, basada en el
PR #40. El baseline del plugin era 131/163 ramas (80.37 %). Solo se amplió
`tests/unit/provider.test.cjs` con contratos de comportamiento para URL e IDs
inválidos, búsquedas vacías, estados y captura autorizada, metadata/binding,
refunds y cancelaciones no confirmadas, expiración, update/retrieve/delete y
webhooks soportados, desconocidos o mal firmados. No se modificó producción,
instrumentación, exclusiones ni umbrales.

Validación: la prueba focalizada aprobó 27/27. El comando oficial
`make coverage-unit COVERAGE_APPS=mercadopago` terminó con código 0 y dejó
298/303 líneas (98.35 %), 185/188 ramas (98.40 %) y 29/30 funciones
(96.67 %). `service.ts` quedó en 252/252 líneas, 151/153 ramas y 21/21
funciones; `security.ts`, en 23/23 líneas, 24/24 ramas y 3/3 funciones. El
denominador de ramas creció al materializar outcomes adicionales de V8; estos
conteos son el resultado autoritativo. El verify rápido del componente aprobó
lint, typecheck, build y 29/29 unitarias. Los avisos de npm sobre `http-proxy`
no fueron fatales.

Siguiente paso exacto: revisar y guardar este incremento, ejecutar los gates
apilado y completo sobre el HEAD limpio y crear el PR draft sobre #40. No se
ejecutaron gate completo, commit, PR, despliegue ni producción en este bloque.

## Trabajo activo — cobertura de ramas del catálogo al 90 %

21 nov 2026. Rama apilada `codex/catalog-branch-coverage-90`, basada en el PR
#39. El baseline de `apps/catalogo-libros` era 613/686 ramas (89.36 %). Solo se
ampliaron pruebas: la cola de sincronización acredita el estado pendiente y la
fusión conservadora del delta más antiguo; la política pública cubre respuestas
Directus sin `data`, reconciliación ya estable y rollback sin recursos; y el
catálogo Akeneo verifica idiomas conocidos y el fallback de locale. No se
modificó producción, instrumentación, exclusiones ni umbrales.

Validación focal: 20/20 pruebas aprobaron. La medición oficial
`make coverage-unit COVERAGE_APPS=catalogo` terminó con código 0 y dejó
3306/3538 líneas (93.44 %), 627/693 ramas (90.48 %) y 115/125 funciones
(92.00 %). El denominador de ramas creció al materializar outcomes adicionales
de V8; estos conteos son el resultado autoritativo. El primer
`make -C apps/catalogo-libros verify-quick` aprobó lint y 77/77 unitarias, pero
el sandbox bloqueó las dos integraciones con `listen EPERM 127.0.0.1`; la
repetición exacta autorizada fuera del aislamiento aprobó lint, 77/77 unitarias
y 2/2 integraciones.

Siguiente paso exacto: revisar y guardar este incremento, ejecutar los gates
apilado y completo sobre el HEAD limpio y crear el PR draft sobre #39. No se
ejecutaron gate completo, commit, PR, despliegue ni producción en este bloque.

## Trabajo activo — cobertura de requisitos de rendimiento al 90 %

20 nov 2026. Rama apilada `feat/performance-requirement-coverage-90`, basada
en el PR draft #38. Se está añadiendo un denominador versionado de doce
requisitos observables acreditados por los cuatro casos JUnit de rendimiento:
payloads de catálogo, búsqueda y contenido; latencia HTTP tras warm-up;
errores y latencia bajo navegación concurrente; y LCP, CLS y respuesta de
búsqueda ISBN en escritorio y móvil. Ocho requisitos son críticos. No se
modifican `budgets.json`, producción ni los límites existentes.

El manifiesto debe cubrir exactamente todas las claves numéricas de
`budgets.json` y todos los casos ejecutados bajo `tests.performance.*`. La
evidencia queda ligada al recorrido, `HEAD`, hash de fuentes y SHA-256. La
fórmula usa aritmética entera (`cubiertos * 100 >= 90 * total`) y exige además
el 100 % de los críticos. La comparación con la base impide bajar el mínimo,
eliminar o redefinir requisitos, retirar presupuestos o recorridos y degradar
criticidad. `qa-ci` ejecutará el universo completo de rendimiento.

Implementación terminada sin cambios a presupuestos ni producción. Checker,
runner, gate, CI y guardrails aprobaron 88/88 pruebas focales; la suite unitaria
completa aprobó 425/425. `make coverage-unit COVERAGE_APPS=gate` terminó con
código 0: 2365/2575 líneas (91.84 %), 882/1032 ramas observadas (85.47 %) y
163/176 funciones (92.61 %). El primer `verify-quick` no alcanzó las pruebas
porque el sandbox bloqueó `registry.npmjs.org`; la repetición exacta fuera del
aislamiento terminó con código 0 en todos los componentes y volvió a aprobar
425/425 en el harness.

Siguiente paso exacto: revisión principal del diff, commit y medición global;
ejecutar los gates apilado/completo y exigir 12/12 requisitos, 4/4 casos y
críticos al 100 % antes del PR draft. No hubo commit, PR, despliegue ni
producción en este bloque.

## Trabajo activo — cobertura de estados visuales al 90 %

20 nov 2026. Rama apilada `feat/visual-state-coverage-90`, basada en el PR
draft #37. Se añadió un denominador versionado de diez celdas superficie ×
estado × viewport: principal sembrada, catálogo sembrado, búsqueda con
resultados y sugerencias, bolsa anónima vacía y ficha disponible, cada una en
1280×900 y 390×844. Ocho celdas de catálogo, búsqueda, bolsa y ficha son
críticas. La fórmula exacta es `cubiertas * 100 >= 90 * total`, con críticas al
100 %.

El checker exige correspondencia exacta entre manifiesto, casos JUnit
`tests.visual.*`, capturas actuales y las diez PNG versionadas. Verifica
dimensiones, exige el JUnit de comparación aprobado y registra SHA-256 de JUnit,
captura y baseline ligados a `HEAD` y al hash de fuentes. La comparación con la
rama base
impide eliminar o redefinir celdas y degradar criticidad. `qa-baselines` elimina
evidencia previa y nunca acredita cobertura; solo una ejecución posterior de
`qa-visual` puede recrearla. El gate local, CI y el recibo exigen ahora
`visual-coverage`.

Validación focal: checker, runner, guardrails y gate aprobaron 83/83; la suite
unitaria completa aprobó 393/393 fuera del sandbox para permitir los sockets
loopback de `test_smoke.py`. La medición focal
`make coverage-unit COVERAGE_APPS=gate` terminó con código 0: 2200/2404 líneas
(91.51 %), 813/958 ramas (84.86 %) y 153/166 funciones (92.17 %).
La revisión principal repitió las 83/83 focales y `CI=true make verify-quick`
terminó con código 0 en todos los componentes, incluido el harness 393/393. No se
modificaron baselines ni producción. No hubo commit, PR, despliegue ni
producción en este bloque.

Siguiente paso exacto: guardar el commit, ejecutar la medición global y los
gates apilado/completo; el gate real debe acreditar 10/10 estados antes del PR.

## Trabajo activo — cobertura de journeys E2E al 90 %

20 nov 2026. Rama apilada `feat/e2e-journey-coverage-90`, basada en el
incremento de cobertura de integración. Se añadió un denominador versionado de
23 journeys o estados observables con 30 variantes JUnit exactas de Chromium,
viewport y preferencia de movimiento. Un journey queda cubierto únicamente si
aprueban todas sus variantes; la fórmula es
`cubiertos * 100 >= 90 * total` y los siete journeys críticos deben estar al
100 %. La evidencia queda ligada a `HEAD`, hash de fuentes y SHA-256.

El checker exige correspondencia exacta con todos los casos ejecutados bajo
`tests.e2e.*`, rechaza duplicados, omisiones, skips y artefactos obsoletos. La
comparación contra la rama base impide eliminar journeys, reducir variantes,
redefinir su semántica o degradar criticidad en la misma PR. `qa-ci` ejecuta
ahora el universo E2E completo en vez de limitarlo a `smoke`; el gate local y
CI exigen `e2e-coverage`. El alcance declarado es Chromium y las variantes
versionadas, no Firefox/Safari, Google externo, cobros reales ni píxeles.

Validación: checker + runner + guardrails aprobaron 85/85 tanto en la revisión
principal como en la implementación delegada; la suite unitaria completa
aprobó 366/366. `CI=true make verify-quick` terminó con código 0 en todos los
componentes y volvió a aprobar el harness 366/366. La medición focal
`make coverage-unit COVERAGE_APPS=gate` terminó con código 0: 2014/2206 líneas
(91.30 %), 734/870 ramas (84.37 %) y 144/157 funciones (91.72 %). No hubo
todavía gate completo, PR, despliegue ni producción en este bloque.

Siguiente paso exacto: guardar el commit, medir cobertura global y ejecutar los
gates apilado/completo; el gate real debe producir 23/23 journeys y 30/30
variantes antes del PR draft.

## Trabajo activo — cobertura de escenarios de integración al 90 %

20 nov 2026. Rama apilada `feat/integration-scenario-coverage-90`, basada en
el PR draft #35. Ese PR quedó publicado tras aprobar `verify-quick`, cobertura
unitaria, gates apilado/completo y cobertura contractual 14/14 (100 %, críticos
al 100 %).

Se añadió un inventario versionado de 36 escenarios de integración concretos,
incluidas las variantes parametrizadas de viewport y mutación CSV. Cada fila
declara sus recorridos aplicables, dimensión y criticidad. El checker selecciona
el denominador por `QA_PATH`, exige la fórmula entera
`cubiertos * 100 >= 90 * total`, críticos al 100 %, y rechaza casos ejecutados
no inventariados. La evidencia JUnit queda sellada al recorrido, `HEAD`, hash de
fuentes y SHA-256; `qa-ci` deja de reducir integración a smoke para cubrir todo
el universo core. El gate local y CI ejecutan el checker.

Validación: las 33 pruebas focales del checker aprobaron, incluida la igualdad
exacta entre manifiesto y selección pytest en los siete recorridos. La suite
unitaria completa aprobó 337/337 fuera del sandbox (la primera ejecución tuvo
322 aprobadas y 8 bloqueos `EPERM` de loopback, que no contaron). La medición
focal `make coverage-unit COVERAGE_APPS=gate` terminó con código 0: 1875/2063
líneas (90.89 %), 674/808 ramas (83.42 %) y 137/150 funciones (91.33 %). No
hubo commit, gate completo, PR, despliegue ni producción en ese bloque. La
revisión principal confirmó 89/89 pruebas focales y el `verify-quick` global
aprobó todos los componentes, incluido el harness 337/337.

El primer gate apilado se bloqueó en la suite unitaria Docker: cinco pruebas de
inventario asumían los nodeids host, donde no aparece el parámetro `chromium`,
mientras el runner real sí lo incluye. La comparación ahora normaliza únicamente
ese segmento de fixture en ambos lados; conserva archivo, prueba y variante de
viewport. La prueba focal aprobó 33/33 tanto en host como dentro del runner
Docker. El gate fallido no cuenta como aprobación y debe repetirse desde cero
sobre el commit corregido.

Siguiente paso exacto: revisar el diff, guardar el incremento y repetir
`verify-quick`, cobertura global y los gates obligatorios antes del PR draft
sobre #35.

## Trabajo activo — cobertura de requisitos contractuales al 90 %

20 nov 2026. Rama apilada `feat/contract-requirement-coverage-90`, basada en
el incremento de ramas de monitoring. Se añadió un denominador versionado de
14 requisitos: los diez nodeids pytest de contratos y cuatro relaciones Pact.
El checker no usa pass-rate como cobertura: exige que cada caso pytest esté
aprobado en un JUnit sellado y que cada Pact haya sido generado por el
consumidor y verificado por el proveedor sobre los mismos bytes. La evidencia
queda ligada al `HEAD`, al hash completo de fuentes y al SHA-256 del artefacto.
La fórmula exacta es `cubiertos * 100 >= 90 * total`, con denominador positivo,
y todos los requisitos críticos deben estar cubiertos.

El runner genera la evidencia JUnit para `contracts` y `all`; `qa-ci` ejecuta
ahora los diez contratos, no solo los cinco smoke. El checker exige además que
todos los casos JUnit bajo `tests.contracts.*` estén inventariados, por lo que
añadir una prueba o reducir el denominador sin actualizar el manifiesto falla
cerrado. El runner Pact acumula las fases separadas de CI y vuelve a invalidar
la verificación si regenera un contrato. El gate local y `quality-gate` ejecutan
el checker antes de aprobar,
y el recibo incluye `contract-coverage`. El checker tiene 36/36 regresiones y
la suite unitaria completa, repetida fuera del sandbox para permitir los sockets
loopback de `test_smoke.py`, aprobó 304/304. `CI=true make verify-quick` aprobó
todos los componentes antes de guardar el primer commit. La primera medición
oficial bloqueó correctamente el gate en 1744/1940 líneas (89.90 %) tras crecer
el checker; se añadieron regresiones de sus validaciones de esquema y
procedencia, sin exclusiones ni cambios de umbral. Falta repetir la medición y
los gates sobre el commit corregido. No hubo PR, despliegue ni producción.

Siguiente paso exacto: revisar el diff, guardar el incremento en un commit,
ejecutar `make verify-quick` y los gates obligatorios sobre el HEAD limpio; el
gate real debe producir 14/14 antes de crear el PR draft apilado.

## Trabajo activo — cobertura de ramas de monitoring al 90 %

20 nov 2026. Rama apilada `feat/monitoring-branch-coverage-90`, basada en el
PR #33. El baseline era 119/135 ramas (88.15 %) en monitoring, con la mayor
concentración de outcomes pendientes en el clasificador puro
`apps/monitoring/agent/routes.cjs`. Solo se ampliaron sus pruebas unitarias:
se cubren las etiquetas acotadas de health, telemetría, assets, pagos, cuenta,
administración, catálogo, búsqueda, bolsa y checkout, además de métodos no
admitidos y las dos señales de tráfico sintético. No se modificó producción,
instrumentación, exclusiones ni umbrales.

Validación: la prueba focalizada aprobó 2/2. El primer
`make -C apps/monitoring verify-quick` aprobó 10/10 unitarias, pero el sandbox
bloqueó el socket local de la integración (`listen EPERM 127.0.0.1`); la
repetición exacta autorizada fuera del aislamiento aprobó 10/10 unitarias y
1/1 integración. `make coverage-unit COVERAGE_APPS=monitoring` terminó con
código 0: 153/153 líneas (100 %), 147/149 ramas (98.66 %) y 8/8 funciones
(100 %). `routes.cjs` quedó en 26/26 líneas y 54/54 ramas. El denominador de
ramas aumentó al ejecutar todos los outcomes que V8 antes no materializaba;
los conteos de esta medición son el resultado autoritativo.

Siguiente paso exacto: guardar este incremento, ejecutar los gates apilado y
completo requeridos sobre el HEAD limpio y crear el PR draft sobre #33. Esos
gates y la publicación no se ejecutaron en este bloque por alcance explícito.

## Trabajo activo — enforcement de cobertura de funciones al 90 %

20 nov 2026. Rama apilada `feat/function-coverage-90-enforcement`, basada en
el HEAD `ac08567` del PR draft #32. Ese PR dejó todas las aplicaciones con
denominador de funciones medible en al menos 90 % y aprobó `verify-quick`, la
medición global y los gates apilado y completo contra `origin/main`.

El runner todavía deja `function_minimum` en `null` y el recibo solo verifica
líneas. Este PR debe hacer fallar cerrado cualquier fila con funciones bajo
90 %, denominador ausente o evidencia obsoleta, sin activar aún el umbral de
ramas de PIM. También debe probar el validador de contadores crudos y documentar
el contrato de CI/PR.

Siguiente paso exacto: actualizar runner, validador del recibo, pruebas y
documentación; ejecutar la suite focalizada, `verify-quick`, medición global y
los gates obligatorios antes del PR draft sobre #32.

Implementación: el runner exige contadores crudos de líneas y funciones con
denominador positivo y mínimo 90 %, publica `function_minimum: 90` y deja ramas
sin umbral. El recibo revalida ambas dimensiones y falla ante evidencia
parcial, obsoleta o insuficiente. Las 35 pruebas focalizadas y `verify-quick`
aprobaron. La medición global bajo el nuevo contrato terminó con código 0 en
las doce aplicaciones; las tiendas quedaron en 848/941, 840/930 y 811/900
funciones, y PIM conserva ramas `N/D` pero funciones 3/3 medibles.

Siguiente paso exacto actualizado: regenerar la medición sobre el HEAD final,
ejecutar los gates apilado y completo contra `origin/main`, y crear el PR draft
sobre #32 únicamente mediante `make pr`.

## Trabajo completado — cobertura de funciones storefront, bloque UI

20 nov 2026. Rama apilada `feat/storefront-function-coverage-ui`, basada en
el HEAD `0078c5f` del PR draft #31. Los bloques anteriores de datos/API y
páginas/componentes estáticos dejaron las tiendas en Literaria 810/939
funciones (86.26 %), Filosófica 802/928 (86.42 %) y Segundazo 774/898
(86.19 %). El PR #31 aprobó `verify-quick`, la medición oficial de las doce
aplicaciones y el gate completo contra `origin/main`: harness 268/268, visual
10/10, inventario real 9/9, recorrido cruzado 80/80 y todos los Pact.

Este bloque final debe superar 90 % de funciones en las tres tiendas mediante
pruebas de comportamiento de interacciones UI comunes. Solo se añadirán
pruebas; no se tocarán producción, runner, umbrales ni exclusiones. Debido a
que importar nuevas superficies puede ampliar el denominador V8, el objetivo
operativo es cubrir al menos 40–45 callables netos por tienda y volver a medir
las tres aplicaciones, sin inferir el resultado desde el inventario estático.

Siguiente paso exacto: auditar los informes `coverage-final.json` y las suites
existentes, seleccionar componentes interactivos comunes con contratos
observables, añadir una suite equivalente por tienda y ejecutar pruebas
focalizadas antes de la medición oficial.

Implementación: una suite idéntica de 10 casos por tienda cubre callbacks de
búsqueda, carrusel, navegación, carrito, wishlist, videos, tarjetas e imágenes,
botones de guardado, avisos, logout, nudge de envío, limpieza de filtros y la
frontera de error de ruta. Solo se añadieron pruebas y los tres archivos tienen
el mismo SHA-1. La repetición focalizada aprobó 10/10 en cada tienda y la
medición focalizada terminó con código 0: Literaria 853/946 funciones
(90.17 %), Filosófica 840/930 (90.32 %) y Segundazo 810/899 (90.10 %). La
medición global de las doce aplicaciones también terminó con código 0 y dejó
el resultado autoritativo en Literaria 848/941 (90.12 %), Filosófica 840/930
(90.32 %) y Segundazo 811/900 (90.11 %).

Siguiente paso exacto actualizado: guardar las suites, ejecutar
`CI=true make verify-quick`, repetir la medición global de las doce aplicaciones
y completar los gates apilado y de `origin/main` antes del PR draft sobre #31.

## Trabajo completado — cobertura de funciones storefront, bloque páginas

20 nov 2026. Rama apilada `feat/storefront-function-coverage-pages`, basada en
el HEAD `1c8092d` del PR draft #30. El bloque previo añadió pruebas comunes de
datos/API/server y quedó publicado sobre #29 después de aprobar `verify-quick`,
la medición global, el gate normal contra #29 y el gate completo contra
`origin/main` (268 unitarias del harness, 10 visuales, 9 de inventario real,
80/80 del recorrido cruzado y todos los Pact).

Baseline reproducido en el HEAD final: Literaria 780/932 funciones (83.69 %),
Filosófica 772/921 (83.82 %) y Segundazo 744/891 (83.50 %). Este segundo bloque
debe añadir otras 25–30 funciones netas por tienda mediante páginas, server
components y componentes estáticos comunes. Solo se añadirán pruebas; no se
tocarán producción, runner, umbrales ni exclusiones, y se evitarán tanto las
rutas ya cubiertas por #30 como wrappers sintéticos duplicados por source maps.

Siguiente paso exacto: auditar funciones aún no cubiertas y suites existentes,
seleccionar superficies de página comunes con contratos observables y validar
una focalizada por tienda antes de medir las tres aplicaciones.

Implementación: una suite idéntica de 7 casos por tienda cubre páginas server
de direcciones, perfil, pedidos y confirmación; nueve skeletons; cuatro iconos;
cuatro primitivas comunes y los estados estáticos de carrito vacío/login. Solo
se añadieron pruebas. La repetición independiente aprobó 7/7 en cada tienda,
los tres archivos tienen el mismo SHA-1 y `git diff --check` pasó. La medición
oficial terminó con código 0: Literaria 810/939 funciones (86.26 %), Filosófica
802/928 (86.42 %) y Segundazo 774/898 (86.19 %), un delta simétrico de +30
funciones cubiertas y +7 de denominador en cada aplicación.

Siguiente paso exacto actualizado: guardar suites y continuidad, ejecutar
`CI=true make verify-quick`, repetir la medición global y completar los gates
apilado y de `origin/main` antes del PR draft sobre #30. Después faltará el
bloque final de interacciones UI para superar 90 % en las tres tiendas.

`verify-quick` y la medición oficial de las doce aplicaciones terminaron con
código 0. El gate normal contra #30 aprobó; el primer gate contra `origin/main`
se perdió por corrupción de `metadata.db` al agotarse el disco y no contó como
aprobación. Tras reiniciar Colima y limpiar 14.88 GB de caché Docker no usada
con autorización explícita, la medición reprodujo exactamente las cifras y el
gate completo aprobó todas sus fases. La rama se publicó y el PR draft #31
quedó apilado sobre #30. No se fusionó ni desplegó nada.

## Trabajo completado — cobertura de funciones storefront, bloque datos/API

20 nov 2026. Rama apilada `feat/storefront-function-coverage-data`, basada en
el HEAD `8f2a411` del PR draft #29. Ese PR elevó backend a 421/461 funciones
(91.32 %) y aprobó `verify-quick`, la medición global y dos gates completos:
contra #28 y contra `origin/main`, ambos con 268 unitarias del harness, 10
visuales, 9 de inventario real, 80/80 del recorrido cruzado y todos los Pact.

Las tiendas permanecen en Literaria 754/924 (81.60 %), Filosófica 746/913
(81.71 %) y Segundazo 719/884 (81.33 %). Para llegar a 90 % necesitan al menos
78, 76 y 77 funciones adicionales respectivamente. El trabajo se dividirá en
PR pequeños: primero datos/API/server, después páginas/componentes estáticos y
por último interacciones UI. Este primer bloque debe añadir aproximadamente
25–30 funciones cubiertas por tienda mediante pruebas de comportamiento, sin
cambiar producción, umbrales ni exclusiones.

Siguiente paso exacto: auditar los `coverage-final.json` de las tres tiendas y
sus suites existentes, elegir un conjunto común de contratos de datos/API que
produzca cobertura simétrica y ejecutar pruebas focalizadas antes de medir las
tres aplicaciones. No declarar 90 % hasta completar los PR posteriores.

Implementación: una suite equivalente de 11 casos por tienda cubre utilidades y
errores seguros, locale del SDK, onboarding, robots/error raíz, búsqueda de
catálogo, GET/POST de búsquedas frecuentes, callback Google, estado y retorno
Mercado Pago, loteo/orden de productos y fronteras server de cuenta. No se
tocaron producción, runner, umbrales ni exclusiones. Repetición independiente:
11/11 en cada tienda y `git diff --check` aprobado. La medición oficial terminó
con código 0: Literaria 779/931 funciones (83.67 %, +25 netas), Filosófica
772/921 (83.82 %, +26) y Segundazo 744/891 (83.50 %, +25); sus suites completas
aprobaron 366/366, 355/355 y 346/346 respectivamente.

Siguiente paso exacto actualizado: guardar las tres suites y continuidad,
ejecutar `CI=true make verify-quick`, repetir la medición global de las doce
aplicaciones y completar los gates apilado y de `origin/main` antes de crear el
PR draft sobre #29. Las tiendas todavía no están al 90 %; los siguientes PR
cubrirán páginas/componentes y después interacciones UI.

El HEAD final reprodujo una entrada adicional del mapa V8 en Literaria:
780/932 (83.69 %); Filosófica y Segundazo conservaron 772/921 y 744/891. Tanto
el gate normal contra #29 como el gate completo requerido por el hook contra
`origin/main` aprobaron. La rama se publicó y el PR draft #30 quedó apilado
sobre #29. No se añadieron etiquetas humanas ni se fusionó o desplegó nada.

## Trabajo completado — cobertura de funciones backend al 90 %

20 nov 2026. Rama apilada `feat/function-coverage-90-backend`, basada en el
HEAD `1e096bd` del PR draft #28. Ese PR elevó Enriquecimiento a 115/125
funciones (92.00 %) con pruebas de comportamiento, y aprobó `verify-quick`, la
medición global, el gate de componente contra #27 y el gate completo contra
`origin/main` (268 unitarias del harness, 10 visuales, 9 de inventario real,
80 de la suite cruzada y todos los Pact).

Backend permanece en 402/461 funciones (87.20 %) y necesita al menos trece
callables adicionales para alcanzar 415/461 (90.02 %). El inventario previo
prioriza contratos reales: `up`/`down` de tres migraciones, reconciliación de
catálogo, subscriber de inventario, retorno y sesión propia de Mercado Pago, y
funciones públicas de wishlist. No se modificarán producción, umbrales ni
exclusiones para inflar el resultado.

Siguiente paso exacto: añadir pruebas unitarias que ejerciten esos contratos,
medir backend y exigir al menos 90 % de funciones con margen. Después ejecutar
`CI=true make verify-quick`, medición global y los gates obligatorios antes de
crear un PR draft apilado sobre #28.

Implementación: cuatro suites nuevas y una ampliada cubren los seis métodos de
migración, reconciliación por id/ISBN y ausencia, eventos de inventario con
deduplicación, retorno y sesión propia de Mercado Pago, tipos wishlist y vistas
públicas filtradas. No se cambió producción, umbrales ni exclusiones. La
repetición independiente aprobó 5/5 suites y 25/25 pruebas focalizadas. La
medición oficial aprobó 47/47 suites y 286/286 pruebas del backend: 2163/2297
líneas (94.17 %), 1297/1569 ramas (82.66 %) y 421/461 funciones (91.32 %),
diecinueve callables más que el baseline y seis de margen sobre el mínimo.
Siguiente paso exacto actualizado: guardar estas pruebas, ejecutar
`CI=true make verify-quick` y repetir la medición global sobre el HEAD limpio.

`verify-quick` no aprobó en los dos primeros intentos: primero ESLint rechazó
dos escapes innecesarios de la prueba SQL; después TypeScript detectó que el
fixture de reconciliación usaba un cuerpo `unknown`. Ambos defectos se
corrigieron únicamente en las pruebas y sus focalizadas volvieron a pasar. La
tercera ejecución global terminó con código 0: backend 47/47 suites y 286/286
pruebas, catálogo 74+2, n8n 5+8, inventario 48, enriquecimiento 90, monitoring
10 y gate 268, además de las tres tiendas y Mercado Pago. Siguiente paso exacto
actualizado: medir las doce aplicaciones sobre el HEAD limpio y ejecutar los
gates apilado y de `origin/main`; no crear PR si alguna etapa falla.

La medición global terminó con código 0 y confirmó backend en 421/461
funciones (91.32 %) con las doce filas aprobadas. El gate apilado ejecutó la
ruta completa por las fronteras críticas tocadas, pero dos intentos terminaron
1/80: el producto sintético ya estaba `published/ready` en admin y aun así el
primer GET público devolvía 404. No se aceptó como aprobación. Se corrigió la
carrera del harness usando el `wait_for` existente también para la propagación
pública, conservando las mismas aserciones de id, precio, inventario y página.
La reproducción exacta contra los servicios reales aprobó 1/1 en 10.27 s.
Siguiente paso exacto actualizado: guardar la estabilización, volver a ejecutar
`verify-quick` y la cobertura global sobre el nuevo HEAD, y repetir el gate
completo; no publicar si el recorrido no termina con código 0.

La repetición dejó las doce mediciones aprobadas, pero el gate se detuvo antes
de integración: las 62 unitarias de scripts ERP tuvieron tres errores porque
la imagen del runner instalaba `requests==2.34.2` como un paquete vacío, sin
`Session`. Se alinearon `requirements.txt` y el lock con la versión funcional
2.32.5 ya usada por Enriquecimiento y el Dockerfile ahora verifica durante el
build que `Session` sea importable. La imagen se reconstruyó desde el lock y la
suite exacta aprobó 62/62. Siguiente paso exacto actualizado: guardar esta
reparación del entorno, repetir `verify-quick`, cobertura global y el gate
completo desde un HEAD limpio; la ejecución fallida no cuenta como aprobación.

## Trabajo activo — cobertura de funciones Python al 90 %

20 nov 2026. Rama apilada `feat/function-coverage-90-python`, basada en el
HEAD `bdce315` del PR draft #27. Ese PR quedó abierto sobre
`feat/function-coverage-observability` después de aprobar `verify-quick`, la
medición global y los gates completos tanto contra su base apilada como contra
`origin/main`. El segundo gate tuvo una carrera transitoria de la fixture de
canales de venta (cinco HTTP 422); una repetición completa desde entorno limpio
aprobó harness 268/268, visual 10/10, inventario real 9/9, full 80/80 y todos
los Pact. No se omitió ninguna comprobación.

El baseline reproducible deja enriquecimiento en 109/125 funciones (87.20 %),
por lo que necesita cuatro llamadas adicionales para superar el mínimo. El
análisis de solo lectura identificó un bloque cohesivo en
`enrichment/seix_catalogue.py`: construcción del spider, request inicial,
errores, catálogo paginado y refresco de caché. Probar sus contratos públicos
debe cubrir al menos seis callables y proyecta 115/125 (92.00 %) sin excluir
código productivo ni activar todavía el gate global, pues backend y storefronts
siguen por debajo de 90 %.

Siguiente paso exacto: añadir pruebas unitarias de comportamiento para catálogo
válido/vacío/paginado, error de request y caché fresca/obsoleta con fallo de
subproceso; ejecutar la suite focalizada, medir enriquecimiento y confirmar al
menos 90 % de funciones. Después ejecutar `CI=true make verify-quick`, guardar
los cambios, medir las doce apps y completar los gates obligatorios antes de
crear el siguiente PR draft apilado sobre #27.

Implementación: dos pruebas nuevas ejercen la construcción, request inicial,
error, catálogo válido/vacío/paginado y el refresco con caché fresca u obsoleta,
incluido el fallo del subproceso que preserva el índice previo. No se modificó
código productivo, umbrales ni exclusiones. La repetición independiente de la
focalizada aprobó 17/17; la medición oficial aprobó la suite completa de 90
casos y elevó enriquecimiento a 1068/1164 líneas (91.75 %), 401/496 ramas
(80.85 %) y 115/125 funciones (92.00 %). Siguiente paso exacto actualizado:
guardar pruebas y continuidad, ejecutar `CI=true make verify-quick` sobre el
HEAD limpio y repetir la medición global de las doce aplicaciones.

Verificación global: `CI=true make verify-quick` terminó con código 0 en los
once adaptadores (backend 275, catálogo 74+2, n8n 5+8, inventario 48,
enriquecimiento 90, monitoring 10 y gate 268, además de las tres tiendas y
Mercado Pago). La medición global posterior también terminó con código 0 y las
doce filas aprobaron su mínimo de líneas. Enriquecimiento reprodujo 91.75 % de
líneas, 80.85 % de ramas y 92.00 % de funciones; los demás denominadores se
mantuvieron: backend 87.20 % y las tiendas 81.60/81.71/81.33 % de funciones.
Siguiente paso exacto actualizado: guardar este recibo de continuidad, repetir
la medición sobre el HEAD final si cambia su hash y ejecutar el gate completo
contra `feat/python-function-coverage`; no publicar el PR si alguna etapa falla.

## Trabajo activo — observabilidad de cobertura de funciones

20 nov 2026. Rama apilada `feat/function-coverage-observability`, basada en el
HEAD `05d5d27` del PR draft #25. El commit inicial `0e77b1c` trasladó a esta
rama el registro de continuidad sin modificar #25.

El runner conserva ahora contadores crudos y porcentaje de funciones para
Jest/c8 y para `methods`/`coveredmethods` de Clover. Un denominador cero queda
`N/D`. Inventario, enriquecimiento y el gate quedan explícitamente `N/D` porque
coverage.py no expone un denominador equivalente; nunca se reutilizan líneas.
Mercado Pago rechaza archivos `dist` que sobrevivan al remapeo, para evitar
duplicar código compilado y `src`. Los reportes previos se eliminan antes de
medir. `function_minimum` permanece `null` y el gate vigente sigue dependiendo
únicamente del 90 % de líneas.

Validación focalizada independiente: 49/49 pruebas aprobaron, junto con
`py_compile` usando caché local y `git diff --check`. La primera medición global
dentro del sandbox no contó como aprobación: gate tuvo 251 aprobadas y 8 errores
`EPERM` al abrir localhost, y PIM no pudo escribir la actividad Buildx. La
repetición autorizada fuera del sandbox terminó con código 0 y mantuvo las doce
filas aprobadas por líneas. Funciones: backend 87.20 %, Literaria 81.60 %,
Filosófica 81.71 %, Segundazo 81.33 %, catálogo 92 %, Mercado Pago 90 %, n8n
100 %, monitoring 100 % y PIM 100 % (3/3 métodos); las tres aplicaciones Python
quedan N/D. El baseline completo está en `test/unit-coverage/README.md`.
`CI=true make verify-quick` terminó después con código 0 en los once
adaptadores: backend 275, Mercado Pago 20, catálogo 74+2, n8n 5+8, inventario
48, enriquecimiento 88, monitoring 10 y gate 259/259, además de las tres suites
de storefront. Solo aparecieron los avisos no fatales ya documentados.

En #25, `verify-full` falló deliberadamente porque el PR draft no tiene la
etiqueta humana `ready-to-merge`; el log confirma `HAS_READY_LABEL=false`. Los
agentes no añaden esa etiqueta. Los checks técnicos restantes se dejaron en
curso.

El cierre quedó en `96ec28b`: la medición limpia reprodujo el baseline con
código 0; el gate completo contra `feat/branch-coverage-observability` aprobó
harness 259/259, visual 10/10, inventario real 9/9, full 80/80 y todos los Pact.
El hook exigió además el plan distinto de `origin/main`; esa segunda ejecución
completa aprobó los mismos bloques. La rama se publicó con recibo vigente y el
PR draft #26 quedó apilado sobre #25, con checks remotos en curso y sin etiqueta
humana `ready-to-merge`.

Siguiente paso exacto: en `feat/python-function-coverage`, basada en `96ec28b`,
instrumentar un denominador reproducible de callables Python para inventario,
enriquecimiento y gate. Debe inventariar módulos nunca importados, funciones,
métodos, anidadas, lambdas y async, excluir solo code objects implícitos de
comprehensions, unir las suites aplicables de inventario y registrar llamadas
con `sys.setprofile`/`threading.setprofile`. Añadir regresiones de decoradores,
async, métodos, lambdas, módulos nunca importados y denominador cero. Este PR
solo habilita medición; todavía no activa 90 % de funciones.

Implementación del 20 nov: `python_functions.py` compila el alcance sin
importarlo, inventaría funciones, métodos, async, anidadas, lambdas y módulos no
importados, excluye frames implícitos de comprensiones/generadores y registra
llamadas con `sys.setprofile` y `threading.setprofile`. La identidad combina
ruta, primera línea, nombre y huella del code object; los artefactos llevan
digest del inventario y la combinación falla ante digest obsoleto o IDs
desconocidos. Inventario une sus dos suites antes de calcular el porcentaje.

Validación independiente: 58/58 pruebas focalizadas, `py_compile` y
`git diff --check` aprobaron. La primera medición reveló honestamente que el
nuevo helper bajaba las líneas del gate a 89.98 %; no se cambió umbral ni
exclusiones. Se añadió una regresión de fallo cerrado para IDs desconocidos, que
cubre la ruta productiva. La repetición terminó con código 0: inventario
90.13 % líneas y 92.47 % funciones (86/93), enriquecimiento 90.12 % y 87.20 %
(109/125), gate 90.03 % y 90.30 % (121/134).
`CI=true make verify-quick` terminó después con código 0 en los once
adaptadores; el gate aprobó 268/268 y los demás componentes conservaron sus
suites aprobadas. Solo aparecieron los avisos no fatales ya documentados.

Siguiente paso exacto actualizado: ejecutar `CI=true make verify-quick`, guardar
helper, runner, README y pruebas; medir las doce apps sobre el HEAD limpio y
ejecutar los gates apilado y de `origin/main`. Solo después publicar el PR draft
sobre #26. El umbral de funciones sigue desactivado; enriquecimiento aún está
por debajo de 90 % y las tiendas/backend también requieren pruebas posteriores.

## Trabajo activo — observabilidad de cobertura de ramas

19 nov 2026. El PR #24 cerró el enforcement de líneas: su HEAD `4ca91d4`
aprobó remotamente `unit-coverage-90`. El ruleset `26732436` quedó activo y
estricto, sin bypass, con `quality-gate`, `verify-pr`, `verify-full` y
`unit-coverage-90` como checks obligatorios.

Sobre la rama apilada `feat/branch-coverage-observability`, el medidor conserva
ahora los contadores crudos y el porcentaje de ramas de Jest/c8 y coverage.py,
sin modificar el gate vigente de 90 % de líneas. Un denominador cero queda
explícitamente `N/D` y nunca se interpreta como 100 % ni como cobertura de
líneas. PIM mantiene 13/13 líneas, pero Clover/Xdebug informa 0/0 conditionals;
por ello sus ramas quedan `N/D` con razón explícita. La línea base auditada y
los valores por aplicación están en `test/unit-coverage/README.md`.

La medición global del nuevo formato terminó con código 0 y mantuvo las doce
filas aprobadas por líneas. Baseline de ramas: backend 81.01 %, Literaria
78.31 %, Filosófica 78.90 %, Segundazo 78.77 %, catálogo 89.36 %, Mercado Pago
80.37 %, n8n 97.14 %, monitoring 88.15 %, inventario 74.73 %,
enriquecimiento 78.83 % y gate 82.22 %; PIM queda N/D (0/0 conditionals).
Las pruebas focalizadas iniciales aprobaron 46/46. El primer `verify-quick`
terminó `VERIFY_FAIL: lint` en Literaria porque el worktree aún no tenía
ESLint; después de instalar las dependencias, `CI=true make verify-quick`
aprobó los once adaptadores. El commit `02a5e7a` aprobó además
`make qa-pr-check` completo contra `origin/main`.

Al crear el PR contra su base apilada `feat/unit-coverage-90`, el segundo gate
descubrió dos fuentes de estado visual no determinista sin relación con los
baselines: productos creados en el mismo milisegundo quedaban sin desempate en
el catálogo, y la búsqueda escribía `search_vote` mientras capturaba las
sugerencias. Se estabilizó la ruta real de catálogo por `created_at` ascendente
y `handle` ascendente, se añadió una regresión para el empate, la suite visual
vacía el agregado local-only antes de capturar y la captura bloquea solo el POST
analítico, manteniendo el GET real. No se regeneraron referencias ni se amplió
la tolerancia. Las pruebas focalizadas aprobaron 7/7 y 1/1; dos ejecuciones
visuales consecutivas aprobaron 10/10 y 10/10 sobre la misma base.

El cierre del 19 nov quedó en `05d5d27`: `CI=true make verify-quick` aprobó los
once adaptadores; la medición global aprobó las doce filas por líneas; el gate
apilado contra `feat/unit-coverage-90` aprobó unitarias, contratos, integración,
E2E, visual 10/10, rendimiento, Pact y cobertura. El hook de push necesitó un
recibo distinto contra `origin/main`; su primer intento quedó bloqueado cuando
Colima se detuvo durante una llamada Docker, sin emitir aprobación. Se retiró
solo la caché regenerable `.local-quality/npm-cache`, se reinició Colima sin
borrar imágenes ni volúmenes y el gate completo contra `origin/main` terminó
con código 0: harness 256/256, visual 10/10, inventario real 9/9, selección
full 80/80 y todos los Pact consumidor/proveedor. El push reutilizó ese recibo.

PR draft apilado creado mediante `make pr`: #25
`feat/branch-coverage-observability` sobre `feat/unit-coverage-90`, con HEAD
`05d5d273613c122f18225aad984fbaf8e59f78a7`. Sus checks remotos quedaron en
curso; no se añadió ninguna etiqueta de preparación ni se fusionó.

Siguiente paso exacto: desde `05d5d27`, abrir
`feat/function-coverage-observability`; medir funciones reales en los reportes
Jest/c8 y Clover, declarar `N/D` donde coverage.py no tenga denominador válido,
probar informe obsoleto, denominador cero y duplicación de mapas, y mantener el
gate de 90 % de líneas sin sustituirlo. Ejecutar focalizadas y `verify-quick`,
guardar el cambio, medir el baseline y crear el siguiente PR draft apilado sobre
#25 solo después del gate obligatorio.

Validación focalizada del medidor: 46/46 pruebas aprobaron, incluidas las rutas
Jest/c8, coverage.py y Clover, el denominador cero y la independencia del gate
de líneas; `py_compile` y `git diff --check` también aprobaron. La medición
global limpia terminó con las doce aplicaciones aprobadas por líneas y publicó
los datos de ramas descritos arriba.

## Trabajo activo — enforcement de cobertura mínima del 90 %

18 nov 2026. Worktree `.local-quality/wt-unit-coverage`, rama `feat/unit-coverage-90`, base main `d8d0c37` (PR #22 fusionada), PR borrador #24. La estructura explícita de unitarias y el mínimo de 90 % de líneas propias por app ya quedaron medidos y validados; el trabajo activo conecta esa medición al gate local, CI y ruleset de `main` para impedir regresiones.

Implementado: 140 archivos de pruebas existentes reubicados bajo tests/unit sin eliminar assertions, integración propia bajo tests/integration (incluido Medusa), JSON n8n bajo tests/workflows; scripts de ERP bajo scripts/tests/unit. Actualizados runners, Makefiles, Docker y selección por impacto. Se conserva el comando antiguo test:integration:modules como alias de test:unit:modules (ya ejecutaba unitarias). El lint backend incluye ahora src y tests/unit para mantener las comprobaciones anteriores al movimiento.

Herramientas: test/unit-coverage (c8 10.1.3, coverage.py 7.10.7 y Jest existente), make coverage-deps y make coverage-unit; umbral estricto 90 por app, HTML/JSON/LCOV y controles de informe obsoleto, denominador vacío y redondeo. Solo se excluyen pruebas/declaraciones/dependencias/datos generados. Las migraciones y el starter siguen incluidos. La medición inicial de inventario incluía por error integration_tests.py; quedó excluido como archivo de pruebas, no como código productivo.

Superan 90 % de líneas en una misma medición global: backend 90.39 %, Literaria 90.44 %, Filosófica 90.61 %, Segundazo 90.24 %, catálogo 93.44 %, enriquecimiento 90.12 %, inventario 90.01 %, Mercado Pago 94.06 % (mapas a TS), monitoring 98.69 %, n8n safe-start 100 %, gate 90.14 % y PIM 100 %. El JSON de workflows n8n conserva pruebas funcionales separadas y no entra en cobertura de líneas.

Casos nuevos: OAuth/paginación/bulk Akeneo, descargas de listas ONIX/Thema con controles de integridad, bootstrap/seed/snapshot/limpieza; clientes Directus y ciclo de extractores/worker; arranque seguro n8n; RUM/OTLP; políticas de costos y disponibilidad ERP; límites API backend, snapshots absolutos/reservas y webhooks. Se corrigió un fallo real de render-snapshot al crear alias para relaciones sin oneField, y la aceptación de firmas HMAC con sufijos no hexadecimales.

Avance del 19 nov: añadidas 14 pruebas de backend para seeds y migraciones idempotentes (autores, editoriales, textos UI, aprovisionamiento de tiendas, Mercado Pago y guardas SQL) y para la sincronización Akeneo (correlación, altas, actualizaciones, bajas y retirada segura de productos). La cobertura backend subió de 49.37 % a 60.57 % (1332/2199 líneas); todavía falla correctamente el umbral de 90 %. No se excluyó código productivo ni se redujo el umbral.

Segundo avance del 19 nov: backend ya supera el umbral con 90.39 % (2059/2278 líneas). Se cubrieron conciliación canónica/local/Segundazo, migración Colombia/COP, cleanup legacy autorizado, seed inicial, fuentes Akeneo/Directus, job periódico, wishlist, intereses y búsquedas frecuentes. Lint y TypeScript aprobaron; 43 suites y 275/275 unitarias aprobaron. El medidor backend terminó `passed`; no se cambiaron fuentes productivas, exclusiones ni el umbral.

Tercer avance del 19 nov: inventario subió de 23.21 % a 38.71 % (612/1581 líneas) al cubrir los límites Frappe de carga local y Celesa: autorización, adjuntos, revisión, hashes, encolado, aplicación transaccional, conciliación nativa, baseline de entregas, reintentos de deadlock y rollback saneado. `make verify-quick` del componente aprobó 40/40 pruebas. El medidor sigue `below-minimum`; fuentes productivas, exclusiones y umbral permanecen intactos.

Cuarto avance del 19 nov: inventario alcanzó 90.01 % (1423/1581 líneas) y el medidor terminó `passed`. Se añadieron contratos unitarios para sincronización de comercio y pedidos, fixtures demo e importaciones COP/EUR, ejemplares usados, instalación de esquemas, carga autoritativa Celesa, tasas diarias, configuración operativa y verificadores nativos. Las pruebas focalizadas aprobaron; `make verify-quick` del componente aprobó 47/47. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Quinto avance del 19 nov: la medición limpia de tiendas partió en Literaria 18.07 % (3990/22079), Filosófica 17.95 % (3946/21981) y Segundazo 17.63 % (3783/21454). Se cubrieron en las tres copias todas las primitivas de `common/components/ui`, las ocho variantes de `HeroLogo` y la ilustración SVG de transferencia. Las suites completas aprobaron 143/143, 133/133 y 130/130; la cobertura quedó en 22.64 %, 22.46 % y 22.25 %, respectivamente. React advierte que el SVG heredado usa `clip-path` en vez de `clipPath`; no se modificó producción en este bloque.

Sexto avance del 19 nov: se añadieron pruebas de envío gratuito, selección de envío, contenedores y paso completo de pago, botones manual/Stripe/Mercado Pago, navegación y resumen de cuenta, footer del starter, panel de diseño y overlay de búsqueda en las tres tiendas. Las suites completas aprobaron 168/168, 158/158 y 155/155. La cobertura quedó en Literaria 32.69 % (7217/22079), Filosófica 32.63 % (7173/21981) y Segundazo 32.67 % (7010/21454); el medidor termina `below-minimum`, como corresponde mientras no alcance 90 %. No se cambiaron fuentes productivas, exclusiones ni el umbral. Persisten avisos no fatales preexistentes por `clip-path`, módulos sin `type` y el mock DOM de `isLoading`.

Séptimo avance del 19 nov: se cubrieron las acciones compartidas de datos de bolsa y cliente: recuperación/creación, región, líneas, promociones, sesión de pago, direcciones de checkout, cierre de pedido, opciones de envío, lecturas privadas sin caché, actualización/salida del perfil y CRUD de direcciones. Las suites completas aprobaron 179/179, 169/169 y 166/166. La cobertura quedó en Literaria 34.81 % (7685/22079), Filosófica 34.68 % (7623/21981) y Segundazo 34.77 % (7460/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Octavo avance del 19 nov: se cubrió el flujo visual completo de direcciones compartido: listado editorial de cuenta, alta/edición/borrado, estados de los modales, selector de direcciones guardadas, hidratación de datos de envío, facturación separada o compartida y resúmenes abierto/cerrado del checkout. Las suites completas aprobaron 190/190, 180/180 y 177/177. La cobertura quedó en Literaria 40.02 % (8836/22079), Filosófica 39.92 % (8774/21981) y Segundazo 40.14 % (8611/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Noveno avance del 19 nov: se cubrieron la bolsa desplegable, artículos completos/preview, cambios de cantidad y errores, selección de variantes, reglas de inventario/backorder, acciones móviles de producto y selector de idioma con persistencia y fallbacks de `Intl`. Las suites completas aprobaron 201/201, 191/191 y 188/188. La cobertura quedó en Literaria 44.33 % (9789/22079), Filosófica 44.25 % (9727/21981) y Segundazo 44.58 % (9564/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Décimo avance del 19 nov: se cubrieron códigos de descuento (porcentaje, valor fijo, automáticos, altas, bajas y errores), consultas de autores/editoriales mediante el cliente Medusa y los proveedores de wishlist de las tres tiendas, incluida la variante sin interés de Segundazo. Se ejercitaron hidratación, conteos, optimismo/rollback, autenticación, avisos, OAuth y errores. Las suites completas aprobaron 211/211, 201/201 y 197/197. La cobertura quedó en Literaria 46.78 % (10329/22079), Filosófica 46.79 % (10285/21981) y Segundazo 46.82 % (10045/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Undécimo avance del 19 nov: se cubrieron edición de perfil y dirección de facturación de cuenta, datos y transferencias de pedidos, tarjetas de pedido del starter y editoriales, dirección de facturación del checkout, modal compartido, pestañas de producto y las cuatro ventanas de paginación. Las suites completas aprobaron 224/224, 214/214 y 210/210. La cobertura quedó en Literaria 51.93 % (11466/22079), Filosófica 51.96 % (11422/21981) y Segundazo 52.12 % (11182/21454); el medidor permanece `below-minimum`, como corresponde. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del undécimo avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `fe73738`: backend 275, tiendas 224/214/210, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Los avisos de lint/React/módulos y LibreSSL fueron no fatales y preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo; esta verificación no sustituye el umbral de cobertura ni el gate de PR.

Duodécimo avance del 19 nov: se instrumentaron directamente los flujos de sesión que el `vm` anterior ejecutaba sin atribución c8: inicio/callback Google, creación de cliente desde los distintos claims, replay de wishlist y errores seguros; también transferencia/restauración de bolsas y deduplicación de direcciones. Se cubrieron además la página completa de bolsa y los efectos/controladores de envío, incluidos precios calculados, recogida, rollback y navegación. Las suites completas aprobaron 236/236, 226/226 y 222/222. La cobertura quedó en Literaria 54.21 % (11968/22079), Filosófica 54.16 % (11904/21981) y Segundazo 54.37 % (11664/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del duodécimo avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `9c52017`: backend 275, tiendas 236/226/222, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten únicamente avisos no fatales ya documentados. El objetivo global sigue incompleto y no se ejecutó ni se sustituyó el gate de PR.

Decimotercer avance del 19 nov: se cubrieron las listas visuales de guardados e interés de importación, filtrado/seed optimista, alta local a bolsa, etapas, notificaciones y paginación; Segundazo ejecuta solo sus guardados aplicables, sin `skip`. También se cubrieron el destacado editorial del inicio y las páginas dinámicas completas de autor/editorial: metadatos, 404, datos opcionales, catálogos vacíos/fallidos, estadísticas y alternativas. Las suites completas aprobaron 248/248, 238/238 y 233/233. La cobertura quedó en Literaria 57.21 % (12631/22079), Filosófica 57.26 % (12586/21981) y Segundazo 56.83 % (12192/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del decimotercer avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `90bd2be`: backend 275, tiendas 248/238/233 sin omitidas, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global continúa incompleto y no se ejecutó el gate de PR.

Decimocuarto avance del 19 nov: se cubrieron el acordeón de producto, fallback/boundary accesible de búsqueda, cursor personalizado y Shell persistente, incluidos teclado, eventos, restauración de foco, observadores de reveal y limpiezas. `WishModal` se cubrió solo en Literaria/Filosófica, donde existe: pregunta, conteos, autenticación, confirmación, notificaciones y errores; no se añadió wrapper vacío en Segundazo. Las suites completas aprobaron 256/256, 246/246 y 237/237 sin omitidas. La cobertura quedó en Literaria 59.59 % (13157/22079), Filosófica 59.65 % (13112/21981) y Segundazo 58.72 % (12598/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Decimoquinto avance del 19 nov: se cubrieron consultas literarias completas y de detalle, orígenes aplicables, listas por ids, categorías, autores y editoriales con límites de error; también el menú lateral abierto/cerrado, destinos, selector de idioma y eventos. Las pruebas nuevas aprobaron 6/6 en cada tienda. La cobertura quedó en Literaria 60.64 % (13388/22079), Filosófica 60.70 % (13343/21981) y Segundazo 59.79 % (12828/21454). Segundazo valida explícitamente su contrato sin reporte de origen. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del decimoquinto avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `b6a75aa`: backend 275, tiendas 262/252/243, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Los avisos de lint/React/módulos y LibreSSL fueron no fatales y preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo.

Decimosexto avance del 19 nov: se cubrieron directamente los efectos y manejadores de `SearchView` y `CollectionView`: seis órdenes, filtros, sugerencias, límites, URL, sesión, scroll, `pagehide`, vistas e intersección infinita. También se cubrieron jerarquías de categorías, paginación de productos y selección/cálculo de precios. Las cinco pruebas nuevas aprobaron en las tres tiendas y las suites de cobertura completas aprobaron. La cobertura quedó en Literaria 62.97 % (13903/22079), Filosófica 62.96 % (13840/21981) y Segundazo 62.08 % (13319/21454). No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del decimosexto avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `8b95add`: backend 275, tiendas 267/257/248, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo.

Decimoséptimo avance del 19 nov: se cubrieron páginas dinámicas completas de categorías/colecciones (parámetros estáticos, metadatos, contenido, 404 y fallos), y los límites de datos de wishlist para Literaria/Filosófica y la API reducida de guardados de Segundazo: sesión, 401/500, mutaciones, revalidación, conteos, deduplicación y replay OAuth. También se cubrieron layout de cuenta, solicitudes y decisiones de transferencia, totales de bolsa y editores de nombre, teléfono, correo y contraseña. Las ocho pruebas nuevas aprobaron en las tres tiendas y las suites completas de cobertura aprobaron. La cobertura quedó en Literaria 66.85 % (14760/22079), Filosófica 66.86 % (14697/21981) y Segundazo 65.91 % (14141/21454). No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del decimoséptimo avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `c54ea78`: backend 275, tiendas 275/265/256, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo.

Decimoctavo avance del 19 nov: se cubrieron inputs/selectores y refs, detalles de envío, precios de línea, fulfillment, catálogo de inicio, plantilla/miniatura/relacionados de producto, controles de bolsa, constantes de pago y sinopsis. También vistas de pago, estados/resumen/artículos de pedido, precio de producto, filtros radio y skeleton de bolsa. Las 18 pruebas nuevas aprobaron en las tres tiendas y las suites completas de cobertura aprobaron. Se corrigieron dos fallos reales de cadenas opcionales en las tres copias: pedidos sin método de envío y sin colección de pago ya no desreferencian `undefined`. La cobertura quedó en Literaria 73.12 % (16144/22079), Filosófica 73.13 % (16074/21981) y Segundazo 72.33 % (15518/21454). No se cambiaron exclusiones ni el umbral.

Verificación del decimoctavo avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `dd4d88b`: backend 275, tiendas 293/283/274, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo.

Decimonoveno avance del 19 nov: se añadieron 18 pruebas por tienda para navegación/layout/telemetría, Hero y portadas, cookies, regiones y colecciones, índices de autores/editoriales, composición y límites del inicio, revisión del checkout, tablas y plantilla de bolsa, preview de producto, iconos, selector de variantes y reintento de transferencia de bolsa. Las suites completas aprobaron 311/311, 301/301 y 292/292. La cobertura quedó en Literaria 78.19 % (17264/22079), Filosófica 78.30 % (17212/21981) y Segundazo 77.64 % (16656/21454); el medidor permanece `below-minimum`, como corresponde. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del decimonoveno avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `1e0249b`: backend 275, tiendas 311/301/292, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo; no se ejecutó ni se sustituyó el gate de PR.

Vigésimo avance del 19 nov: se añadieron 21 pruebas por tienda para wrappers de Stripe, selector de país, resumen de cuenta y pedido completado, ordenamiento y categorías, colecciones/marquee, detalles y artículos de pedido, resumen de bolsa, hook toggle, checkout autenticado, controles comunes, galería, transferencias y plantillas de producto/tienda. Las suites completas aprobaron 332/332, 322/322 y 313/313. La cobertura quedó en Literaria 84.07 % (18562/22079), Filosófica 84.13 % (18492/21981) y Segundazo 83.60 % (17936/21454); el medidor permanece `below-minimum`. No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del vigésimo avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `73dcc0c`: backend 275, tiendas 332/322/313, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global sigue incompleto por las tiendas, gate y PHP/Akeneo; no se ejecutó ni se sustituyó el gate de PR.

Vigesimoprimer avance del 19 nov: las tres tiendas superaron el umbral estricto. Se añadieron 22 pruebas por tienda para iconos y skeletons restantes, rail de productos, locale, Google, layout, checkout, variantes, búsqueda, newsletter/login/error global, pagos, modales, transferencia, retorno Mercado Pago, tienda, onboarding, precios, intersección, direcciones, locales y carrusel. Las suites completas aprobaron 354/354, 344/344 y 335/335. La cobertura terminó `passed`: Literaria 90.44 % (19968/22079), Filosófica 90.61 % (19916/21981) y Segundazo 90.24 % (19360/21454). No se cambiaron fuentes productivas, exclusiones ni el umbral.

Verificación del vigesimoprimer avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `462c9b5`: backend 275, tiendas 354/344/335, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. Las tiendas quedan verificadas sobre 90 %; el objetivo global sigue incompleto por gate y PHP/Akeneo.

Vigesimosegundo avance del 19 nov: el gate propio superó el umbral con 90.14 % (1362/1511 líneas). Se añadieron pruebas unitarias para decisiones de estado del Project, métricas DORA, clasificación y lint de riesgo, runners de calidad, medición de cobertura y utilidades del gate. La suite focalizada aprobó 36/36 y la medición integral del gate terminó `passed`; no se cambiaron fuentes productivas, exclusiones ni el umbral. Siguiente paso exacto: configurar y ejecutar una suite PHP propia con cobertura real para `apps/pim/src/Onix`, integrar su reporte al medidor y después repetir la medición global y `make verify-quick`.

Vigesimotercer avance del 19 nov: PIM/Akeneo ya dispone de PHPUnit 10.5.67, cuatro pruebas propias y una etapa Docker `unit-test` con PHP 8.3/Xdebug. Los casos cubren atributos ausentes, borrado correcto, fallo de auditoría posterior al commit y fallo real que debe propagarse. La ejecución directa aprobó 4/4 con 14 aserciones y el medidor oficial procesó Clover y terminó `passed` con 100 % (13/13 líneas). Composer resolvió el lock sin conflictos; los avisos de paquetes abandonados y auditoría pertenecen al árbol Akeneo existente. No se usaron credenciales ni servicios. Siguiente paso exacto: ejecutar `make coverage-unit` para confirmar todas las apps juntas, después `CI=true make verify-quick`, guardar commits y seguir el gate de PR.

Medición global del 19 nov: `make coverage-unit` terminó con código 0 y las doce filas `passed` en una sola ejecución: backend 90.39 %, Literaria 90.44 %, Filosófica 90.61 %, Segundazo 90.24 %, catálogo 93.44 %, Mercado Pago 94.06 %, n8n 100 %, monitoring 98.69 %, inventario 90.01 %, enriquecimiento 90.12 %, gate 90.14 % y PIM 100 %. El resumen y los reportes están en `.local-quality/coverage/`. Siguiente paso exacto: ejecutar `CI=true make verify-quick`, guardar los cambios en commits y, solo sobre fuentes sin cambios, seguir `test/quality/README.md`, `make qa-pr-check` y `make pr PR_ARGS="--draft --fill"`.

Verificación final de cobertura del 19 nov: `CI=true make verify-quick` autorizado fuera del sandbox terminó aprobado. Resultados: backend 275; tiendas 354/344/335; Mercado Pago 20; catálogo 74 unitarias + 2 integraciones; n8n 5 unitarias + 8 workflows; inventario 47; enriquecimiento 88; monitoring 10 y gate 249. Los avisos de lint, React, módulos y LibreSSL son no fatales y preexistentes. Siguiente paso exacto: validar Composer, guardar los cambios y ejecutar `make qa-pr-check` sobre el HEAD limpio; no crear PR si cambian las fuentes o falla cualquier etapa.

Gate de PR del 19 nov sobre `8776973`: no aprobado por infraestructura local. La construcción core terminó y Directus quedó saludable; la imagen Akeneo resolvió el lock productivo con `--no-dev`. Al arrancar Akeneo, Docker/containerd devolvió `input/output error` escribiendo `meta.db` y `.tmp-config.v2.json`; las unitarias paralelas quedaron incompletas (19/43) y no se emitió recibo. El host estaba al 100 % con 142 MiB libres. Se retiraron solo reportes de cobertura regenerables de este worktree (aprox. 1.47 GiB), dejando 2.0 GiB libres, pero `docker system df` aún falla al leer blobs corruptos. Colima informa runtime vacío y existen contenedores `akeneo-blackbox-*` ajenos al gate; no reiniciar ni purgar Docker sin autorización porque los interrumpiría. Siguiente paso exacto: con autorización, detener/reiniciar Colima sin borrar datos, comprobar `docker system df`, repetir `make qa-pr-check` desde HEAD limpio y crear el PR solo si el recibo queda válido.

Recuperación y segundo gate del 19 nov: Colima ya estaba detenido externamente; se inició sin interrumpir contenedores activos, `docker system df` volvió a responder y el host quedó con 15 GiB libres. El gate superó el arranque de Akeneo y confirmó backend 275, catálogo 74+2, n8n 5+8 y Mercado Pago 20, pero la unidad Docker de scripts de inventario falló 1/62 porque `unit_suites()` solo incluía `apps/inventario/scripts` en `PYTHONPATH` y no podía importar el paquete hermano `bookstore_imports`. Se corrigió el adaptador para incluir ambas raíces sin omitir la prueba; la regresión del gate aprobó 36/36 y la reproducción exacta en el runner Docker aprobó 62/62. El segundo gate se interrumpió después del fallo definitivo para no consumir disco en etapas incapaces de emitir recibo. Siguiente paso exacto: guardar la corrección, ejecutar `CI=true make verify-quick` y repetir `make qa-pr-check` completo sobre el nuevo HEAD limpio.

Enforcement del 19 nov: el PR #24 incorpora un job independiente `unit-coverage-90` en `Quality`, sin filtros de rutas, que instala dependencias en un runner limpio, ejecuta las doce mediciones con mínimo explícito 90 y publica los reportes. El gate local exige un resumen de menos de 24 horas, sobre el mismo HEAD limpio, con las doce filas y conteos crudos por encima del umbral; el recibo incluye `coverage`. CODEOWNERS y las pruebas de guardia protegen workflow, runner y Makefile. La suite completa del gate aprobó 251/251 fuera del sandbox; dentro del sandbox las mismas 8 pruebas de smoke no pudieron abrir `127.0.0.1` (`EPERM`) y las otras 243 aprobaron. La reproducción de dependencias descubrió que el venv compartido por enlace del worktree no se puede recrear (el runner limpio no tiene ese enlace), que el lock de calidad exige Python 3.12 y que los `npm ci` del workspace pueden podar las dependencias pnpm del backend. CI instala ahora Python 3.12 explícitamente; `coverage-deps` conserva compatibilidad local y `coverage-app-deps` instala el backend al final para mantener los doce adaptadores disponibles. Pendiente: guardar este ajuste, medición global, `make verify-quick`, `make qa-pr-check`, push, comprobar el check remoto y añadir `unit-coverage-90` al ruleset activo de `main`.

Primera medición del enforcement sobre `e8a2876`: once aplicaciones aprobaron, pero el gate propio cayó correctamente a 89.71 % (1386/1545) por las nuevas rutas de validación. No se redujo el umbral ni se excluyó producción. Se añadieron regresiones para el recibo ausente, inválido y válido con digest exacto; 7/7 pruebas focalizadas aprobaron. Siguiente paso exacto: guardar estas pruebas y repetir la medición global sobre el nuevo HEAD limpio.

Primera ejecución remota del check sobre `3a45318`: backend, las tres tiendas, catálogo, Mercado Pago, n8n, monitoring, enriquecimiento, gate y PIM aprobaron. Inventario quedó correctamente bloqueado en 89.96 % (1424/1583) bajo Python 3.12, aunque localmente Python 3.9 había informado 90.01 % (1423/1581). Se añadió una regresión directa del ledger de entregas ERP para cubrir su consulta y retorno sin exclusiones ni cambios de producción. Siguiente paso exacto: guardar la prueba, repetir cobertura global, `verify-quick` y `qa-pr-check` sobre el nuevo HEAD limpio, hacer push y confirmar el check remoto.

Verificación del decimocuarto avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre `49406c8`: backend 275, tiendas 256/246/237 sin omitidas, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. Persisten solo avisos no fatales preexistentes. El objetivo global continúa incompleto y no se ejecutó el gate de PR.

Verificación del décimo avance: `CI=true make verify-quick` autorizado fuera del sandbox aprobó los 11 adaptadores sobre los commits finales del bloque: backend 275, tiendas 211/201/197, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. El objetivo global permanece incompleto exclusivamente porque aún faltan apps por llegar al umbral y PHP/Akeneo por resolver; no se interpreta este `verify-quick` como aprobación del gate de cobertura global.

Verificación del séptimo avance: `CI=true make verify-quick` dentro del sandbox aprobó backend y las tres tiendas, pero terminó `VERIFY_FAIL` porque las dos integraciones de catálogo no pudieron abrir `127.0.0.1` (`listen EPERM`). La repetición exacta autorizada fuera del sandbox aprobó los 11 adaptadores: backend 275, tiendas 179/169/166, Mercado Pago 20, catálogo 74 unitarias + 2 integraciones, n8n 5 unitarias + 8 workflows, inventario 47, enriquecimiento 88, monitoring 10 y gate 213. El resultado final de `verify-quick` es aprobado; el objetivo global de cobertura sigue incompleto.

Verificación del quinto avance: el primer `make verify-quick` global no pudo consultar `registry.npmjs.org` por el aislamiento. El reintento autorizado llegó al backend pero terminó `VERIFY_FAIL: lint`: `pnpm install` quiso purgar `node_modules` y abortó sin TTY (`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`). No es una aprobación y no se alteró la configuración para ocultarlo; las suites directas de inventario y de las tres tiendas sí aprobaron como se registra arriba.

Verificación: lint y TypeScript del backend aprobaron; sus 238/238 unitarias aprobaron. El primer make verify-quick falló por entorno al intentar abrir 127.0.0.1 en las dos integraciones de catálogo (`listen EPERM`); la repetición autorizada fuera del aislamiento aprobó los 11 adaptadores: backend 238, tiendas 138/128/125, catálogo 74 unitarias + 2 integraciones, n8n 13, inventario 28, enriquecimiento 88, monitoring 10 y gate 213. Pact consumidores tiendas 3/3 y soporte 4/4 permanecen aprobados desde la iteración anterior. El medidor backend sigue con exit no cero por 60.57 %; el global permanece incompleto por las demás apps bajo 90 y PHP sin herramientas. Docker no se revalidó. No hay recibo QA completo ni PR nueva.

Siguiente paso: con las tres tiendas ya sobre 90 %, elevar el gate al umbral y resolver la suite propia de PHP/Akeneo; después ejecutar la medición global y el gate de PR. No fusionar ni publicar como completado el objetivo global hasta que todas las apps terminen `passed`. Reportes en .local-quality/coverage y logs .local-quality/*coverage*.log.

## Ajuste en preparación — pruebas aplicables y revisión documental

Rama local `chore/review-only-changes` en `.local-quality/docs-test-selection/`, basada en el snapshot `f32a88f` del PR #21. GitHub informa que #21 sigue abierto y ahora está en `776cb6d`; la actualización del clon falló por DNS (`Could not resolve host: github.com`). Antes de publicar, actualizar/reconciliar con esa rama o con main tras su fusión.

El usuario autorizó evitar pruebas cuando solo cambian documentos e instrucciones que requieren revisión humana. Se añadió una política explícita desde la rama base para documentos de raíz, docs (Markdown/RST/AsciiDoc), documentos de componentes, specs escritas e instrucciones Markdown de agentes/skills. Se excluyen datos, configuración, scripts, recursos, fixtures, plantillas, rutas desconocidas, enlaces simbólicos y permisos ejecutables. Los cambios mixtos ejecutan las pruebas habituales. Sin política base o sin diff conocido, se ejecutan pruebas.

CI conserva los nombres quality-gate, verify-pr y verify-full y la condición humana ready-to-merge. En un PR solo documental, los pasos de build/dependencias/pruebas no se ejecutan. Make verify-* y el gate/hook aplican la misma selección. El recibo review-only contiene passed vacío y review_required verdadero; no acredita pruebas ni aprobación humana, y no cubre código. La política tendrá efecto para los PR documentales después de incorporarse a la rama base.

Validación local: 53 pruebas focalizadas aprobadas. Suite completa del gate: 161 aprobadas, 8 errores de entorno porque el sandbox impide bind de sockets locales. make verify-quick en el clon: código 2, VERIFY_FAIL: lint y VERIFY_FAIL: verify-quick (apps/libreria/backend), por falta de node_modules/eslint. Docker deniega acceso al socket. El ajuste está guardado en un commit local. make qa-pr-check también salió con código 2 al no poder acceder a Docker; no se emitió recibo ni se creó PR. No se declara terminada la validación. Rutas críticas tocadas: .github/workflows, .agent-workflow/test_scope.py, Makefile, AGENTS.md y test/quality.

Siguiente paso: recuperar DNS/dependencias y acceso Docker, actualizar la base del clon, ejecutar verify-quick y make qa-pr-check sobre las fuentes finales y crear el PR mediante make pr. La revisión humana y la publicación siguen pendientes.


Estado vivo del trabajo. La sección Estado vigente registra el trabajo activo; los resúmenes y seguimientos posteriores conservan el historial.

## Implementación activa — Pact y selección por impacto (18 nov 2026)

Worktree dedicado `.local-quality/wt-pact-impact`, rama `feat/pact-impact-tests`, basado en main `f7bc650` después de la fusión de #21. Se reúne el ajuste documental anterior y esta ampliación en una única PR.

Implementado: planes review-only/component/integration/full con la política de la rama base; componentes y consumidores transitivos explícitos; selección local/CI y recibos ligados al plan; Pact JS 17.1.4 con lockfile propio y artefactos por SHA; contratos del transporte real de catálogo de las tres tiendas; verificación Medusa usando fixtures QA; consumidor n8n que ejecuta el workflow 01 real en un contenedor desechable; verificador del handler/cola reales de onix-sync con el trabajo externo aislado. Los demás contratos y recorridos conservan integración real. Pact Broker queda fuera de esta entrega.

Se conserva el comportamiento de catálogo (paginación, filtros, orden y caché pública/privada) al extraer su transporte. El servidor onix-sync conserva sus rutas y su cola y exporta una factoría para verificación. El runner monta el Git común en lectura para soportar worktrees y el hook resuelve la raíz activa; la instalación admite migrar las rutas absolutas conocidas a .githooks relativa.

Verificación local: make verify-quick BASE=github/main aprobado en los 11 componentes. Suite del gate 198/198, contratos consumidores de las tres tiendas 3/3, catálogo 53/53 y n8n 8/8. Actionlint 1.7.12 aprobó los tres workflows modificados (sin analizadores externos shellcheck/pyflakes). La ejecución del consumidor Pact de n8n falló por permiso denegado al socket Docker; las verificaciones Pact de Medusa y n8n/onix-sync y el gate Docker completo están pendientes de CI. No se presenta esa validación como aprobada.

El intento de solicitar ejecución Docker fuera del sandbox fue rechazado automáticamente por la política de esta sesión. npm y Git funcionan con caché local y el proxy HTTPS. El usuario autorizó publicar una única PR y reemplazó las anteriores instrucciones AGENTS.md. Se publicará como borrador con la validación Docker pendiente y los checks de CI activos.

Siguiente paso: guardar el cambio final, publicar la PR, revisar su CI y corregir los fallos de implementación. La revisión humana y la fusión corresponden al usuario.



## Fase 0 del harness — 8 nov 2026 (rama chore/harness-phase-0)

- Decisiones 1-14 registradas en docs/harness-agentes.md §7.
- Hecho:
  - deny de las escrituras de Railway (MCP y CLI) y de `make prod-*`;
  - `prod-guard`;
  - E2E de producción, `railway-deployer` y Spec Kit retirados;
  - nivel `normal` poblado y `diff_guard`;
  - un solo gate Docker en CI (`wait_check.py`, `verify-full.yml`);
  - acciones fijadas por SHA;
  - `verify-quick` sin Docker;
  - adaptador de `apps/monitoring`;
  - 100 pruebas nuevas del harness.
- `make verify-quick` terminó con exit 0 (11 componentes).
- Pendiente:
  - `make qa-pr-check` desde un clon completo (en el worktree, el `.git` no es visible dentro del contenedor runner);
  - PR draft;
  - PR de hooks en `AsurasDev/agent-workflow`;
  - R0: que la persona proteja `main` y cree el PAT antes de la fase 1.

## Estado vigente — corrección de issues, 1 nov 2026

Usuario autoriza corregir los bugs registrados por prioridad, delegar a Claude, validar con Playwright y publicar solo tras aprobar.

- Claude completó las entregas priority, catalog y fidelity, más la corrección de layout de direcciones. El coordinador revisó y completó las guardas de todas las rutas privadas/pedidos, la lectura explícita de address_name, los alias de Bogotá en bolsa y la restauración de catálogos grandes.
- P1 #4/#10: 3/3 Playwright reales aprobadas (teclado en escritorio/móvil y expiración real del JWT QA con 401 del backend y login en seis rutas privadas).
- P2 y visual: catálogo 5/5, cuenta/etiquetas 5/5 e inicio 5/5. Son 19 regresiones nuevas tras añadir la carga lenta del menú. Se descubrió y registró #14 (formulario desbordado interceptaba clics); corregido por Claude y probado sin force a 1280/390 px. TypeScript y 364 unitarias de las tres tiendas aprobadas (129/116/119).
- #5/#6 anteriores se conservan; la corrección #6 se completa para la estimación de bolsa y se amplía la prueba integrada. Deben pasar nuevamente junto con las integraciones existentes en el gate final.
- Baselines: generados con make qa-baselines, diez imágenes inspeccionadas y make qa-visual 10/10. Comparación original/corregida del encuadre tipográfico: cero píxeles distintos por encima de delta16, escritorio y móvil. No se afirma paridad de toda la página ni se cambian ajustes A1–A4/features de #2.
- Informe versionado: docs/validaciones/issues-storefront-20261101.md. Evidencia completa local: .local-quality/issue-fixes-20261101/. Los intentos fallidos se conservan; no cuentan como aprobación.
- Primer gate, commit a587b9e: bloqueado en la prueba móvil existente (19/20 E2E seleccionadas, ninguna publicación). Investigación de Claude y reproducción con 13 scripts reales diferidos confirmaron clic perdido antes de hidratar; registrado #15. Nav corregido en las tres tiendas y nueve unitarias nuevas. Playwright definitivo de inicio/menú: 7/7, incluida la prueba existente intacta y la regresión de carga lenta. Evidencia: menu-cold-before.json, menu-verified.log, final-gate.log; no se oculta el intento fallido.
- Siguiente paso exacto del cierre: guardar estas fuentes/referencias en un commit limpio; ejecutar make qa-pr-check (CI + full por el alcance acumulado), push con hook, exportar ese Git y desplegar las tres tiendas; comprobarlas anónimamente y actualizar issues. No crear otro PR: ya existe #1. Nunca publicar un intento fallido ni omitir el gate.
- Registro final de esas operaciones: .local-quality/issue-fixes-20261101/release-state.json, junto con .local-quality/pr-receipt.json. Registrar allí HEAD, resultado real y deployments sin alterar fuentes ya validadas. Las issues recibirán el enlace al commit y sus resultados. #2 conserva pendientes de ajustes/decisiones aunque se resuelvan B1/B2.
- Coordinación: un único gate Docker a cargo del coordinador; no iniciar QA/reset/reseed concurrente. QA aislado sin credenciales productivas, compras/cobros reales ni stock ficticio en producción.

## Resumen previo (histórico; el estado vigente está arriba)

## Completado y verificado

- Reorganización por componentes bajo `apps/`: catálogo de libros, PIM, inventario, librería (backend, tres frontends y Mercado Pago), integraciones/n8n, enriquecimiento editorial y monitoring. Pruebas bajo `test/`; sin archive, Odoo ni sandbox-pagos.
- Colima reconstruida desde cero con autorización del usuario. Make configura VZ/Rosetta, 4 CPU, 12 GiB RAM y 100 GiB; Docker operativo.
- Referencias visuales actualizadas con autorización, inspeccionadas y comparadas de nuevo: 10/10 aprobadas.
- Inventario local: conflictos ERP reintentados con rollback, apertura de stock con cuenta nativa, snapshot protegido por locks/canal/contador de entregas, reducción de reservas Medusa corregida sin persistir backorder, sincronización aislada por pedido. Confirmación de bolsa estable en las tres tiendas.
- Claude entregó ajustes y cobertura; se revisaron y ejecutaron independientemente. ERP nativo 3/3, Medusa/PostgreSQL 9/9, HTTP CSV 8/8 y escenarios reales de compra mixta, publicación, agotamiento y UI incluidos en el gate.
- `make qa-pr-check` completo aprobado sobre `61d29cabe9ba26f3e708a6a68f1b5f5a242a9456`: CI + full, 61 pruebas integradas, unitarias, contratos, E2E, visuales y rendimiento. Sin fallos; los 28 deselected pertenecen a otras selecciones, no a omisiones del recorrido full. Evidencia: `.local-quality/completion-20261031/packaged-gate.log` y `packaged/`.
- Push de ese commit verificado en `origin/codex/quality-gate`; pre-push aprobó las fuentes exactas. PR #1 existente recibe la rama, no se creó otro PR.
- Corregido empaquetado: telemetry requerido por los Dockerfiles ahora está versionado en backend y tres tiendas. Build desde exportación Git aprobado; control de inputs obligatorios impide aprobar archivos presentes solo en el equipo (18 pruebas del gate).
- Railway aplicaciones: nueve servicios desplegados desde exportación Git de 61d29ca, todos en SUCCESS: backend, storefront, filosofica, segundazo-libros, ERPNext, Akeneo, n8n, Publisher-Enrichment y onix-sync. Rutas de construcción alineadas con `docs/railway-componentes.json`; bases y volúmenes conservados.
- Railway monitoring: collector, prometheus, alertmanager, blackbox, grafana y synthetic en SUCCESS con raíz `apps/monitoring`, Dockerfiles, puertos y healthchecks corregidos. Grafana `/api/health` responde 200 con database=ok.
- Comprobación pública: backend health, ERP ping, n8n health y las tres tiendas responden 200; cada frontend muestra su propia marca. `literaria.com.co` responde 200 desde Railway.

## En curso

- Monitor sintético verificado tras sustituir el libro retirado 9788433980830 por Pajaritos preñados (9788433950819): `store_synthetic_success 1`, las seis etapas sin fallos, 44 segundos; búsqueda, ficha, bolsa, incremento/decremento y limpieza completos. Configuración aplicada en Railway, despliegue d9a75911-2c9a-492c-b3a7-b6bd09b33985.
- La repetición sobre el cierre documental terminó 60/61: el recorrido ERP abrió una ficha recién publicada antes de revalidar su caché independiente. Test corregido para capturar el href real antes de navegar y recargar la ficha con espera acotada de 90s, exigiendo título y stock. Comprobación específica definitiva: 1/1 aprobada en 59s (`product-cache-final.log`). Falta el gate completo del nuevo commit; no se reutiliza el recibo de 61d29ca ni se considera aprobado el intento 60/61.

## Pendiente fuera de la certificación actual

- Habilitar inventario local real únicamente tras conciliar saldo ERP y contador de entregas. El despliegue de código no certifica ese saldo ni activa stock real.
- Resolver y auditar las incidencias editoriales heredadas; no se afirma que las 367 históricas estén resueltas.
- Verificar compra/pagos/Google en dominios reales según alcance autorizado. QA usa servicios propios aislados y no credenciales de producción.
- Verificar protección de `main` con `quality-gate` obligatorio y decidir fusión del PR; no se ha fusionado.
- Límites de cobertura: compensación verificada en módulo/PG y rollback, no toda falla distribuida HTTP posible; calendario probado con helper ERP y feriado configurado, sin cambiar el reloj del servidor.

## Siguiente paso exacto

Completar el gate del commit de documentación y publicar con el pre-push vigente. Conservar los informes locales y comunicar cualquier fallo real sin marcarlo aprobado.

## Historial anterior (estados históricos superados)

## Objetivo actual

Cerrar el **inventario local** (carga CSV en ERPNext → variantes local/Celesa en Medusa → tiendas) sin riesgo de sobreventa, validarlo con la suite real y entregarlo en el PR del monorepo con el gate aprobado.

## En curso

### 1. Inventario local (ERPNext + Medusa + tiendas)
- **Qué es:** CSV `isbn,cantidad,precio_cop` con revisión previa y conciliación nativa ERP; variantes local y Celesa con precio/stock independientes; selección de origen en tienda; plazos 1/5/15 días hábiles.
- **Dónde quedó:** rama `codex/quality-gate`, **sin commit**. Archivos nuevos principales:
  - `erpnext-{local,production}/bookstore_imports/bookstore_imports/local_inventory*.py`, `local_stock_ledger.py`, `local_inventory_form.js`
  - `erpnext-{local,production}/scripts/local_order_policy.py`
  - `apps/libreria/backend/src/api/admin/erpnext/local-snapshot/`
  - Docs: [docs/inventario-local.md](docs/inventario-local.md), [casos de integración](docs/validaciones/inventario-local-casos-integracion.md)
- **Estado de pruebas:** unitarias y TypeScript documentadas como aprobadas (no re-ejecutadas en esta sesión). Integración real: **sin ejecutar**.
- **Hecho cuando:** el caso *snapshot atrasado* esté resuelto en código; los 24 casos de `inventario-local-casos-integracion.md` pasen contra servicios reales (`make qa QA_PATH=erp-medusa` o `full`); revisión visual aprobada; cambios en commit.

### 2. Tiendas independientes (Literaria, Filosófica, Segundazo)
- **Qué es:** tres storefronts separados (`apps/libreria/frontends/literaria*`), mismo backend con canal y clave propios; auth propia, Mercado Pago return, wishlist-demand, acceso de usados.
- **Dónde quedó:** código local sin commit (`filosofica/`, `segundazo/`, `apps/libreria/FRONTENDS.md`, `api/store/bookstore-auth/`, `api/hooks/…`). El despliegue del 21-oct fue rechazado por la incidencia de Railway (`Deploys have been paused temporarily`).
- **Hecho cuando:** los tres servicios Railway están en `SUCCESS` con la fuente separada y cada URL muestra su marca. Comando en [FRONTENDS.md](apps/libreria/FRONTENDS.md#L32).
- 31-oct: no se ha publicado nada después del 21-oct. Los servicios `filosofica` y `segundazo-libros` existen en Railway, pero aún no tienen despliegues (ver *Bloqueado*).

### 3. Enriquecimiento editorial / Celesa
- **Qué es:** extractores (Anagrama, Asteroide, Periférica, Acantilado, Impedimenta, Seix Barral), carga secuencial y selector editorial.
- **Dónde quedó:** informes en `docs/validaciones/celesa-*-2026-10-1x.md` sin commit; `apps/inventario/scripts/load_celesa_catalog.py` nuevo. Corte del 22-oct: 1.605 publicados, 367 incidencias.
- **Hecho cuando:** (?) no hay un criterio documentado. ¿Incidencias en cero? ¿Ajustes locales desplegados?

### 5. Guardados (♡) + «Me interesa que lo traigan»
- **Qué es:** lista personal de guardados en las 3 tiendas, más una señal de interés de importación (no es una compra) en Literaria y Filosófica, con etapas evaluación → en camino → local y un correo cuando el libro llega. El plan aprobado está en `~/.claude/plans/pasted-content-id-88fa-prompt-quiet-melody.md`.
- **Dónde quedó:** implementado, **sin commit**, en la rama `codex/quality-gate`.
  - **Backend:** módulo `wishlist` reescrito (items `saved`/`interest` con `notify`, tabla `book_import_stage`), `lib/book-origin.ts`, rutas `/store/wishlist*`, `/store/interest-counts`, `/store/products/:id/interest-count` y `/store/book-origins`, admin `import-interest` y el subscriber `import-stage-arrived`. Se usa `notification-local`.
  - **Storefronts:** `SaveButton`, `InterestButton`, `OriginTag`, `WishModal`, toasts y las páginas `/account/saved` y `/account/import-interest` en los tres storefronts (Segundazo sin interés). Las rutas antiguas se eliminaron.
  - **Calidad:** contratos y E2E reescritos (`test/quality/tests/{contracts,e2e}/test_wishlist.py`) y el seed con un libro importado y uno local.
- **Verificado el 30-oct:**
  - backend: `tsc` OK; `test:unit` 24 suites y 194 pruebas OK;
  - storefronts: `tsc` OK; `npm test` 113, 105 y 102 OK;
  - `py_compile` y `node --check` OK; sin «pedido» en los textos de interés; sin referencias a las rutas antiguas.
- **Sin verificar:** contratos, E2E, revisión visual a 360 px y en escritorio, referencias visuales y gate (Docker caído). ESLint no arranca: `@eslint/eslintrc` falla con un error de `ajv`.
- **Hecho cuando:** `make qa QA_PATH=medusa-storefront` pase; `make qa-baselines` se ejecute y se inspeccione; haya revisión manual a 360 px; los cambios estén en commit con `make qa-pr-check` aprobado.
- **Pendientes conocidos:**
  - 31-oct: corregidos los clics de `integration/test_catalog.py`, `test_erp.py` y `visual/test_pages.py` para usar `.book-row__link`. Sintaxis Python verificada; ejecución real pendiente. `performance/test_budgets.py` solo cuenta filas y no requiere este cambio.
  - Medir la carga de `/store/book-origins` con el catálogo real.
  - Si `LITERARIA_STOREFRONT_URL` está vacía, el correo sale sin enlace.

### 4. PR #1 «Unifica la librería en un monorepo con CI compartido»
- **Dónde quedó:** abierto, **no es borrador**; `quality-gate` = SUCCESS **solo para `3815c9f` (17-oct)**. Los 218 cambios locales posteriores (110 modificados, 108 nuevos; ~1.600 líneas en archivos versionados) no están validados ni en commit.
- **Hecho cuando:** cambios en commits temáticos, `make qa-pr-check` aprobado sobre HEAD y PR actualizado.
- (?) ¿Todo esto va en el PR #1 o en PRs nuevos?

## Pendiente

Prioridad de mayor a menor:

1. **Recuperar Docker local** y liberar disco (ver *Bloqueado*).
2. **Resolver el snapshot atrasado** ERP → Medusa (una entrega en Medusa entre la lectura ERP y la escritura del snapshot no debe reponer unidades).
3. **Integración completa del inventario local**: última unidad, reservas simultáneas, rollback, repetición, cancelación, despacho, compra mixta, calendario/feriados.
4. **Revisión visual + `make qa-full`** sobre las fuentes actuales (la aprobación del 16-oct no cubre lo posterior).
5. **Organizar commits** de los 218 cambios por tema (inventario local, tiendas, editorial, docs) y ejecutar `make qa-pr-check`.
6. **Publicar los tres frontends** en Railway y verificarlos.
7. **Reparar el puente automático de catálogo** (se detiene cerca de 137 artículos, errores de bloqueo, propagación lenta).
8. **Resolver las 367 incidencias editoriales** y desplegar ajustes locales.
9. **Validar la compra en los dominios reales** (Mercado Pago, Google), según el alcance que se autorice.
10. **Investigar el rendimiento** (latencia variable en fichas y respuestas grandes de búsqueda).
11. **Comprobar en GitHub** que `quality-gate` es un check obligatorio en `main`.
12. Baja prioridad: TODO heredados de la plantilla Medusa en los storefronts (Toaster, actualización de email/contraseña, máximo de inventario real en `cart/components/item`). El último está relacionado con el inventario local.

## Bloqueado

- **Docker local caído:** `docker info` falla (comprobado el 29-oct; ya fallaba el 26-oct). Bloquea la integración, E2E, visual, rendimiento y `qa-pr-check`. La recuperación corre a cargo del usuario.
- ~~Disco insuficiente~~: resuelto el 31-oct (28 GB libres; la guía pide 25 GB y 12 GB de RAM para `qa-full`). Docker sigue sin arrancar ese día.
- **Habilitar inventario local con stock real:** bloqueado por diseño hasta cerrar el snapshot atrasado y la integración.
- **Despliegues Railway:** la incidencia del 21-oct ya pasó; hay acceso por MCP (usuario `asurasdev`). Estado del proyecto `libreria` (entorno production) consultado el 31-oct:
  - **SUCCESS** (redeploy del 27-oct): Postgres, Redis, ERPNext-DB, ERPNext-Redis, Akeneo, Akeneo-MySQL, Akeneo-Elasticsearch, Directus, Directus-PostGIS, Directus-Redis y MinIO.
  - **FAILED**: `backend` (21-oct), `storefront` (30-ago), `ERPNext` (6-oct), `Publisher-Enrichment` (7-oct) y `n8n` (29-ago). Sus despliegues del 21-oct pasaron a REMOVED el 24-oct, así que esos servicios no están en línea.
  - **Sin despliegues:** `filosofica`, `segundazo-libros` y `onix-sync`.
  - No se debe desplegar el código local sin commit ni validar (el gate exige `qa-pr-check`).
  - **Diagnóstico (31-oct, solo lectura):**
    - `backend` (21-oct 03:06): falla en `pnpm install --prod --frozen-lockfile` con `ERR_PNPM_OUTDATED_LOCKFILE`. El snapshot subido tenía un `pnpm-lock.yaml` sin las devDependencies de `package.json` y un Dockerfile sin etapa `builder` que no coincide con el actual.
    - El `pnpm-lock.yaml` local está sincronizado: `pnpm install --frozen-lockfile --lockfile-only` pasa. El Dockerfile local ya no usa `--frozen-lockfile` en la etapa `deps`.
    - `storefront`, `ERPNext` y `n8n`: sus despliegues del 21-oct llegaron a ejecutarse. La tienda respondía `Store API 404` porque el backend estaba caído. Los cuatro se eliminaron a la vez el 24-oct a las 12:24 UTC (causa desconocida).
    - El FAILED del 30-ago de `storefront` (rootDirectory no encontrado) y el del 6-oct de `ERPNext` son anteriores y ya no aplican.

## Decisiones

- **Monorepo único** con CI compartido (`e66e9ca`); PRs solo mediante `make pr`, con el gate local (`make qa-pr-check`) y el recibo ligado a HEAD.
- **ERPNext es la fuente de verdad** para stock, ofertas Celesa, costos y precio COP; Medusa recibe el precio ya calculado y **no lo reconvierte**.
- **Los snapshots de inventario son saldos absolutos**, no deltas. Un libro omitido en el CSV conserva su stock; para agotarlo se carga con cantidad 0.
- **Local y Celesa son variantes del mismo producto**, con stock y precio independientes. Agotar local no cambia en silencio a Celesa ni habilita backorder.
- **El precio local en COP no depende** de la tasa EUR ni de los costos de importación.
- **Frontends separados** sin imports ni symlinks compartidos; las correcciones comunes se aplican en cada app.
- **Segundazo:** cada ejemplar usado tiene SKU propio, condición, fotos, precio y una sola unidad.
- **Guardados e interés (29-oct):**
  - La etapa de importación va en una tabla propia, porque el job de conciliación reescribe `product.metadata`.
  - El interés se cuenta por tienda (un producto por ISBN y tienda).
  - Textos en tú y con plazos reales (Celesa ~15 días hábiles; local 1 día en Bogotá y 5 en otras ciudades).
  - Modelo C por defecto; el modelo A con `NEXT_PUBLIC_WISHLIST_MODEL=A`.
  - Segundazo no tiene interés.
  - El correo es idempotente: clave `import-arrived:{item}:{updated_at}`, de modo que reactivar el aviso vuelve a enviarlo.
- **Calidad:** sin mocks de servicios propios ni credenciales de producción; las referencias visuales solo cambian con `make qa-baselines`; el adaptador del migrador QEMU solo se usa en local.

## Siguiente paso

1. Arranca Docker Desktop y libera disco hasta tener ≥25 GB libres. Luego verifica:
   ```sh
   docker info >/dev/null && echo OK; df -h /
   ```
2. Implementa la protección contra el snapshot atrasado en `apps/libreria/backend/src/api/admin/erpnext/local-snapshot/` y en `local_stock_ledger.py`, y ejecuta:
   ```sh
   make qa QA_PATH=erp-medusa
   ```

3. Cuando Docker funcione, valida Guardados e interés:
   ```sh
   make qa QA_PATH=medusa-storefront
   make qa-baselines   # inspeccionar test/quality/baselines/*.png antes de guardarlas
   ```
   Si falla, ajusta primero los selectores de `.book-row` en los tests que aún hacen clic en el centro de la fila.
4. Pendiente de decisión: proveedor de correo y dominio remitente para producción (`NOTIFICATION_PROVIDER` en `.env.template`).

## Última actualización

**2026-10-31.** Se revisó Railway por MCP. Los servicios de datos funcionan; `backend`, `storefront`, `ERPNext`, `n8n` y `Publisher-Enrichment` están caídos (FAILED o REMOVED), y `filosofica` y `segundazo-libros` no tienen despliegues. No se desplegó nada.

**2026-10-30.**
- Se implementó Guardados e interés de importación en el backend, en los 3 storefronts y en la suite de calidad, con revisión adversarial. Las pruebas unitarias y `tsc` pasan en las 4 apps; la integración, el E2E y la parte visual siguen bloqueados por Docker.
- Se configuró `.claude/settings.local.json` (allow amplio, ask para push forzado y secretos, deny `sudo`) y se añadió a `AGENTS.md` la sección «Comandos sin avisos de permiso».
- Sin commits.

**2026-10-29.** Se creó el sistema de continuidad (`PROGRESS.md` y una sección en `AGENTS.md`).

**Continuación 2026-10-31:** selectores de navegación corregidos en tres pruebas. La protección de snapshots ya contiene un contador acumulado y rechazo en trigger; falta auditar y validar la lectura ERP concurrente. `docker info` falla con permiso denegado al socket de Colima, por lo que no se ejecutó integración. Siguiente paso: recuperar acceso Docker y ejecutar `make qa QA_PATH=erp-medusa`; no dar por cerrado snapshot atrasado.

**Continuación Docker e inventario 2026-10-31:**
- Docker/Colima operativo: el permiso denegado era la restricción de ejecución de la sesión; acceso ampliado funciona, sin cambiar permisos del socket.
- Puente local y production: confirmar transacción ERP tras `sync_orders` antes de publicar saldos/confirmaciones a Medusa, evitando revertir entregas ya reconocidas ante fallos HTTP posteriores. Sintaxis Python correcta.
- Importador: 14 pruebas unitarias OK. Backend Docker: 24 suites, 194 pruebas OK; compilación OK.
- `make qa QA_PATH=erp-medusa` llegó a fallar en guardrails por colisión de módulos `test_wishlist.py`; renombrado E2E a `test_wishlist_browser.py`.
- `make qa-test QA_PATH=erp-medusa QA_SUITE=integration`: 1 prueba real aprobada. El recorrido selecciona solo la prueba ERP existente: NO demuestra los 24 casos del inventario local ni la concurrencia del snapshot. No declarar cerrado el inventario.
- Siguiente paso exacto: ampliar la integración real con los 24 casos de `docs/validaciones/inventario-local-casos-integracion.md`, empezando por snapshot atrasado y rollback; repetir gate completo después de corregir la colisión de pruebas. Docker ya no bloquea.


**Seguimiento Celesa/inventario 2026-10-31 09:35 Colombia:** Docker responde con acceso ampliado. Se encontró una ejecución ya activa `test/quality/run.py all --path full` (PID 30849), por lo que este seguimiento NO inició otra construcción ni modificó código funcional durante ella. El reporte ERP integration.xml de 14:32 UTC contiene una prueba aprobada; no acredita los casos nuevos de inventario. Recoger resultado de la ejecución activa antes de iniciar nuevas pruebas. Mantener la solicitud abierta: falta integración específica del inventario local y despliegue/verificación.

## Organización 31 oct 2026
Monorepo trasladado a BooksStores conservando historial y cambios. Documentación y capturas reunidas en docs; copias anteriores en archive/local-workspaces (ignorado). Publicación y validación funcional pendientes.


**Seguimiento 2026-10-31 10:38 Colombia:** Se confirmó el traslado a la raíz BooksStores y se actualizó el seguimiento automático para usarla y leer este archivo primero. La ejecución full PID 30849 ya no aparece. Directus, Medusa, ERPNext, Akeneo, n8n y bases responden healthy en Compose, pero no existe ready.json y los reportes de integración siguen siendo de una sola prueba ERP; no afirmar full aprobado. Siguiente: revisar resultado/causa de fin de la preparación full antes de reconstruir, completarla si hace falta y añadir/ejecutar los casos específicos del inventario local. No repetir importaciones editoriales ni sobrescribir evidencia histórica.

## Reorganización por componentes — 31 oct 2026
Fuentes agrupadas en pim, catalogo-libros, libreria, integraciones y test. ERPNext unificado sin duplicar código por entorno. Workspaces, rutas de CI, Docker y Make actualizados. Validación de estructura y sintaxis en curso; integración Docker pendiente.

Verificación reorganización: make clone y make help correctos; sintaxis Python correcta. Gate unitario: 16 pasan, 1 falla por Pillow sin get_flattened_data (comparador visual existente). Docker no responde; integración real pendiente. No publicado.


**Seguimiento inventario 2026-10-31 11:39 Colombia:** Se leyeron rutas reorganizadas. Docker responde con acceso ampliado, servicios ERP/PIM/Medusa healthy y sin otro quality/run.py activo. Se corrigió compatibilidad del comparador visual con Pillow: get_flattened_data si existe, getdata como fallback; conserva tolerancias/referencias. Gate unitario test_guardrails.py: 17 aprobadas. Se inició UNA preparación `make qa-up QA_PATH=full`, sesión 58519, log persistente `.local-quality/celesa-full-prepare-20261031.log`. No lanzar otra suite mientras siga activa. Siguiente exacto: recoger esa sesión/log, comprobar ready/huellas y añadir/ejecutar pruebas reales específicas del inventario local, empezando por snapshot/rollback. No considerar una prueba ERP existente como cierre de los 24 casos. Sin despliegue.


**Seguimiento 2026-10-31 12:40 Colombia:** Preparación 58519 terminó con error en generación TLS. Causa verificada tras reorganización: runner montaba test/ en /workspace (.. en vez de ../..) y el proxy refería /test/quality/tls-proxy.cjs aunque monta /quality. Se corrigieron ambas rutas y un contenedor runner comprobó projects.json, pytest.ini y directorio TLS reales (salida 0). Se reintenta UNA preparación full; log `.local-quality/celesa-full-prepare-20261031-retry.log`. No se generaron referencias visuales ni se declaró integración aprobada. Recoger la sesión anotada en el registro Celesa antes de iniciar otra suite.


**Seguimiento 2026-10-31 13:40 Colombia:** Sesión 98389 terminó con MODULE_NOT_FOUND para /test/quality/install-content-index.mjs. Se corrigieron en run.py/extras.py las rutas internas de los scripts a /quality, coherentes con el montaje (sin alterar rutas del repo). Un tools real verificó tres scripts presentes; 17 guardrails aprobados. Nueva preparación única full sesión 56740, log `.local-quality/celesa-full-prepare-20261031-retry2.log`. Recoger antes de otra ejecución. Se observó test-local-stock-guard.cjs añadido al runner por la sesión compartida; no se sobrescribió ni se contabiliza aprobado sin ejecutarlo.


**Seguimiento 2026-10-31 14:43 Colombia:** Sesión 56740 finalizó por import roto de setup-akeneo: buscaba /app/test/src/akeneo-client.mjs. Se alinearon imports de scripts con apps/catalogo-libros/src y su ubicación test/integracion/scripts tanto en host como imagen tools, conservando aliases internos del servidor y fixtures. Extras usa las rutas nuevas. Sintaxis setup-akeneo y 17 guardrails OK. Reintento full único sesión 85042, log `.local-quality/celesa-full-prepare-20261031-retry3.log`; recoger antes de iniciar otro QA. No hubo integración local aprobada ni despliegue.

## Auditoría de rutas y preparación Git/Railway — 31 oct 2026
Corregidas 13 referencias relativas de scripts de integración y 2 symlinks de dependencias del sandbox. Inventario de componentes correcto; 17 guardrails y 5 contratos estáticos Node aprobados. Railway: rutas corregidas de 9 servicios preparadas con --stage, no aplicadas (sin redeploy). Mapa versionable en docs/railway-componentes.json. Docker 29.2.1 accesible con permisos elevados; el fallo anterior era de acceso al socket. Siguiente paso: guardar commit, ejecutar make qa-pr-check y solo publicar/aplicar Railway si pasa. El commit también conservará los cambios funcionales previos pendientes que ahora residen en las rutas nuevas.

Gate del commit 34d61ee bloqueado al instalar frontend: la migración alteró URL del tarball @algolia/monitoring en package-lock.json. URL corregida; enlaces README adicionales guardados en e678b90. Se repite gate sobre commit corregido; Railway no aplicado y sin push.

## ERPNext como componente propio — 31 oct 2026
Movido a apps/inventario/ en la raíz. Actualizadas rutas de Make, QA, manifiesto, documentación y mapa esperado Railway. Sin cambios remotos; el cambio Railway preparado anteriormente requiere regenerarse antes de aplicarse.

## Monitoring como componente propio — 31 oct 2026
Movido apps/integraciones/monitoring a apps/monitoring/ en raíz. Referencias de scripts/documentación actualizadas e incorporado al manifiesto de componentes. Sin cambios remotos ni despliegues.
Validación monitoring: 2 pruebas Node y 17 guardrails aprobados; sync-agent.py --check correcto para backend y las tres tiendas. Corregido sync-agent.py para las rutas nuevas.

## Enriquecimiento editorial como componente propio — 31 oct 2026
Movido a apps/enriquecimiento-editorial/ en raíz. Actualizadas referencias de QA, manifiesto, documentación y mapa esperado Railway. No se aplicaron cambios remotos ni despliegues; configuración Railway pendiente de regenerar/aplicar tras el gate.
Verificación: manifiesto correcto, 17 guardrails aprobados, sintaxis Python y ruta Dockerfile Railway correctas. Suite específica intentada: no aprobada; 9 errores de importación por dependencias ausentes en Python host (incluye pypdf). No se ejecutó integración Docker.

## Ubicación de pagos — 31 oct 2026
Proveedor Mercado Pago movido a apps/libreria/mercadopago; sandbox de pagos a test/sandbox-pagos. Referencias actualizadas y symlinks locales de dependencias del sandbox reparados. Sin despliegues ni cambios remotos.
Verificación de pagos: manifiesto correcto, 17 guardrails aprobados y build + 20 pruebas del proveedor Mercado Pago aprobados. Dependencias enlazadas del sandbox accesibles; diff sin errores de espacios. Integración real completa pendiente.

## Retirada del sandbox de pagos — 31 oct 2026
Eliminado test/sandbox-pagos por petición del usuario. Retirado del manifiesto y documentación de estructura. El proveedor apps/libreria/mercadopago se conserva. Sin eliminación de servicios remotos.

## Retirada de Odoo — 31 oct 2026
Eliminado apps/integraciones/odoo por petición del usuario y retirado del manifiesto y documentación de estructura. Las copias históricas en archive no se modificaron.

## Inventario — 31 oct 2026
Carpeta erpnext renombrada a inventario por petición del usuario. Actualizadas rutas de código, QA, manifiesto y mapa esperado Railway. Los nombres de servicios, endpoints ERPNext y dominios conservan sus identificadores técnicos. Sin cambios remotos.

## Catálogo de libros — 31 oct 2026
Renombrado catalogo-onix a catalogo-libros. Actualizadas referencias de código, documentación, Make, QA, manifiesto y mapa esperado Railway. Sin cambios remotos ni despliegues.
Validación: manifiesto de proyectos correcto; 17 guardrails y 4 contratos estáticos de workflows aprobados; diff sin errores.


**Seguimiento 2026-10-31 17:51 Colombia:** El gate compartido ya no está activo. Su log `.local-quality/reorganizacion/qa-pr-check-final.log` termina con fallo al extraer la imagen de Medusa: `read-only file system` en el almacenamiento containerd; `reports/docker.log` registra además `input/output error`. No es una aprobación de integración ni un fallo funcional demostrado del inventario. No se reinició Docker (el usuario indicó recuperación manual), no se repitió la suite ni se desplegó. Las nuevas reorganizaciones sitúan ERP en `apps/inventario/`, catálogo en `apps/catalogo-libros/` y extractor en `apps/enriquecimiento-editorial/`; se conservaron los cambios de la otra sesión. Siguiente paso exacto: una vez recuperado el almacenamiento Docker, comprobar que no haya otro QA activo, guardar las rutas actuales en commits y ejecutar la integración específica pendiente y el gate sobre esas fuentes. Mantener inventario local sin habilitar hasta verificar los 24 casos.

## Eliminación de archivo histórico — 31 oct 2026
Eliminada archive y su contenido por solicitud explícita del usuario. Retirada su descripción de la documentación de estructura. Comprobado que la carpeta ya no existe.

## Componentes agrupados en apps — 31 oct 2026
Movidos catálogo, PIM, inventario, librería, enriquecimiento, monitoring e integraciones a apps/. Actualizados manifiesto, mapa esperado Railway y referencias del repositorio. Sin cambios remotos ni despliegues. Validación rápida en curso; integración completa mantiene el bloqueo de almacenamiento Docker documentado.
Verificación apps: manifiesto correcto; 17 guardrails y 5 contratos Node aprobados; agente monitoring sincronizado; fuentes COPY Docker compartidas y rutas esperadas Railway comprobadas. Corregida también variable ONIX de Make que conservaba onix-directus. No se ejecutó suite Docker por el bloqueo de almacenamiento pendiente.

## Publicación solicitada — 31 oct 2026
Se prepara commit de la estructura final apps/ y retiradas autorizadas de Odoo, sandbox y archive. Docker responde (29.2.1), host con 63 GiB libres. Siguiente paso: ejecutar make qa-pr-check sobre commit limpio y hacer push de codex/quality-gate si pasa.

Resultado de publicación solicitada: commit c5690fd guardado. make qa-pr-check falla durante limpieza QA: containerd no puede escribir /var/lib/containerd/io.containerd.metadata.v1.bolt/meta.db (input/output error) al retirar contenedores. Hay 63 GiB libres, pero Docker sigue con almacenamiento dañado. No se omitió hook ni se hizo push. Log: .local-quality/reorganizacion/push-gate.log. Siguiente paso: recuperar Docker/Colima manualmente, repetir gate y publicar codex/quality-gate.

## Validación desde cero autorizada — 31 oct 2026
Usuario autoriza eliminar todos los datos Colima, incluidos otros procesos. Instancia default eliminada con --force --data; sin otras instancias ni discos en _disks. Se recrea default con 4 CPU, 12 GiB RAM y 100 GiB disco. Se ejecutará make qa-pr-check desde cero sin credenciales de producción; aprobación solo si pasa completo.

## Setup Colima en Make — 31 oct 2026
Añadidos setup-local (Colima VZ/Rosetta, 4 CPU, 12 GiB, 100 GiB) y qa-local-full (setup + gate full forzado). Rosetta registrado en binfmt_misc. Primera reconstrucción limpia falló por aserción libuv bajo QEMU; se reintenta con Rosetta. No se aprueba sin completar todas las suites.

Gate Rosetta: compilaciones backend y tiendas correctas; falla Jest por setupFiles apuntando a test/integracion en vez de integration-tests interno del backend. Corregida configuración y guía del backend; se repite gate completo.

Gate con Jest corregido: backend 24 suites/194 pruebas aprobadas. Falla comando n8n por cd onix-n8n antiguo dentro de tools. Alineado a /app/integraciones/n8n (ruta interna Docker). Se repite gate.

Gate: backend 194, catálogo 51, n8n 8, pagos 20 e inventario 28 pruebas pasan. Runner falla recolección de integración por paquete quality ausente del sys.path. Añadido pythonpath=.. en pytest.ini (test/ contiene quality/). Se verifica en Docker y repite gate integral.

## Resultado Colima/Rosetta y gate — 31 oct 2026
Make setup-local y qa-local-full guardados (8d57533). Colima reconstruida limpia, Docker operativo con VZ/Rosetta, 4 CPU/12 GiB/100 GiB. Reparados Jest setup interno, comando n8n interno tools y pythonpath de pytest. Último gate: unitarias backend 194, catálogo 51, n8n 8, pagos 20, reglas ERP 28 y guardrails 17 pasan; contratos smoke 5, integración editorial 4 y E2E smoke 2 pasan. Visual: 6 fallos/4 aprobadas, referencias distintas de UI actual (incluye Guardados y distribución de navegación; product desktop 8.23% vs 0.10%). No actualizadas referencias. Gate no aprobado; performance y recorrido full adicional no ejecutados porque falla fase CI visual. Log .local-quality/reorganizacion/rosetta-full-retry3.log. Siguiente paso: revisar/autorizar diseño actual, actualizar referencias solo con make qa-baselines e inspección según AGENTS, guardar commit y repetir gate completo. Sin push ni despliegues.


**Seguimiento inventario 2026-10-31 19:46 Colombia:** Sin gate activo al comprobar procesos. Se conserva el resultado compartido: Docker recuperado, gate detenido por 6 diferencias visuales; no se actualizaron referencias ni se repitió la suite. Auditoría de cobertura: `test/quality/tests/integration/test_erp.py` sigue conteniendo el alta de Item pendiente y la compra integrada genérica; no incluye los 24 casos específicos CSV/variantes locales/snapshot atrasado. Aunque se resuelva visual, ese resultado no certificará por sí solo el inventario local. Siguiente trabajo independiente: añadir integración específica de importación local (permisos, repetición, rollback y ausentes) con ERP real y después concurrencia/reserva/snapshot en Medusa. Fuentes actuales bajo `apps/`; sin despliegue ni habilitación de stock real.

## Referencias visuales autorizadas — 31 oct 2026
Usuario autoriza actualizar visuales por cambios de interfaz. make qa-baselines ajustado para usar QA existente sin teardown ni reseed; QUALITY_REPORT_DIR separa artefactos. Guardadas referencias previas en .local-quality/visual-refresh-20261031/previous-baselines. Generación: 10/10; inspección de diez capturas desktop/mobile correcta; verificación independiente make qa-visual: 10/10 aprobadas. Guardrails: 17/17. Artefactos en generated y verification; no se borraron informes previos. Esto aprueba solo la suite visual, no el gate integral; rendimiento y full siguen pendientes.

## Ajustes delegados a Claude — 31 oct 2026
Gate full inicial: fase CI (visuales 10 y rendimiento 4) pasa; full 36 pasan/3 fallan. Claude corrigió dos E2E wishlist (fondo inert y URL canónica de retorno); verificación real 2/2 aprobada. Corregido commerce_bridge: usa ISBN de snapshot para usados/filosofica, en vez de custom_commerce_isbn siempre; caso real ERP ejemplares usados 1/1 pasa tras recargar solo worker QA. Claude implementa cobertura específica de importación local, pendiente revisión y ejecución. Sin push ni despliegue.

## Integración local ampliada — 31 oct 2026
Claude entregó 8 pruebas HTTP ERP + 2 nativas. Ejecución inicial detecta QueryDeadlockError 1020 en aplicación simultánea: apply_import ahora reintenta conflictos transaccionales hasta 3 veces con rollback. Tras recarga QA: HTTP 8/8 y nativas rollback/precio COP 2/2 aprobadas. Suite nativa añadida al gate erp-medusa/full. Claude sigue con pruebas de concurrencia Medusa y correcciones de local-snapshot. No se certifican aún los 24 casos ni hay publicación.

Medusa local: script real de módulo/PG inicialmente 8/9; el despacho parcial revela validación nativa de reducción contra disponibilidad temporal negativa. Parche acotado a Medusa 2.15.3 para validación transitoria (sin mutar allow_backorder persistido) aplicado en Dockerfile; 9/9 en QA con parche. Se reconstruye imagen completa para verificar rutas HTTP y compras de extremo a extremo.

Validación específica: ERP CSV 8/8; nativas ERP 3/3 (incluye viernes+feriado); Medusa módulo/PG 9/9; HTTP local 7/7; publicación/agotamiento/fuentes 2/2; interfaz mixta 4/4 y compra mixta ERP 1/1. Añadida guarda de canal en local-snapshot para impedir publicar ubicación sin enlace al canal. Aislados errores por pedido en sync_orders con rollback y estado partial explícito. Se prepara commit y gate final; sin publicar ni desplegar hasta aprobación.

Gate final 59fcff3 detectó primer inventario ERP sin ledger: se corrigió propósito/cuenta de apertura con helper nativo (suite Frappe 3/3 sobre vacío). Preflight completo: visual 10/10; HTTP 60/61 (único fallo: confirmación de bolsa se agotaba durante transición React). Corregido temporizador en las tres tiendas para iniciarse tras commit visible; verificación UI en curso. Se conservaron informes en completion-20261031. Próximo paso: guardar ajustes, make qa-pr-check desde cero y publicar/desplegar si pasa.
Confirmación de bolsa corregida: cuatro pruebas desktop/mobile aprobadas. Corrección de apertura ERP: nativas 3/3 sobre instalación sin ledger. Se guardan los ajustes y se repite make qa-pr-check sobre el commit limpio.

## Publicación y empaquetado — 31 oct 2026
Gate completo aprobado sobre 8afe47c: CI + full, 61 integradas, visuales/rendimiento/unitarias/nativas sin fallos. Push a codex/quality-gate verificado en GitHub. Rutas de nueve servicios aplicadas en Railway. Primer build backend 53af031c falla porque Git excluía telemetry/ aunque los Dockerfiles lo requieren y Colima usaba copias locales. Retirada la exclusión; se versionan las seis fuentes del agente en backend y tres frontends (dist/dependencias siguen ignorados). Se validará el contexto exportado desde Git y se repetirá el gate antes de publicar el ajuste. No hay despliegue nuevo saludable todavía.
Backend exportado desde Git con fuentes de telemetry versionadas: build Docker correcto. Añadida lista de inputs obligatorios de despliegue en projects.json y control Git de presencia/versionado, con regresión para archivo presente pero ignorado. Se repite gate sobre este ajuste de empaquetado.


**Seguimiento 2026-10-31 23:53 Colombia:** Consulta Railway CLI de solo lectura confirma entorno production del proyecto 6b86d28f-e338-4b4a-bb62-ee8489f183a8: backend d0fe21f7, ERPNext 19d449a7, storefront 511e43f8, filosofica 6616b877, segundazo-libros bdb7f1c4, onix-sync d74966f8 y Publisher-Enrichment 2bb24bd2 en SUCCESS (también servicios de datos/n8n). Evidencia `.local-quality/celesa-railway-status-20261031-2353.json`. No se lanzó ningún despliegue desde este seguimiento. Recibo local full finalizado 23:29 con unit/contracts/integration/e2e/visual/performance; no había gate activo. SUCCESS de Railway acredita despliegue, todavía falta comprobar configuración y funcionamiento del inventario local en producción sin stock ficticio ni compras reales; no declarar alcance completo.


**Seguimiento 2026-11-01 09:14 Colombia:** Se corrigió la guía `docs/inventario-local.md`, cuyo encabezado aún indicaba Docker caído y pruebas reales sin ejecutar. Ahora distingue la validación QA documentada y los despliegues SUCCESS de la configuración productiva todavía pendiente de verificar; conserva la prohibición de cargar stock ficticio. No se ejecutaron cargas, compras ni cambios remotos. Siguiente: comprobar formulario/plantilla, bodegas y calendario reales y guardas instaladas en producción antes de habilitar inventario físico.


## Comparación Playwright contra Claude Design — 1 nov 2026
Usuario solicita validar www.literaria.com.co por píxeles frente al original, distinguiendo novedades autorizadas de fallos. MCP claude_design conectado y acceso real al proyecto 019e2912-e7b5-7656-8e52-62b855bf1765 verificado. Se recuperaron 21 archivos de texto originales por read_file (respuestas de herramientas, entidades XML decodificadas una vez), con etags y SHA256 en .local-quality/design-audit-20261101/reference-canonical/manifest.json. Capturas Playwright/Chrome, escala 1, escritorio 1280x900 y móvil 390x844: ocho vistas más buscador del pie, 18 parejas. Ninguna comparación bruta cumple 0,1% con delta RGB >16; incluye diferencias de datos, textos, Guardados y controles reales, no equivale a 18 regresiones. Inicio: 11,947%/10,039%; bolsa vacía: 1,962%/3,194%. Las cuatro comprobaciones de repetición del inicio dan 0 píxeles sobre delta16; original móvil tiene variación estricta subumbral. Métricas del título difieren pese al mismo tamaño CSS. Verificación con movimiento normal: introducción desktop opacidad 0 al inicio y 1 tras scroll220, mientras el original la muestra inicialmente. Claude revisó independientemente inicio/bolsa y coincide en ausencia de paridad. Todas las 32 vistas capturadas responden 200, sin errores JS ni desbordamiento horizontal en los tamaños inspeccionados. Búsqueda repetida con estado vacío equivalente; primeros intentos esperaban h1 inexistente y no cuentan como fallo del sitio. Informe interactivo y evidencia: .local-quality/design-audit-20261101/reports/comparison.html, pixel-results.json, audit-summary.json y captures/. No se cambió código, baselines ni despliegues; no se ejecutó gate porque es auditoría de solo lectura. Se preservan modificaciones anteriores de PROGRESS.md y docs/inventario-local.md. Siguiente paso: revisar/autorizar correcciones de métricas tipográficas, reveal inicial y silueta/énfasis, separar datos dinámicos antes de establecer una referencia de regresión original aprobada. No declarar pixel-perfect.


## Issue de fidelidad visual — 1 nov 2026
A petición del usuario, creada y verificada por respuesta del conector GitHub la issue #2: https://github.com/AsurasDev/libreria-onix/issues/2. Clasificación: B1 introducción oculta al cargar desktop, B2 métricas tipográficas distintas; F1 Guardados/contador y F2 menú móvil a preservar; A1 silueta SVG, A2 cursiva, A3 composición de cabecera y A4 contenido comercial/datos dinámicos. Etiquetas existentes bug y enhancement. Incluye reproducción, prioridades P2, tabla de 18 comparaciones, límites de interpretación y criterios de cierre. La flecha de bolsa no se registra como cambio de carácter: ambos códigos usan →; diferencia de render se trata en B2. Evidencia continúa local en .local-quality/design-audit-20261101/, no adjunta a GitHub y así se declara en la issue. Borrador exacto en github-issue-body.md de esa carpeta. No se modificó código ni se ejecutaron despliegues. Siguiente paso: implementar correcciones de bugs y confirmar ajustes de diseño manteniendo features; repetir validación conforme a AGENTS antes de publicar arreglos.


## Auditoría funcional e issues — 1 nov 2026
Usuario solicita buscar bugs de funcionamiento y publicarlos en GitHub. Auditoría de Literaria (tienda pública en desktop1280 y móvil390, más comprador ficticio y servicios reales Compose QA); no equivale a revisar exhaustivamente administración de todo el monorepo. Claude aportó ocho candidatos por lectura de código; se contrastaron con Playwright y reglas reales. Creadas 11 issues independientes, todas bug, sin duplicar la visual #2: #3 filtro de búsqueda obsoleto, #4 bloqueo de Tab/Escape en Guardados dentro del buscador (P1), #5 error global al superar stock local (QA), #6 variantes de Bogotá con plazo incorrecto (funciones TS/Python), #7 error de Google sin aviso, #8 filtros/orden/vista perdidos al volver al catálogo, #9 estado seleccionado no accesible, #10 perfil servido con JWT caducado desde caché (P1, QA; backend401 frente a layout privado con campos poblados; no se probó cruce entre clientes ni producción), #11 etiquetas sin asociación en perfil/direcciones (QA), #12 etiqueta de dirección no guardada (QA), #13 vaciado de celular de dirección no persistido (QA). URLs https://github.com/AsurasDev/libreria-onix/issues/3 a /13.
Evidencia y registro exacto de URLs en .local-quality/functional-audit-20261101/issues-created.json y reports/audit-summary.json; capturas y JSON locales no adjuntos a GitHub, así se declara en issues. Verificaciones finales positivas: Guardados/interés autenticados añaden, listan y retiran correctamente; perfil guarda; menú móvil abre/cierra/navega; bolsa incrementa/reduce; prueba final retira sus líneas; direcciones ficticias de la auditoría eliminadas. Token antiguo de fixture estaba vencido; se generó en memoria una sesión corta solo QA con secreto QA declarado en Compose, sin modificar fixture.json ni tocar credenciales de producción. Las primeras incidencias del automatismo (selectores dinámicos, navegación sin esperar, aria-busy optimista, etiquetas transformadas en mayúsculas y formulario que cambia DOM) no se publican como bugs; se conservaron logs y se repitieron correctamente. No se publican como bugs los estados vacíos de colecciones sin títulos ni un supuesto duplicado de direcciones: el formulario limpia campos correctamente.
No se cambiaron fuentes de aplicaciones, referencias, despliegues ni inventario de producción. Sin pagos, pedidos reales ni acceso OAuth completo; administración ERP/PIM/Directus/n8n y todos sus procesos no quedan certificados. No se afirma que la app esté libre de más bugs. Siguiente paso: corregir primero #4/#10, después P2, con regresiones en servicios aislados y gate según AGENTS antes de publicar arreglos. Las issues siguen ABIERTAS y los bugs no se marcan corregidos.


**Seguimiento inventario 2026-11-01 10:18 Colombia:** La auditoría funcional compartida documentó incidencias abiertas que afectan al alcance local: #5 error global al superar stock local y #6 variantes del nombre Bogotá con plazo incorrecto. El despliegue SUCCESS y el gate anterior no cierran estos comportamientos. Mantener el inventario local sin certificar hasta corregirlos con regresiones y volver a validar/publicar; no repetir compras ni sembrar stock productivo. Se preservan fuentes y evidencias de la sesión de auditoría. Siguiente paso específico de este alcance: verificar correcciones #5/#6, además de bodegas/calendario/formulario productivos.


**Seguimiento 2026-11-01 11:20 Colombia:** Sin QA activo al comprobar procesos. Corrección acotada de #6 en Literaria y política ERP: normalizar puntuación/espacios del distrito sin coincidencias parciales (Bogotana conserva 5 días). Regresiones ERP 3/3 aprobadas. Las pruebas nuevas no se aplican a Filosófica/Segundazo, cuyos adaptadores no aceptan supplyType local; se retiraron allí tras detectar esa diferencia. Repetir prueba de Literaria y gate antes de commit/publicación. #5 y configuración productiva siguen pendientes; sin cambios remotos.


**Seguimiento 2026-11-01 14:25 Colombia:** Corrección Bogotá 1cb7d80 aprobó gate full (61 combinadas y etapas obligatorias) y push verificado; evidencia `.local-quality/celesa-bogota-gate-20261101.log` y `celesa-bogota-push-20261101.log`. Sin QA activo, se preparó manejo local de error en BagItemQty para #5: conservar cantidad confirmada y mostrar aviso accesible al rechazar incremento, en vez de lanzar a error global. Este nuevo ajuste aún NO está validado ni publicado. Siguiente: regresión Playwright real de incremento superior al stock con bolsa preservada; luego commit/gate y despliegue de correcciones. Configuración productiva continúa pendiente.


**Seguimiento 2026-11-01 15:20 Colombia:** Añadida regresión real desktop/móvil a la bolsa mixta: alcanzar el stock local, rechazar una unidad adicional, conservar las tres líneas y comprobar cantidad persistida en API; después reducir nuevamente. Sin mocks ni compras productivas. Se guarda corrección #5 y se inicia gate completo único, log `.local-quality/celesa-bag-gate-20261101.log`; no lanzar otro QA mientras esté activo. No marcar #5 corregida en producción antes de resultado y despliegue.


**Seguimiento 2026-11-01 17:25 Colombia:** Corrección de bolsa #5 en 014bbac: primer gate tuvo 60/61 (falló apertura de menú móvil, no regresión local). Repetición íntegra sin cambios pasó todas las etapas y 61/61 combinadas; log `.local-quality/celesa-bag-gate-retry-20261101.log`. Push verificado por hook/servidor en `.local-quality/celesa-bag-push-20261101.log`. Incluye confirmación de cantidad persistida al rechazar sobrestock en desktop y móvil. #5/#6 están corregidas en rama, todavía no se afirma que estén desplegadas. Siguiente exacto: desplegar fuentes Git 014bbac con Railway para Literaria y ERPNext, verificar versión/salud, y revisar guardas SQL, ubicación/bodega y calendario reales sin importar stock de prueba. No repetir importaciones editoriales ni mediciones históricas.


**Seguimiento 2026-11-01 18:22 Colombia:** Se verificó contexto production/proyecto y servicios SUCCESS antes de mutar. Se exportó Git 014bbac a `.local-quality/celesa-release-014bbac` (sin modificaciones locales) y se inició despliegue Literaria 25fbba5f-c20a-4ea8-8e6f-67eb32024125; carga ERPNext iniciada sesión 29368, log `.local-quality/celesa-erp-deploy-20261101.log`. No se alteraron stock ni configuración. Siguiente: recoger esa sesión y consultar ambos despliegues hasta resultado, verificar salud y formulario/configuración productiva; no afirmar aplicadas las correcciones hasta SUCCESS y comprobación.


**Seguimiento 2026-11-01 19:27 Colombia:** Railway confirma ambos despliegues de Git 014bbac en SUCCESS/RUNNING: Literaria 25fbba5f-c20a-4ea8-8e6f-67eb32024125 y ERPNext 45aff69b-6cec-4502-bed5-63ec21203787. Evidencia `.local-quality/celesa-postdeploy-20261101.json`; consulta HTTP de salud en `celesa-health-20261101.json`. Las correcciones #5/#6 ya están en imágenes productivas. Aún falta inspección autenticada del formulario, correspondencia bodega/ubicación, calendario y guardas; no se cargaron cantidades de prueba ni se realizaron compras.


**Verificación productiva 2026-11-01 21:27 Colombia:** Inspección Frappe de solo lectura por Railway SSH desde bench/sites correcta. DocType Local Inventory Import existe. Única empresa configurada: `Pruebas Integracion Libreria`, `default_holiday_list=null`; bodegas existentes conservan sufijo PIL, incluida Pruebas Contrato. Evidencia `.local-quality/celesa-erp-config-audit-sites-20261101.log`. No se inventó empresa/bodega/calendario ni se cambió stock. Bloqueo operativo verificable: falta identificar la empresa/bodega física y configurar su calendario real antes de habilitar inventario local. Siguiente: revisar correspondencia Medusa y guardas sin mutaciones; solicitar datos operativos si no constan en configuración autorizada.

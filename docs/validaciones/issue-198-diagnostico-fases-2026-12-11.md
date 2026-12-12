# Issue #198: diagnóstico de la espera de publicación

El lote de Abada ya está aplicado; no debe importarse otra vez. #209 conservó el avance entre procesos, pero el worker quedó en 384/5.841 esperando el snapshot del ISBN 9788417301484. El corte productivo 21:34:47 Bogotá del 11 de diciembre muestra 208 Abada published/ready de 460 completed. Los tres casos originales 9791387521493 / 9791387521165 / 9791387521455 siguen pendientes.

## Evidencia anterior al cambio

POST /admin/erpnext/snapshot vence en response_headers a los 40 s y el proceso nuevo reanuda 384. También hubo GET /admin/orders a los 40 s. El producto bloqueante ya existe publicado; el timeout no demuestra un rechazo de la escritura. Diez lecturas de su lock a las 21:24 registraron TTL 113→95 s; no se borró. Las fuentes del mismo ISBN se leyeron completas en 3,87 s a las 21:25. Node registró 4,95 CPU s / 4 s de reloj y PostgreSQL diez conexiones idle en la muestra de las 21:22.

Tres ISBN anteriores (9788415289517, 9788415289739 y 9788416160075) pasaron de ready a draft/awaiting_sources después de fetch failed. Sus fuentes posteriores sí están completas. El error genérico no identifica la fuente. No se atribuye todavía la CPU ni todos los timeouts a una función, un lock o una fuente. Evidencia privada de lectura en `.local-quality/abada-20261211/publication-completion-20261211/` del checkout principal.

## Diagnóstico añadido

Las operaciones existentes emiten commerce_phase con fase, estado, duración, ISBN validado e identificador aleatorio. Se observan búsqueda/escritura de inventario y nivel, espera del workflow, política de variante y consultas independientes a Akeneo y Directus. AsyncLocalStorage conserva la correlación dentro del snapshot sin cambiar la entrada del workflow; una consulta de job/subscriber fuera de ese contexto recibe su propio identificador.

Un evento pending a los diez segundos identifica una operación aún en curso. El temporizador se limpia y no mantiene vivo el proceso. Si una fuente empieza, la ejecución ya alcanzó esa consulta; si ambas terminan y snapshot.reconcile sigue pendiente, la espera es posterior. Si ninguna fuente empieza, sigue siendo necesario distinguir lock, placeholder u otra fase previa. No se declara resuelta esa ambigüedad sin evidencia adicional.

Los eventos no contienen mensajes de excepciones, URLs, consultas, cuerpos, precios, cabeceras ni credenciales. Los identificadores y códigos de transporte tienen formatos acotados. Una falla del destino de logs conserva el resultado o la excepción original. No se añaden reintentos, cancelación, nuevos escritores ni cambios de stock, precios o publicación.

## Validación y límite del alcance

El primer alcance instrumentaba también el cuerpo del reconciliador. Su quick aprobó con 381 pruebas Medusa; el gate inicial falló por c8 ausente, que se instaló con npm ci y su lock versionado. La repetición aprobó las cuatro coberturas y construyó servicios nativos, pero se interrumpió con código 130 al verificar que la política de develop selecciona tres pruebas de inventario local todavía ausentes en esa rama: test_local_csv_scopes_same_isbn_to_its_bookstore, test_filosofica_local_stock_concurrency_and_isolation y test_filosofica_local_inventory_end_to_end. Ese gate no está aprobado.

El cambio final acota la instrumentación al endpoint y a las consultas de fuentes, y conserva sin modificaciones el reconciliador, sus tipos y sus pruebas. La política de calidad queda intacta. Quick final y qa-pr-check aprobaron con código 0 sobre 6f70b3c0389cbd5a46d34bbdb44d3964b396d1fc. El plan final de la política seleccionó ERP/Medusa y dos escenarios reales: artículo ERP sin bibliografía inventada (4,212 s) y dos ejemplares con ISBN compartido/fotos propias (9,676 s), sin fallos ni omisiones. Se ejecutó íntegro; no se modificó la política. Las pruebas verifican privacidad, correlación a través de awaits, independencia de jobs, una sola ejecución, resultado/error originales, temporizador y fallo de logs. Se conservan las aserciones de identidad, publicación, stock y precios del endpoint.

Las dependencias reutilizadas tienen lockfile idéntico. El modo warn del autoinstalador de pnpm evita purgar la instalación compartida por un cambio de ruta del workspace; lint, tipos, pruebas, cobertura y escenarios seleccionados siguen siendo obligatorios. No se ejecuta la suite con credenciales o servicios productivos.

La corrección causal y la verificación productiva de los tres casos originales permanecen pendientes; este diagnóstico no cierra #198.

## Evidencia del alcance final — 11 de diciembre, 22:00 Bogotá

Quick: 383 pruebas backend y comprobaciones ERP, lint y tipos, código 0. Cobertura Medusa: líneas 98,17 %, ramas 91,56 %, funciones 96,26 %; ERP: líneas 96,55 %, ramas 90,38 %, funciones 98,41 %. El recibo local está ligado a la cabecera 6f70b3c y al plan/huella de fuentes.

Un lector de logs comprobó primero que el contenedor de QA pertenecía a este worktree y recogió 80 eventos de fase de los servicios reales. Cuatro snapshots completaron búsqueda/escritura de inventario y nivel, workflow, política de variante y ambas fuentes con el mismo trace_id e ISBN. Se verificaron formato de identificadores, claves admitidas y duración no negativa. No se usaron respuestas simuladas de servicios propios. Evidencia: .local-quality/snapshot-diagnostics/native-phase-proof.json y native-commerce-phases.jsonl; JUnit en .local-quality/reports/impact.xml.

El gate retiró su propio stack al terminar. Producción no ha recibido todavía estas trazas. PR, checks remotos, fusión y lectura de fases productivas siguen pendientes.

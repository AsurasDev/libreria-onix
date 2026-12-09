# Recepción automática Celesa y skill de alta editorial

## Estado comprobado más reciente

Fuentes `e79f08a9d3b2189e5d93801d88e90f8d8254edf6`: verify-quick y qa-pr-check aprobaron. Cinco escenarios reales en 175,39 s, 606 unitarias del gate, ambos Pact reales y seis coberturas de líneas/ramas/funciones por encima del 90 %. Incluye solicitud bibliográfica ERP → Directus única por ISBN con dos librerías y alias, publicación controlada y segundo precio hasta navegador. El preparador lee fixture.json desde tools y conserva0600, con prueba focal real de UID distinto/EACCES. La bibliografía publicada es un fixture de QA; no afirma scraping de una web real ni carga productiva. Las secciones siguientes conservan la evidencia histórica por revisión. Pendiente: CI nuevo de #180, fusión y comprobación de despliegue automático; la activación compartida corresponde a la persona operadora.

## Alcance

La persona descarga el CSV autenticada en Celesa y lo adjunta en Celesa Receipt de ERPNext. n8n identifica todas las editoriales. ERPNext conserva la autoridad de alias, destinos y condiciones comerciales, valida el original completo y crea/reutiliza lotes nativos parciales por editorial y librería. No se implementó descarga ni se inventaron datos bibliográficos, disponibilidad o stock.

La skill del repositorio está en `.agents/skills/integrar-editorial/SKILL.md`, con mapa de integración y matriz de primera carga. Explica registro del extractor por ISBN, configuración idempotente, preservación de datos y validación por destino. No autoriza escrituras directas de producción.

## Política de calidad

- [#176](https://github.com/AsurasDev/libreria-onix/pull/176), fusionado como `b452ff7371cdbcdfdd6f42f77aa62275ca0cc309`: clasificación de fronteras y escenario real de recepción.
- [#178](https://github.com/AsurasDev/libreria-onix/pull/178), fusionado como `b034390b78e161ba8b5b7dc8b3ada6406d4f805b`: incluye storefront real, componente Literaria y Pact consumidor. Se comprobaron los tres checks requeridos sobre la cabecera exacta antes de fusionar.
- La implementación selecciona siete servicios reales, los Pact de Literaria/n8n y regresiones ONIX, Thema y Segundazo. Se mantiene cobertura mínima, recibo por SHA/fuentes, rutas desconocidas bloqueadas y ausencia de omisiones como aprobación.

## Evidencia incremental

| Comprobación | Resultado y límite |
|---|---|
| Aplicación asíncrona ERP → n8n → ERP | Ensayo anterior aprobado, 1/1 en 12,99 s. No acreditaba publicación. |
| Múltiples editoriales/alias/destinos, datos inválidos y conservación | Aprobados en el escenario focal final, 1/1 en 86,58 s; repetir sobre commit final en el gate. |
| Publicación controlada y Desk | Aprobados en el escenario focal final. El gate sobre el commit final aprobó también el resumen legible, el archivo público rechazado, la política comercial inválida y el escape HTML en navegador. La bibliografía sintética se prepara mediante APIs nativas; no afirma extracción de una web editorial. |
| Unitarias focales ERP | 85 unitarias ERP aprobadas, incluidas 21 de recepción y 9 de política de proveedor. Incluyen identidad, propiedad de adjuntos, concurrencia/reintentos, precio vigente, expiración y recuperación sin reaplicar. |
| Verificador comercial | 10 unitarias aprobadas: identidad, enriquecimiento, COP, disponibilidad, plazo, HTML y rechazos. Son unitarias; no sustituyen integración. |
| Workflow | 4 pruebas de identificación/credenciales/CP1252 aprobadas. Se contrastó el formato de HTTP 202 con la implementación del n8n instalado. |
| Política y manifiesto | 143/143 aprobadas. |
| Skill | quick_validate aprobada. |
| Gate funcional por commit | `make qa-pr-check BASE=origin/develop` código 0 sobre `2e6ba3b7d86493193bf16ddc0b7b933ed77a60dd`: 5/5 escenarios reales en 147,11 s y ambos Pact verificados contra proveedores reales. Recibo local emitido para impact + coverage. |

Se encontró y corrigió: alteración de SHA al decodificar/re-encodear CP1252, duplicados File nativos del campo Attach, permisos del maestro Supplier de QA, defaults numéricos en instalación repetida Frappe, escritura concurrente del seguimiento y creación de un maestro desde un alias durante la repetición del esquema. El primer ensayo público falló porque faltaba pending_books en QA (Medusa informó HTTP 403); se añadió el esquema nativo al preparador sin relajar la condición de enriquecimiento. El primer gate por commit se detuvo por DNS al consultar la imagen ERP; el reintento ejecutó cinco escenarios, con cuatro aprobados y fallo en una expectativa de texto del test de escape (el parser normaliza espacios del ISBN). Se corrigió usando marcado sin espacios y manteniendo la comprobación de ausencia de elementos HTML. Se añadieron regresiones para rechazo nativo de configuración y líneas físicas originales de CSV con celdas multilínea; el gate del commit corregido aprobó los cinco escenarios. La repetición mantuvo los umbrales y todas las aserciones de seguridad.

El informe automático es una muestra: primeros tres ISBN por lote, máximo diez pares ISBN/librería. Aplicado significa importación nativa; confirmed exige las etapas previstas para esa muestra. Sin venta habilitada se indica sin cambio público previsto. No certifica todo el fondo ni sustituye el cotejo de primera carga en cada destino.

## Activación operativa

La guía de uso/configuración es [celesa-recepcion-automatica.md](../integraciones/celesa-recepcion-automatica.md). Destinos vacíos bloquean; las recepciones automáticas conservan ISBN omitidos y metadatos curados. La configuración comercial es explícita. El seguimiento conserva su evidencia y reintenta sin duplicar lotes.

El despliegue de código se entrega por PR. Una persona operadora configura credenciales del sitio ERP, variables opt-in de n8n, endpoints de tiendas por canal y asociaciones reales, según AGENTS.md. No hubo escrituras, compras, stock ficticio ni sincronizaciones manuales en producción. No se declara activación productiva ni primera carga real aprobada.

## Resultado local final

Las seis coberturas de líneas/ramas/funciones superaron el 90 % en el SHA validado: backend 98,14/91,58/96,10; catálogo 95,03/92,47/92,31; gate 93,79/90,55/95,83; inventario 96,23/90,14/98,29; Literaria 96,81/92,97/92,67; n8n 100/98,44/100. Aprobaron 598 unitarias del gate, 85 de ERP y 371 de backend, además de los checks de los demás componentes seleccionados. Los artefactos locales incluyen `reports/impact.xml`, `pacts/evidence.json`, `coverage/summary.json`, `reports/celesa-first-public.png` y `reports/celesa-receipt.png`, todos bajo `.local-quality/` del checkout de trabajo.

La publicación controlada confirmó un ISBN nuevo en Literaria, 93.000 COP y 15 días hábiles, con bibliografía sintética preparada y enriquecimiento marcado como completado en el fixture. No certifica un scraper externo ni todo el catálogo. Dos librerías y varias editoriales/alias se comprobaron en la aplicación nativa; la publicación pública positiva corresponde a Literaria. No se efectuaron compras ni se modificó producción durante las pruebas.

## Regresión de actualización de precio

Antes de fusionar se detectó que el verificador de precios diarios consultaba Item Price, que es una proyección y puede conservar el importe anterior mientras el worker procesa el CSV nuevo. Se cambió la expectativa para usar `commerce_policy.suggested_price`, la misma política nativa del worker, con el PVP/costos actuales y FX vigente; no escribe precios. La unitaria demuestra 93.000 → 101.800 COP para PVP 20 → 22 EUR con FX 4.400 y costo COP 5.000, incluso si Item Price sigue en 50.000. Se comprueban tasas ausentes/vencidas y precios manuales aprobados. El escenario real incorpora una actualización del libro ya publicado y debe confirmar su nuevo precio hasta la ficha.

El run de CI 48365011431 del SHA anterior se canceló antes de fusionar para completar esta corrección. Ese CI cancelado no cuenta como aprobación. El gate y los tres checks del nuevo SHA siguen pendientes.

El gate de `9614fb5` terminó con código 2: cuatro escenarios aprobados y uno fallido en 174,88 s. El escenario de Celesa confirmó por API la primera publicación y el nuevo precio después del segundo CSV; falló después en navegador porque la aserción formateaba el número flotante como `88.550.0`, mientras la ficha mostraba `88.550`. Se corrigió únicamente el formato esperado a pesos enteros, manteniendo la comparación de precio exacto y todas las etapas previas. La tasa del fixture puede ser reemplazada por el worker diario de QA; esta ejecución usó 3.797,6858 COP/EUR y el precio actualizado fue 88.550 COP. No es una cifra de producción. Hace falta repetir el gate sobre el commit corregido.

## Gate de la revisión corregida

`make verify-quick BASE=origin/develop` terminó 0. `make qa-pr-check BASE=origin/develop` sobre `0d1307693dc4ea7817837d463bec738fdedcb818` terminó 0 y emitió recibo para impact + coverage. Los cinco escenarios reales aprobaron en 155,98 s, incluidos el segundo CSV y su precio actualizado en API y navegador; ambos Pact fueron verificados con proveedores reales. Las seis coberturas superaron el 90 % en líneas/ramas/funciones; inventario alcanzó 96,31/90,08/98,31. Aprobaron 598 unitarias del gate y 371 del backend, además de las pruebas de los otros componentes.

Se inspeccionó la captura del ISBN sintético 9798409269418: PVP 22 EUR, FX de QA 3.797,6858 COP/EUR, precio actualizado 88.550 COP y entrega de 15 días hábiles. La muestra persistida confirmó las cuatro etapas y Desk. No es una carga productiva ni valida un sitio editorial externo. Las fuentes quedan congeladas; solo se actualizan documentos de registro tras el recibo. Pendientes: CI sobre la nueva cabecera exacta, fusión autorizada y comprobación de despliegue automático en solo lectura. La activación/configuración compartida sigue a cargo de la persona operadora.

## Auditoría del primer salto bibliográfico

El CI 48375356872 sobre 74a62ce fue cancelado antes de fusionar; su cobertura aprobada no equivale a gate completo. La auditoría añadió al escenario real la petición de un ISBN nuevo desde el outbox de ERPNext a pending_books de Directus, con un único registro para dos librerías y editorial/alias, título, metadatos fuente CP1252, lote e Item ERP correctos. El estado pendiente no se presenta como enriquecimiento completo. La matriz de la skill exige esa comprobación antes del caso de publicación controlada. Aplicación y backend no cambian; falta validar el nuevo commit y su CI.

## Selección aislada del verificador

Se corrigió un hueco del selector: los cambios aislados de src/celesa-status.mjs, server.mjs y catalog.py seleccionan ahora también celesa-intake, conservando onix-event o erp-channel. 113 pruebas de política aprobaron, con tres entradas nuevas que exigen tienda, Pact y escenario real. Son rutas conocidas por la base; el PR funcional conserva la validación con la política anterior de la base, que ya exige el recorrido por sus otras fronteras. El gate de 68d0044 se interrumpió voluntariamente antes de las pruebas integradas para validar el selector final en un nuevo commit. Hace falta el recibo de esa revisión; ningún run cancelado cuenta como aprobación.

El selector final incorpora también las dependencias directas compartidas: bookstores.py, commerce_bridge.py, commerce_policy.py y clientes Directus/Akeneo. Son ocho fronteras conocidas añadidas al recorrido; conserva setup, ONIX y ERP según corresponda. 118 pruebas de impacto aprobaron. Las rutas desconocidas siguen bloqueadas y no se relaja cobertura ni aprobación remota. Se repetirá verify-quick y el gate sobre el commit final.

La repetición de verify-quick detectó un guardrail con la expectativa anterior de commerce_bridge.py (605 aprobadas, un fallo). Su matriz ahora exige exactamente ERP y Celesa. Impacto + guardrails: 159/159 aprobadas. La comparación del plan completo entre política de base y selector ampliado resultó idéntica: cinco escenarios y siete servicios. Esta corrección conserva las comprobaciones existentes y añade la dependencia nueva; falta el gate del commit final.

verify-quick del selector final terminó 0 (sesión 76169). Se guardan las fuentes para repetir qa-pr-check en el nuevo SHA; todavía no acredita el outbox ampliado ni el CI de esa revisión.

## Compatibilidad del fixture privado con Linux CI

El intento 1 de CI falló construyendo Medusa por una versión AWS SDK todavía no disponible en el registro. Después se verificó el tarball real de 3.972.102 y se relanzaron los jobs fallidos del mismo SHA. El intento 2 superó esa construcción, pero falló preparando Celesa: lectura host de fixture.json 0600 creado por el contenedor, con PermissionError. Se corrigió usando el lector privado de tools existente, sin ampliar permisos. Dos unitarias focales aprobaron y una prueba real de volumen Linux confirmó EACCES para otro UID y lectura correcta con tools, manteniendo 0600. El volumen de diagnóstico se eliminó. Hace falta un nuevo gate/CI para estas fuentes; no se considera aprobado ninguno de los dos intentos fallidos.

verify-quick de la corrección de lectura privada terminó 0 (98913). La prueba Docker Linux de UID distinto/lector tools conservó el archivo 0600; falta el gate completo del nuevo commit y su CI.

El gate de e79f08a terminó 0 (47817), 5/5 en 175,39 s. Conservó los recorridos y permisos; las dos pruebas de lector privado y la preparación real aprobaron. Base remota confirmada sin cambios en b034390. Se publicará el nuevo SHA con incremento posterior exclusivamente documental.

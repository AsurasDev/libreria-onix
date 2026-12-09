# Recepción automática Celesa y skill de alta editorial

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
| Publicación controlada y Desk | Aprobados en el escenario focal final. La presentación legible del resultado y su escape HTML se validarán sobre el commit final. La bibliografía sintética se prepara mediante APIs nativas; no afirma extracción de una web editorial. |
| Unitarias focales ERP | 85 unitarias ERP aprobadas, incluidas 21 de recepción y 9 de política de proveedor. Incluyen identidad, propiedad de adjuntos, concurrencia/reintentos, precio vigente, expiración y recuperación sin reaplicar. |
| Verificador comercial | 10 unitarias aprobadas: identidad, enriquecimiento, COP, disponibilidad, plazo, HTML y rechazos. Son unitarias; no sustituyen integración. |
| Workflow | 4 pruebas de identificación/credenciales/CP1252 aprobadas. Se contrastó el formato de HTTP 202 con la implementación del n8n instalado. |
| Política y manifiesto | 143/143 aprobadas. |
| Skill | quick_validate aprobada. |
| Gate funcional por commit | Pendiente; no existe recibo ni PR funcional final. |

Se encontró y corrigió: alteración de SHA al decodificar/re-encodear CP1252, duplicados File nativos del campo Attach, permisos del maestro Supplier de QA, defaults numéricos en instalación repetida Frappe, escritura concurrente del seguimiento y creación de un maestro desde un alias durante la repetición del esquema. El primer ensayo público falló porque faltaba pending_books en QA (Medusa informó HTTP 403); se añadió el esquema nativo al preparador sin relajar la condición de enriquecimiento. El primer gate por commit se detuvo por DNS al consultar la imagen ERP; el reintento ejecutó cinco escenarios, con cuatro aprobados y fallo en una expectativa de texto del test de escape (el parser normaliza espacios del ISBN). Se corrigió usando marcado sin espacios y manteniendo la comprobación de ausencia de elementos HTML. Se añadieron regresiones para rechazo nativo de configuración y líneas físicas originales de CSV con celdas multilínea; el gate del commit corregido sigue pendiente.

El informe automático es una muestra: primeros tres ISBN por lote, máximo diez pares ISBN/librería. Aplicado significa importación nativa; confirmed exige las etapas previstas para esa muestra. Sin venta habilitada se indica sin cambio público previsto. No certifica todo el fondo ni sustituye el cotejo de primera carga en cada destino.

## Activación operativa

La guía de uso/configuración es [celesa-recepcion-automatica.md](../integraciones/celesa-recepcion-automatica.md). Destinos vacíos bloquean; las recepciones automáticas conservan ISBN omitidos y metadatos curados. La configuración comercial es explícita. El seguimiento conserva su evidencia y reintenta sin duplicar lotes.

El despliegue de código se entrega por PR. Una persona operadora configura credenciales del sitio ERP, variables opt-in de n8n, endpoints de tiendas por canal y asociaciones reales, según AGENTS.md. No hubo escrituras, compras, stock ficticio ni sincronizaciones manuales en producción. No se declara activación productiva ni primera carga real aprobada.

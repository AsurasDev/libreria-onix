# Recepción automática de CSV de Celesa

La descarga en Celesa sigue siendo manual. Esta funcionalidad comienza en **ERPNext → Celesa Receipt** (`/desk/celesa-receipt`): crea una recepción, adjunta el CSV original como archivo privado y guarda. No se aceptan archivos públicos ni enlaces web para descargar. No selecciona librería ni solicita introducir la editorial. n8n identifica todas las editoriales del archivo; ERPNext vuelve a contrastar esa identificación contra el original y consulta las asociaciones configuradas.

## Configurar una editorial

En **Celesa Publisher** (`/desk/celesa-publisher`):

- Nombre de la editorial tal como aparece en Celesa y alias verificados, uno por línea. Un alias que coincide con varias editoriales bloquea el proceso. El alta de maestros reutiliza los alias verificados y no crea otra editorial a partir de ellos; los conflictos con maestros existentes requieren revisión explícita.
- Tabla **Librerías para recepción automática**: una fila por destino. Se admiten Literaria y Filosófica para catálogo nuevo; Segundazo requiere ejemplares usados con condición/fotos y no se crea desde un CSV de proveedor.
- La exclusividad existente debe coincidir con los destinos. No se deduce un destino cuando no hay ninguno.
- Por destino, configura los costos por ejemplar y confirma expresamente su aplicación, incluido cero si corresponde. Sin confirmación se conservan los costos existentes.
- La disponibilidad y venta bajo demanda son decisiones explícitas de la persona operadora: confirma la disponibilidad de las filas incluidas, el uso de PRECIO S/IVA como PVP base EUR, los costos y el plazo en días hábiles antes de activar venta. El archivo no acredita esas decisiones. Publicar sigue requiriendo metadatos y precio válidos.

Cada archivo es el catálogo disponible recibido para sus editoriales y librerías configuradas: al terminar los lotes válidos, los ISBN ausentes quedan **No disponible** solo en las ofertas de Celesa de esa editorial y destino. Se conservan stock local y otros proveedores. No uses un fragmento del fondo como catálogo completo: podría retirar ofertas ausentes. Una recepción con varias editoriales conserva el original y genera archivos derivados por editorial para cada lote nativo. Las filas válidas se aplican y las inválidas se registran sin aplicarlas, con editorial, línea física original, ISBN recibido y motivo. La recepción conserva los conteos y las ofertas retiradas. Un ISBN válido presente en una fila rechazada por precio o título no se considera ausente: mantiene su disponibilidad anterior. Si no hay ninguna fila válida, no se crean lotes ni se retiran ofertas. Los errores estructurales del CSV y de configuración siguen bloqueando la recepción. La línea indicada corresponde al original, contando también los saltos de línea dentro de celdas entre comillas. Los rechazos de la validación nativa también dejan la recepción bloqueada con el motivo visible.

## Activación técnica por la persona operadora

Los cambios de aplicación se entregan por PR. Los ajustes de sitio, credenciales y activación de servicios compartidos se realizan por la persona autorizada; no incluir valores secretos en Git ni en informes.

ERPNext requiere las claves de configuración del sitio `celesa_intake_webhook_url` y `celesa_intake_webhook_token`. La URL debe apuntar al webhook de n8n `/webhook/celesa-intake-v1`, preferiblemente por la red privada y HTTPS si cruza una red no confiable. Habilitar scheduler y workers de la cola `long`.

n8n requiere `CELESA_INTAKE_ENABLED=true`, `ERP_BASE_URL`, `CELESA_INTAKE_WEBHOOK_TOKEN` y `CELESA_ERP_AUTHORIZATION`. Esta última es el encabezado de autorización completo de una cuenta técnica ERP con permisos de compras/inventario y acceso a las recepciones/archivos/lotes pertinentes. La cuenta configurada usa Stock Manager, Item Manager y Purchase Master Manager: autorizan la recepción/importación, los artículos y los precios de compra, respectivamente; no requiere System Manager. Comprueba los permisos efectivos de lectura, creación y escritura sobre Item Price, incluidos los documentos existentes: las denominaciones de los roles por sí solas no prueban ese acceso. Usar el gestor de secretos. El arranque seguro importa el workflow 05 y sus credenciales; con la función deshabilitada no lo activa. No crear credenciales permanentes de administrador por comodidad.

Aplicar el esquema versionado mediante el procedimiento de despliegue/migración establecido. Verificar que existan Celesa Receipt, Celesa Publisher Destination y sus permisos. Configurar los destinos y verificar las credenciales antes del primer CSV real. La tabla de destinos comienza vacía: no cambia automáticamente asociaciones comerciales existentes.

## Estados y recuperación

`Pendiente` espera el archivo o su envío. `Procesando` indica que se guardó la huella del original y se notificó n8n. `Aplicando` muestra los lotes nativos en cola o procesándose. `Aplicado` confirma la importación en ERPNext, no la publicación en tienda. `Bloqueado` muestra el motivo que debe resolverse.

El original queda privado y no se puede sustituir tras guardar su huella. Para corregir el CSV crea otra recepción. Para corregir configuración de editorial/destinos, usa **Reintentar tras corregir configuración** sobre la misma recepción. Se revisa la configuración antes de crear lotes; los ya creados conservan su identidad y su destino. Un cambio de configuración no revierte ni reconfigura aplicaciones anteriores. Para cambiar condiciones de libros ya aplicados usa su revisión nativa; volver a subir los mismos bytes reutiliza los lotes existentes.

Un timeout conserva la recepción para su reintento programado cada cinco minutos. Se serializa el plan y cada lote tiene una identidad única por SHA original, editorial y librería. Una entrega repetida, incluso desde otra recepción con el mismo archivo, reutiliza los lotes; no suma inventario ni vuelve a aplicar un lote importado. La disponibilidad de un mismo original se reconcilia una sola vez: subir otra copia no vuelve a retirar ofertas incorporadas por un archivo posterior. Para publicar un archivo nuevo se necesita una nueva recepción y su análisis nativo.

La primera carga se valida por ISBN y destino en ERPNext, Directus, Akeneo, Medusa y la tienda. Conserva los conteos de aplicación separados de los de enriquecimiento y publicación. No uses una recepción `Aplicado` como evidencia de propagación comercial.

## Seguimiento automático de propagación

El webhook confirma la recepción con HTTP 202. La ejecución de n8n continúa sin ocupar el worker de ERPNext: consulta cada cinco segundos mientras los lotes nativos están pendientes. Los errores nativos quedan visibles y requieren revisar el lote antes de **Reintentar**; no se reencolan silenciosamente para ocultar un fallo de permisos o configuración.

Al terminar la aplicación, n8n consulta el endpoint autenticado de solo lectura `/celesa/verify` de onix-sync y guarda la evidencia en la recepción. Usa `ONIX_SYNC_URL` y `ONIX_SYNC_SECRET` para esa llamada. El verificador necesita `DIRECTUS_URL` y una cuenta técnica de lectura mediante `DIRECTUS_TOKEN` o `DIRECTUS_EMAIL`/`DIRECTUS_PASSWORD`, con acceso a `books` y `pending_books`. Reutiliza la configuración Akeneo del sincronizador (`AKENEO_BASE_URL`, `AKENEO_CLIENT_ID`, `AKENEO_CLIENT_SECRET`, `AKENEO_USERNAME`, `AKENEO_PASSWORD`). No transmite credenciales a ERPNext ni las incluye en el informe.

Para verificar productos públicos, la persona operadora configura en onix-sync `CELESA_STORE_ENDPOINTS`: objeto JSON con claves `literaria` y/o `filosofica`. Cada entrada requiere `api_url` de Medusa, `publishable_key` del canal correcto, `public_url` de la tienda, `page_template` con `{handle}` y, cuando corresponda, `region_id`. La plantilla es una ruta de la tienda, por ejemplo `/co/products/{handle}` si esa es la ruta verificada del despliegue. No se deduce un dominio o canal cuando falta la configuración.

Se comprueban los primeros tres ISBN de cada lote, con un máximo de diez pares ISBN/librería por recepción. Es una muestra identificada, no una certificación de todas las filas. Se contrastan identidad/título en Directus y Akeneo, estado público previsto, SKU, precio COP, disponibilidad y plazo frente a ERPNext en Medusa y presencia de ISBN, título, precio y plazo hábil en la ficha pública. Cuando no se habilitó venta, se registra **sin cambio público previsto**, no «publicado».

La pantalla muestra los lotes por editorial/librería, los errores y las etapas de verificación con enlaces a las fichas. El detalle técnico queda conservado en la recepción.

El informe tiene estado `pending`, `confirmed` o `expired` y resultados por etapa. n8n reconsulta cada quince segundos durante los primeros cuatro reintentos y después cada cinco minutos, durante una hora desde la aplicación. Un fallo de acceso o una configuración faltante nunca cuenta como aprobación. Si vence la ventana queda `expired`; tras resolver el motivo, el botón de reintento permite una nueva revisión usando los mismos lotes sin volver a aplicar los importados. Las esperas se persisten en n8n; el scheduler ERP recupera recepciones que quedaron sin evidencia reciente. El historial de éxito o error está desactivado. n8n puede persistir la entrada durante una ejecución activa o en espera: protege su base de datos y aplica la política de retención. El original auditable permanece privado en ERPNext.

El precio esperado se calcula con la misma política nativa de ERPNext: PVP y costos actuales más una tasa FX vigente. La verificación de una actualización debe esperar a que Medusa y la ficha reflejen ese nuevo cálculo; una proyección anterior en Item Price no acredita la nueva carga. Si falta una tasa vigente, queda pendiente.

Cuando solo vence la verificación, el botón de reintento conserva el estado Aplicado, los lotes y el registro de rechazos/retiros. Renueva la ventana y las consultas de lectura; no vuelve a importar ni concilia otra vez la disponibilidad del original. Para corregir filas rechazadas, crea una recepción con el archivo completo corregido, no solo con esas filas.

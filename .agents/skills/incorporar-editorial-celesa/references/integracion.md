# Integración y carga por editorial y destino

Lee esta referencia al diagnosticar la incorporación y antes de subir el CSV. Las rutas describen la implementación actual; contrástalas con la base y el entorno desplegado antes de preparar cambios.

## Entrada nativa y asociación de librerías

Los puntos de entrada están en [recepción ERPNext](../../../../apps/inventario/bookstore_imports/bookstore_imports/celesa_intake.py), [esquema ERPNext](../../../../apps/inventario/bookstore_imports/bookstore_imports/setup.py) y [workflow 05 de n8n](../../../../apps/integraciones/n8n/workflows/05-celesa-intake.json).

- La persona operadora descarga el archivo autenticado de Celesa. Usa el CSV que aporta y conserva sus bytes y fecha; no atribuyas una descarga o cobertura nueva a un archivo histórico. Si se proporciona una URL fijada, consérvala como referencia de origen, sin automatizar la descarga.
- `Celesa Receipt` conserva el original privado y su huella. n8n recibe la recepción y el contenido, identifica las editoriales y devuelve esa identificación; ERPNext la contrasta contra las filas originales y resuelve los destinos.
- `Celesa Publisher.destinations` contiene los perfiles por librería; comprueba también `exclusive_bookstore_id`. No basta con dejar la exclusividad vacía: la recepción necesita destinos explícitos, únicos y compatibles.
- Revisa en cada perfil activación comercial, base de precio, costos EUR/COP y plazo. Reutiliza valores autorizados; no copies automáticamente los de otra editorial. La venta Celesa conserva su política de importación y plazo de 15 días hábiles; cualquier discrepancia de configuración se resuelve antes de activar.
- ERPNext genera un `Celesa Import` nativo por editorial/destino, con clave derivada de la huella original, la editorial y la tienda. Comprueba esa identidad antes de reutilizar un lote. No cambies el destino de uno aplicado ni reutilices su SKU para otro canal.
- Actualmente las cargas nuevas admiten Literaria y Filosófica; Segundazo tiene un flujo por ejemplar. Para una tienda posterior ya dada de alta, revisa registro de tiendas, identidad de SKU, perfiles ERP, canal Medusa, región/moneda y URL pública; implementa por PR los huecos de soporte o registra la dependencia. No crees infraestructura de tienda dentro de esta skill.

Para varias editoriales en un CSV, conserva un registro por editorial y por destino usando la partición nativa. La recepción actual valida de forma conjunta enrutamiento y configuración comercial: una editorial desconocida puede bloquear la recepción. No prometas progreso parcial ni subas repetidamente el mismo archivo para evitar esa validación; resuelve la configuración o prepara una separación trazable si está autorizada.

## Filas rechazadas y cobertura

Inspecciona el parser nativo y compara los errores con números de fila y valores originales. El nombre del archivo no acredita la editorial ni el formato. Si el formato no es admitido, prepara una adaptación verificable por PR; conserva original y derivados con sus huellas y no conviertas silenciosamente precios, editoriales o identificadores.

El mecanismo actual conserva el original y genera derivados UTF-8 con las filas aceptadas; registra las rechazadas con su motivo. Una fila con ISBN válido y precio/título inválido sigue presente en el original y no debe retirarse como ausente. Los duplicados no equivalen a libros distintos; contabiliza filas e ISBN únicos por separado.

**La recepción automática actual trata el archivo como catálogo completo por editorial/destino y reconcilia ausentes después de aplicar los lotes.** Los derivados parciales de filas válidas no cambian por sí solos esa política. Por tanto:

1. Antes de subir, acredita cobertura con evidencia del fondo completo original, sus filtros, total y fecha, o una confirmación verificable correspondiente a ese archivo. No declares cobertura completa por mera legibilidad o por el nombre «completo».
2. Si la cobertura es parcial o desconocida, no uses la recepción automática con retiros habilitados. Utiliza el modo nativo parcial si satisface la solicitud y la operación está autorizada; de lo contrario prepara por PR el soporte seguro y documenta la carga bloqueada. No inventes un campo o endpoint de modo parcial en la recepción.
3. Para el archivo completo, coteja la presencia en el **original**, no solo en el derivado aceptado. Revisa los retiros previstos antes de activar la carga. Si un ISBN mal formado puede corresponder a uno existente, no lo corrijas por semejanza ni autorices un retiro incierto; conserva la disponibilidad y resuelve el bloqueo antes de reconciliar.
4. Los retiros afectan solo la oferta Celesa de esa editorial y librería. No modifican stock local, otros proveedores, otras editoriales o canales ajenos. Comprueba después el efecto esperado sobre la variante Celesa y su reflejo público, conservando las alternativas disponibles.

## Extractor e inscripción en Directus

Consulta el [README de enriquecimiento](../../../../apps/enriquecimiento-editorial/README.md), [selección del scraper](../../../../apps/enriquecimiento-editorial/enrichment/scrape.py) y [worker](../../../../apps/enriquecimiento-editorial/enrichment/worker.py).

- Examina la web oficial de la editorial, robots y fichas de los ISBN del CSV. La búsqueda por título localiza candidatos; la edición final exige ISBN exacto, sello y formato compatibles. Rechaza ebook/audio si el lote es de libro físico. No suplas una edición con otra parecida.
- Reutiliza un extractor solo si demuestra compatibilidad. La CLI actual tiene una selección predeterminada de Anagrama: **un comando que arranca no acredita soporte para una editorial nueva**. Registra explícitamente su selección y el `script_key` admitido por el worker; revisa también la selección de refresco de perfiles cuando corresponda.
- Implementa el scraper bajo el paquete de enriquecimiento y prueba selectores, búsqueda, redirecciones y campos esenciales con contenido controlado, además del recorrido con servicios propios reales. Conserva URL y procedencia de los datos. Respeta las pausas y concurrencia del worker; no añadas otro extractor simultáneo para acelerar una carga.
- No supongas que todas las editoriales tienen el mismo esquema, protección o metadatos. Un 403, robots restrictivo, CAPTCHA o falta real de datos es un resultado que se documenta; no se sortea ni se disfraza de éxito. No inventes biografías, fecha, páginas, sinopsis o portada. Un fallback desde Celesa requiere evidencia del mismo ISBN/editorial y soporte explícito probado; los fallbacks existentes para otra editorial no se heredan.
- Incluye junto al extractor un aprovisionamiento versionado de `publisher_extractors` para el nombre normalizado y el `script_key` correctos. Debe crear la asociación si falta, aceptar una activa equivalente y reportar duplicados/incompatibilidades sin sobrescribirlos. Limita sus escrituras al alcance de la nueva editorial. Valida primer uso y repetición en QA; la ejecución compartida/productiva corresponde a quien autorice AGENTS.
- Verifica la secuencia de despliegue: código instalado, asociación preparada y worker capaz de reconocerla antes de consumir sus ISBN. No habilites una asociación cuyo código todavía no está desplegado ni restablezcas estados de ISBN/lotes productivos por tu cuenta.

## Sincronización y datos protegidos

Revisa las integraciones que existen, sin añadir caminos alternativos: ERPNext aporta ofertas/inventario/precios; el extractor guarda ONIX en Directus; el sincronizador lleva datos a Akeneo; los workflows de inventario y catálogo de Medusa determinan publicación por tienda. Examina los eventos/logs y la versión desplegada para confirmar el recorrido real.

Mantén compartida la identidad bibliográfica ISBN y separadas las identidades comerciales por tienda y proveedor. No dupliques el libro para evitar un bloqueo ni mezcles variantes Celesa/local. Respeta los campos curados y las políticas de precio: el precio de la web editorial es evidencia, no reemplaza el cálculo autorizado de ERP. No introduzcas cantidades como stock físico Celesa ni transfieras su disponibilidad al inventario local.

Una ficha enriquecida o aprobada no garantiza publicación. Medusa también necesita disponibilidad, precio COP, canal y estado correctos; contrástalos con los requisitos vigentes. Un HTTP 200, un webhook 202 o un despliegue SUCCESS aislados no certifican el resultado comercial.

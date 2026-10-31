# Segundazo Libros

Implementación en el mismo monorepo: una aplicación propia en `apps/libreria/frontends/segundazo`, con identidad y dominio propios. Reutiliza el backend Medusa, ERPNext, Directus, Akeneo y n8n. No ejecuta otra base de inventario. Medusa conserva una Store interna compartida; la separación comercial se hace con un canal exclusivo y una clave publicable vinculada únicamente a ese canal.

## Identidad y autoridad

Cada ejemplar usado es un artículo ERPNext, un inventory item y una variante Medusa distintos. Tiene SKU `segundazo-<ejemplar>`, librería `segundazo-libros`, tipo `used`, ISBN bibliográfico separado, condición en texto y fotografías propias. Dos copias del mismo ISBN pueden tener precios y desgaste diferentes. El ISBN sigue identificando una única ficha bibliográfica compartida en Directus/Akeneo.

ERPNext es dueño de existencias, precio aprobado, condición y archivos fotográficos. Directus y Akeneo mantienen su responsabilidad bibliográfica. Los usados no necesitan portada editorial, foto del autor, logo ni PDF de muestra para publicarse; sí necesitan bibliografía y fotos del ejemplar. La primera foto de inventario se usa como portada y las restantes forman la galería. La ficha muestra la condición y `UsedCondition` en sus datos estructurados. No se sustituye una foto ausente por la portada editorial.

Un ejemplar admite como máximo una unidad física total y no permite encargos ni backorders. El precio sigue usando `Book Commerce Price` aprobado y vigente; no se calcula con el PVP editorial en EUR. Sin datos completos queda en borrador. El mismo snapshot se puede repetir sin crear otro producto. Los pedidos se resuelven a ERPNext por SKU de ejemplar, nunca por el ISBN compartido.

## Puesta en marcha

La activación inicial de estos pasos se completó en Railway el 20 de octubre de 2026. Se conservan como procedimiento de recuperación.

1. Instalar/actualizar la aplicación `bookstore_imports` con `bookstore_imports.setup.install` en ERPNext. Añade campos y tabla de fotografías sin cambiar la restricción única del ISBN ecommerce de Literaria. En usados se rellena **ISBN del ejemplar usado**, dejando vacío **ISBN-13 ecommerce**.
2. Ejecutar en el backend `medusa exec ./src/migration-scripts/segundazo-store.ts`. Crea/reutiliza canal, vínculo con `warehouse-co` y clave publicable exclusiva. Copiar el canal informado a `SEGUNDAZO_SALES_CHANNEL_ID` del backend y reiniciar. Obtener el token de la clave en Administración → Ajustes → Claves API. Revisar que las claves de Literaria solo incluyan sus propios canales.
3. Crear un segundo servicio de frontend con el mismo contexto y Dockerfile de la tienda existente. Aplicar `storefront.env.example`, con el canal y clave anteriores, y URL/dominio propios. Las variables `NEXT_PUBLIC_*` se necesitan durante la construcción. Añadir ese origen a `STORE_CORS` y `AUTH_CORS` del backend y configurar el retorno compartido de autenticación descrito en la sección de producción. Para Mercado Pago compartido, configurar `LITERARIA_STOREFRONT_URL` y `SEGUNDAZO_STOREFRONT_URL` con sus orígenes HTTPS y cambiar `MERCADOPAGO_RETURN_URL` a `https://<backend>/hooks/mercadopago/return`. Este retorno consulta el canal real de la bolsa y redirige a la tienda correspondiente; la aprobación sigue dependiendo del webhook verificado. Las cookies quedan aisladas por dominio.
4. Importar `apps/integraciones/n8n/workflows/03-segundazo-inventory.json`. Reemplazar las dos referencias `CONFIGURE_*` por credenciales Header Auth guardadas en n8n: entrada `Authorization: Bearer <secreto del webhook>` y salida `Authorization: Basic <base64(clave_secreta_Medusa + ":")>`. Configurar `MEDUSA_BASE_URL` en n8n y activar el flujo. No guardar tokens en Git.
5. En el worker ERPNext configurar `N8N_COMMERCE_WEBHOOK_URL=https://<n8n>/webhook/segundazo-inventory-v1` y `N8N_COMMERCE_WEBHOOK_TOKEN=<secreto de entrada>`. Los snapshots de Segundazo requieren esta ruta n8n; si falta configuración se detiene el envío de usados. Literaria conserva su transporte existente. Los eventos bibliográficos siguen el flujo 01 compartido. Los errores se propagan; los reintentos repiten snapshots absolutos.
6. Registrar un artículo por ejemplar: librería `segundazo-libros`, tipo `used`, ISBN del ejemplar, disponibilidad `stock`, condición y portada. Cargar los archivos públicos desde el artículo; las fotos privadas o adjuntas a otro artículo se rechazan. Agregar otras imágenes en la tabla. El SKU se genera una vez y la identidad integrada queda bloqueada. Aprobar el precio COP y registrar recepción física de una unidad. Activar sincronización ecommerce.

La ubicación física puede compartirse porque las existencias se mantienen por artículo. Configurar `host_name` de ERPNext con su URL pública para generar referencias accesibles desde la tienda. Los archivos públicos son necesarios para que el comprador vea las imágenes. Los libros sin ISBN requieren un flujo bibliográfico adicional y todavía no están soportados.

## Verificación

`make qa-full` ejecuta el entorno aislado del monorepo. `test/quality/tests/integration/test_secondhand.py` envía por el webhook autenticado real de n8n dos copias de un ISBN existente, comprueba idempotencia, stock, precios, asociación exclusiva al canal y ausencia de cruce en ambas claves de tienda. Las unitarias cubren identidad incompleta, fotos faltantes y bibliografía compartida sin portada editorial. Las pruebas de URLs verifican que ambas copias tengan direcciones diferentes.

Antes de abrir la tienda, verificar además en su dominio: navegación, fotos, condición, bolsa, compra registrada, reserva de una única unidad, cancelación y despacho hacia el artículo ERPNext correcto. La suite no certifica una autorización real de pagos ni el login externo.

## Validación realizada — 20 de octubre de 2026

- Backend: 148 pruebas unitarias aprobadas; comprobación TypeScript sin errores.
- Tienda: 83 pruebas aprobadas, incluidas identidad Segundazo y URLs distintas para copias del mismo ISBN; comprobación TypeScript sin errores y construcción Next.js completada.
- Flujo n8n: 3 pruebas de autenticación, validación de librería y snapshots absolutos aprobadas.
- Integración específica: `test/quality/tests/integration/test_secondhand.py`, **2 aprobadas**, usando ERPNext, archivos subidos por su API nativa, n8n, Akeneo y Medusa reales. Se verificaron precios, stock, idempotencia, aislamiento de canales y propiedad de las fotografías. Informe local: `.local-quality/reports/segundazo.xml`.

La suite completa `make qa-full` no quedó aprobada: la reconstrucción adicional de unitarias en Docker se interrumpió durante problemas del entorno y hubo que recuperar servicios y credenciales locales. Esto no constituye aprobación del gate de PR, de todas las comparaciones visuales ni de pagos externos. No se ejecutaron migraciones ni despliegues en producción.

En entradas y conciliaciones de existencias, seleccionar **Librería de destino: segundazo-libros**. Los movimientos rechazan artículos de otra librería. [Filosófica y el selector de cargas](../filosofica/README.md) documenta los tres destinos y sus identificadores.


## Producción Railway · 20 de octubre de 2026

Tienda: https://segundazo-libros-production.up.railway.app. Servicio `segundazo-libros`, proyecto `libreria`, entorno `production`. Canal exclusivo `sc_01M5EAPEB0P4VEB92TT6X795K0`; clave publicable propia configurada durante la construcción. Reutiliza backend, ERPNext, Directus, Akeneo y n8n de producción.

El flujo 03 está activo junto al 01. Su arranque seguro importa las credenciales desde variables de Railway, cifradas por n8n: `SEGUNDAZO_WORKFLOW_ENABLED=true`, `SEGUNDAZO_WEBHOOK_TOKEN`, `SEGUNDAZO_MEDUSA_API_KEY` y `MEDUSA_BASE_URL`. La clave secreta nativa Medusa usa encabezado Authorization Basic con usuario igual a la clave y contraseña vacía; no caduca como un JWT de inicio de sesión. ERPNext tiene `N8N_COMMERCE_WEBHOOK_URL` y su token. No guardar estos valores en el repositorio.

Se comprobaron en producción aislamiento del catálogo, rechazo de bolsas de otro canal, destino de Google, campos nativos y el recorrido inventario → n8n → Medusa usando un ejemplar temporal con foto cargada. El producto permaneció en borrador; se eliminaron los registros temporales. Se configuró `host_name` público en ERPNext para las fotografías generadas por procesos de fondo. La tienda inicia sin títulos: hay que dar de alta sus propios ejemplares, con precio aprobado, existencias y bibliografía completa.

El retorno común de Mercado Pago está configurado en `/hooks/mercadopago/return`, con orígenes permitidos por canal. Google conserva su callback registrado en Literaria, que deriva el código hacia la librería recordada en el estado del servidor. No requiere registrar dominios adicionales en Google. No se efectuó un cobro ni una autorización personal de Google como parte de estas comprobaciones.


## Frontend independiente

La tienda dispone ahora de su propia aplicación en `apps/libreria/frontends/segundazo`. Sus rutas, componentes, estilos, pruebas y Dockerfile evolucionan sin modificar los de Literaria ni los de la otra tienda. Consultar `apps/libreria/FRONTENDS.md`.

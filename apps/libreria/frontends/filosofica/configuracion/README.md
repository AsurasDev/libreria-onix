# Filosófica y cargas por librería

Filosófica reutiliza la estrategia de Literaria: libros nuevos, bibliografía compartida en Directus/Akeneo, portada editorial desde el catálogo, precios y disponibilidad del inventario, y el flujo 01 de n8n para los cambios bibliográficos. Tiene un frontend desplegado por separado, canal y clave publicable propios. Las fotos y la condición por ejemplar siguen siendo una excepción exclusiva de Segundazo.

## Seleccionar el destino de una carga

En **Celesa Import → Librería de destino**, seleccionar `literaria` o `filosofica` antes de analizar el CSV. La selección aplica a todas sus filas. Los costos, ofertas del proveedor, precios y retiros por catálogo completo se calculan dentro de esa librería. Volver a cargar el mismo archivo para la misma librería actualiza sus registros; cargarlo para otra crea artículos distintos con bibliografía común.

Cambiar la librería de una carga revisada invalida la revisión de costos y catálogo: hay que analizarla nuevamente. No se puede cambiar la librería de una carga en cola o importada. Para otro destino, crear otra carga. Los registros anteriores sin destino se conservan como Literaria.

En **Stock Entry** y **Stock Reconciliation** también existe **Librería de destino**, con Literaria, Filosófica y Segundazo. Todos los artículos del documento deben pertenecer a la librería seleccionada. Si hay artículos de varias librerías se rechaza la carga y debe dividirse en documentos separados. Estos movimientos respetan las reglas contables y de existencias nativas de ERPNext.

El catálogo de Celesa no aporta fotos ni condición por ejemplar, así que no se convierte automáticamente en una carga de Segundazo. Para usados se mantiene el alta por ejemplar con sus fotografías y condición.

## Identidad en el inventario

| Librería | ISBN en ERPNext | SKU comercial | Portada |
| --- | --- | --- | --- |
| Literaria | ISBN-13 ecommerce (`custom_commerce_isbn`) | ISBN | Catálogo/PIM |
| Filosófica | ISBN bibliográfico de la librería (`custom_store_isbn`) | `filosofica-<ISBN>` | Catálogo/PIM |
| Segundazo | ISBN del ejemplar usado (`custom_copy_isbn`) | `segundazo-<ejemplar>` | Archivos del ejemplar en inventario |

En todos los casos el artículo tiene **Librería** (`custom_bookstore_id`). El ISBN consulta la ficha común; el SKU identifica el inventario y la variante de su tienda. Por eso Literaria y Filosófica pueden vender el mismo ISBN con existencias, precios y artículos diferentes. Los pedidos de Filosófica se resuelven en ERPNext mediante su SKU propio. No se cambia la identidad de artículos ya integrados.

Las ofertas de Literaria conservan sus identificadores `CELESA-<ISBN>`. Las de Filosófica usan `CELESA-filosofica-<ISBN>` para impedir que una carga o actualización de costos sobrescriba las de otra tienda.

## Activación

1. Actualizar `bookstore_imports` y ejecutar `bookstore_imports.setup.install` en ERPNext. Instala el selector y sus validaciones; conserva los registros anteriores como Literaria.
2. Ejecutar en Medusa `medusa exec ./src/migration-scripts/filosofica-store.ts`. Crea/reutiliza el canal Filosófica, lo enlaza a la ubicación existente y crea una clave publicable exclusiva. No cambia la tienda predeterminada de Literaria.
3. Configurar `FILOSOFICA_SALES_CHANNEL_ID` en el backend y reiniciar. Debe ser diferente de los canales de Literaria y Segundazo.
4. Crear otro servicio del frontend compartido con `storefront.env.example`. Configurar su canal, clave, URL y dominio propios durante la construcción. Añadir el dominio a los orígenes permitidos del backend y activar la derivación del callback compartido de Google descrita abajo.
5. Si se comparte Mercado Pago, configurar `FILOSOFICA_STOREFRONT_URL` con su origen HTTPS. Mantener el retorno común del backend `/hooks/mercadopago/return`, que selecciona la tienda según el canal real de la bolsa. No se decide el destino por una URL enviada por el navegador.
6. Crear una carga con destino Filosófica, analizarla y aplicar los mismos requisitos de costos, disponibilidad y publicación de Literaria. Comprobar que aparece solo en Filosófica.

La bolsa, la recuperación de bolsas y el retorno de pagos se asocian al canal de la tienda. Los clientes y los servicios internos pueden seguir compartiéndose.

## Pruebas

Las pruebas unitarias cubren identidades separadas con ISBN común, destinos inválidos, URLs, marca y retorno de pagos. La prueba nativa `bookstore_imports.bookstores_integration_tests.run` admite únicamente el ERP Docker quality: crea cargas reales para ambas librerías, comprueba idempotencia, costos y ofertas independientes, validación de movimientos y retiro de catálogo acotado a una librería, y revierte sus datos al terminar.

La validación completa del monorepo sigue siendo `make qa-full`; antes de crear un PR debe completarse el gate indicado en `AGENTS.md`. La activación productiva se completó según la sección siguiente.

### Resultado local

Se aprobaron 156 pruebas unitarias del backend, 85 de la tienda y 25 pruebas Python de las reglas de inventario; TypeScript y la compilación de las fuentes Python terminaron sin errores. En el ERPNext real del entorno quality pasaron los siete controles de la prueba nativa: ISBN común con artículos distintos, costos separados, ofertas separadas, reimportación sin duplicados, propiedad de movimientos, retiros de catálogo por librería y revisión vinculada al destino. Los datos de esa prueba se revirtieron.

Estas comprobaciones no equivalen a aprobar la suite completa `make qa-full` ni a validar un cobro externo. El despliegue productivo, su dominio Railway y sus credenciales propias están activos.


## Producción Railway · 20 de octubre de 2026

Tienda: https://filosofica-production.up.railway.app. Servicio `filosofica`, proyecto `libreria`, entorno `production`. Canal exclusivo `sc_01M5EAPGPD1EFER4AEG757H1JQ`, clave publicable propia, conexión al backend compartido y orígenes permitidos configurados. El inventario y el puente ERPNext están actualizados.

En **Celesa Import**, seleccionar **Librería de destino: filosofica** antes de analizar la carga. En movimientos y conciliaciones de existencias seleccionar la misma librería; todos sus artículos deben pertenecer a ella. El catálogo inicial está vacío: no se copiaron las existencias de Literaria.

Se verificaron en producción el selector nativo, identidad por librería con ISBN común, recepción del snapshot, producto en borrador vinculado exclusivamente a Filosófica, rechazo de bolsas de otros canales y destino de Google. Los datos temporales de despliegue se retiraron. Google y Mercado Pago comparten los retornos descritos en la documentación de Segundazo; no se realizó un cobro externo.

Las verificaciones adicionales de esta activación aprobaron 158 pruebas unitarias del backend, 86 de la tienda y ocho de n8n. No equivalen a aprobar `make qa-full`.


## Frontend independiente

La tienda dispone ahora de su propia aplicación en `apps/libreria/frontends/filosofica`. Sus rutas, componentes, estilos, pruebas y Dockerfile evolucionan sin modificar los de Literaria ni los de la otra tienda. Consultar `apps/libreria/FRONTENDS.md`.

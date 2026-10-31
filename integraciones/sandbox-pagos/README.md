# Mercado Pago en Railway: entorno de pruebas

Validado el 12 de octubre de 2026. Medusa 2.15.3 y plugin @literaria/medusa-payment-mercadopago 0.1.3.

Proyecto Railway: libreria-medusa (`6b86d28f-e338-4b4a-bb62-ee8489f183a8`). Entorno aislado: mercadopago-sandbox (`4c97fd1a-bb8e-4757-8f1d-ef6ba4edf36d`). No se modificó el entorno production.

- Tienda: https://mp-sandbox-storefront-mercadopago-sandbox.up.railway.app
- Backend: https://mp-sandbox-backend-mercadopago-sandbox.up.railway.app
- Webhook: https://mp-sandbox-backend-mercadopago-sandbox.up.railway.app/hooks/mercadopago
- Servicios: mp-sandbox-backend, mp-sandbox-storefront y Postgres-4WLa.

## Validación

Compra simulada de 10.000 COP con comprador y vendedor colombianos de prueba y Visa oficial de prueba terminada en 6260. Pago `182764611181`, sesión `payses_01M4RGH76CZB3RZ8G2SNQGT9XM`, carrito `cart_01M4RGH703NHXFH1YNQN757MA6`, pedido `order_01M4RGKCAGTBR6VA5F6F3XP7M7` (#2).

Mercado Pago envió automáticamente el webhook firmado, atendido con HTTP 200 a las 16:54:41 UTC. Medusa registró un único pago capturado de 10.000 COP y un único pedido. La tienda regresó automáticamente a la confirmación y vació la bolsa. Repetir dos veces la notificación firmada devolvió 200 y mantuvo un pedido/un pago. Una notificación sin firma devolvió 400. La consulta de estado exige autenticación del cliente.

La clave de firma debe pertenecer a la aplicación que emite el pago: en este caso TestApp-b354566b (`8357364210832344`) del vendedor de prueba, y no a la aplicación principal Libreria Onix Medusa (`6994148747084812`). No se publican claves en este directorio. El proveedor sigue en modo test y verifica que el vendedor sea una cuenta de prueba.

La devolución parcial de 2.000 COP se intentó desde el módulo de pagos de Medusa y Mercado Pago respondió HTTP 401. No está validada y no se presenta como aprobada.

## Alcance y reproducción

backend/ y storefront/ contienen las fuentes y Dockerfiles del despliegue por CLI. Las variables privadas están configuradas en Railway, fuera de estas fuentes. El backend ejecuta las migraciones antes de iniciar. Usa PostgreSQL independiente y una sola instancia con eventos y bloqueos en memoria; este diseño es para pruebas.

backend/scripts/seed-payment.ts crea otra compra y reutiliza cliente, región y canal. backend/scripts/verify-payment.ts comprueba los registros persistidos; refund-test.ts intenta la devolución parcial. Estos scripts utilizan /tmp/purchase.json dentro del contenedor, que se pierde al reemplazar el despliegue. La versión actual de seed-payment.ts se cargó además por SSH durante la validación; el próximo despliegue debe usar estas fuentes actualizadas.

El acceso /api/sandbox/start existe exclusivamente en la copia de la tienda de pruebas. Está habilitado mediante SANDBOX_LOGIN_ENABLED, exige contraseña de un cliente real de Medusa, comprueba su propiedad sobre la sesión y utiliza cookies seguras. No incorpora credenciales ni evita la autenticación. El catálogo de producción y Google Login no forman parte del entorno aislado.

## Compra con catálogo de producción (12 de octubre de 2026)

Se copiaron por lectura de Store API cinco libros publicados: Las gratitudes (79.430 COP), Pajaritos preñados (93.356 COP), Koljós (93.356 COP), Missitalia (85.548 COP) y ¡Adelante, Cronófobos! (75.203 COP). Se conservaron ISBN, títulos, descripción, portadas, metadatos bibliográficos y precios COP. Cada copia conserva sandbox_source_product_id; se eliminó la referencia al inventario de producción. Las variantes de sandbox no controlan inventario y permiten compra sin afectar existencias ni ERPNext. No se copió información de clientes ni pedidos de producción.

La tienda muestra los cinco títulos en /coleccion/todos. Se creó un carrito de Medusa con variantes reales de Las gratitudes y Pajaritos preñados (una unidad cada uno), con envío manual simulado de 12.000 COP. Total: 184.786 COP, IVA cero. La bolsa mostró los títulos, ISBN y precios correctos.

Pago simulado aprobado: 183788594700. Webhook automático de Mercado Pago: HTTP 200, 12:01:10 America/Bogota. Pedido #3: order_01M4RGZ8PMY1HGRH8VH0MZNBFR. Carrito: cart_01M4RGY9VPR5X93ZKNCZB4DWFY. Sesión: payses_01M4RGYAGYTRY9B92Z18CV1225. Verificación persistida: un pedido, un pago capturado, total 184.786 COP; dos líneas de libros y envío de 12.000 COP. Retorno automático a la confirmación y bolsa vacía. No hubo movimiento de dinero real.

scripts/copy-production-books.ts importa el archivo /tmp/production-books.json, reutiliza catálogo y configuración de envío existentes, y crea una compra con las dos primeras variantes. El archivo fuente se obtiene de producción por lectura. El script utiliza los campos completos de artículos y envío para calcular el total de Medusa antes de crear la sesión; consultar únicamente title/unit_price produce un total incompleto. Estos scripts actualizados se cargaron por SSH; están disponibles localmente para el próximo despliegue.

## Prueba integrada con cliente Medusa

El acceso /api/sandbox/start admite inicio de sesión sin sesión de pago: autentica emailpass y verifica /store/customers/me, conserva la sesión segura y redirige a Mi cuenta. La sesión de pago es opcional para repetir una compra existente. Esta variante está limitada al entorno de pruebas.

Se cerró la sesión previa y se inició sesión con mp-sandbox@example.com. Desde el navegador se abrió el catálogo, se añadió Koljós desde la ficha del producto y se recorrieron bolsa, dirección, envío, selección de Mercado Pago y revisión. El checkout creó la preferencia y la sesión sin usar los scripts de preparación. Pago simulado 182770227635, total 105.356 COP (93.356 del libro + 12.000 de envío). Webhook automático HTTP 200 a las 12:44:24 America/Bogota. Pedido #4 order_01M4RKEDXZXEAPZESHN269BV06, carrito cart_01M4RKCCFGK4PSJ5CVWKB4ACY8, sesión payses_01M4RKDVK7JMS5M2JMBTHJADB4. Un pedido, un pago capturado. La lectura de Medusa confirmó que customer_id del pedido coincide con el cliente autenticado.

Se detectó que el historial y la navegación podían conservar datos de caché anteriores al webhook. La copia de la tienda de pruebas ahora invalida las etiquetas carts, orders y customer al recibir la confirmación de un pedido del usuario; además, el retorno carga completamente la página de confirmación para descartar rutas prefetched anteriores. Los cambios no se desplegaron en producción.

Verificación final de la corrección: despliegue storefront ab421eb9-a725-430a-bb0e-2ba32a4de948 SUCCESS. Se volvió a abrir la sesión confirmada desde el navegador y el retorno llevó al pedido #4. Mi cuenta > Pedidos mostró #4 confirmado por 105.356 COP; su detalle mostró una unidad de Koljós por 93.356 COP y la bolsa permaneció en cero artículos. Evidencia: mercadopago-integrado-usuario-pedidos.png en la raíz del workspace. Comprobación TypeScript y build Next.js aprobados.

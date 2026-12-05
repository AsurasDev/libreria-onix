# 0002. Un backend Medusa por tienda

- Status: proposed
- Date: 2026-11-26
- Issue: sin issue; plan aprobado por @AsurasDev en sesión

## Problem and constraints

Un solo servicio `backend` (Medusa v2, `apps/libreria/backend`, con un Postgres y un Redis) sirve a Literaria, Filosófica y Segundazo, que se separan por canal de venta:

- **Literaria:** es el `default_sales_channel_id` del Store.
- **Filosófica y Segundazo:** se configuran con `FILOSOFICA_/SEGUNDAZO_SALES_CHANNEL_ID`, `*_STOREFRONT_URL`, la metadata `bookstore_id` y un esquema de SKU propio.

Problemas:

- Una caída o un despliegue roto del backend tumba las tres tiendas a la vez. Desde que el backend despliega desde `develop`, cualquier push que lo rompa lo hace.
- Los datos de las tres tiendas comparten base de datos, y cada decisión por tienda depende de variables de entorno repartidas por el código.

Restricciones:

- El merge a `develop` despliega el backend actual. El cambio debe ser *expand and contract*: sin configuración nueva, el comportamiento es exactamente el de hoy.
- Revertir código no revierte datos.
- Los agentes no tocan Railway ni producción.

## Options considered

1. **Mantener un backend compartido.** No cuesta nada. El radio de impacto sigue siendo las tres tiendas y la lógica por canal sigue creciendo.
2. **Un backend por tienda con una base de datos compartida.** Aísla los procesos pero no los datos. Las migraciones y los seeds de un backend afectan a los otros, y Medusa supone un único Store por base.
3. **Un backend por tienda con el mismo código y con base de datos y Redis propios.** Aísla procesos, datos y despliegues. Cuesta más servicios en Railway y exige migrar los datos actuales de Filosófica y Segundazo.

## Decision

Opción 3. Todos los backends despliegan el mismo código y cada uno elige su tienda con variables:

| Variable | Valores | Efecto |
|---|---|---|
| `BOOKSTORE_ID` | `literaria`, `filosofica`, `segundazo-libros`; los mismos ids que `NEXT_PUBLIC_BOOKSTORE_ID` y la metadata `bookstore_id` | Activa el modo tienda única. Un valor desconocido es un error. |
| `STOREFRONT_URL` | origen HTTPS del storefront | Retorno de MercadoPago, origen y lista permitida de `bookstore-auth` y enlaces de los correos. |

`src/lib/bookstore.ts` es el único módulo que conoce el modo:

- **Sin `BOOKSTORE_ID` (modo compartido, el actual):** todo sigue como hoy.
- **Con `BOOKSTORE_ID`:**
  - la tienda vende solo en el canal por defecto de su Store;
  - `FILOSOFICA_/SEGUNDAZO_*` y `LITERARIA_STOREFRONT_URL` dejan de leerse;
  - lo que pertenece a otra tienda se rechaza:
    - los snapshots de ERPNext responden `409 bookstore_mismatch`;
    - la reconciliación de inventario se niega a publicar libros ajenos, y el job periódico los ignora;
  - los scripts de migración no crean canales de otras tiendas;
  - los textos de interfaz de Literaria no se siembran en los demás backends.

Integraciones:

- **ERPNext** (`apps/inventario/scripts/commerce_bridge.py`):
  - lee las variables opcionales `MEDUSA_BASE_URL_<LITERARIA|FILOSOFICA|SEGUNDAZO>` y `MEDUSA_ADMIN_EMAIL_<TIENDA>`/`MEDUSA_ADMIN_PASSWORD_<TIENDA>`;
  - abre una sesión por backend distinto, trae los pedidos de cada uno y envía cada Item al backend de su `custom_bookstore_id`;
  - sin esas variables, todas las tiendas usan `MEDUSA_BASE_URL`, como hoy.
- **n8n:** el flujo 03 (Segundazo) llama a `$env.MEDUSA_BASE_URL`/admin/erpnext/snapshot. En el corte basta con apuntar esa variable al backend de Segundazo. No cambia el código.
- **Monitorización:**
  - la etiqueta `service` sale de `OTEL_SERVICE_NAME` (por ejemplo, `medusa-filosofica`);
  - `StoreTelemetryMissing` alerta por servicio, incluido cualquier servicio visto en las últimas 6 h que deje de enviar datos;
  - los targets blackbox nuevos se añaden con los dominios, en la fase 2.

El mismo PR añade `GET /store/ui-texts`, que devuelve solo `store.metadata.ui_texts`. Sustituye a `GET /store?fields=+metadata`, que no existe en Medusa v2 y causaba el `Store API 404` de la tienda.

## Staged plan

1. **Expand (este ADR, PR a `develop`):** el código de los dos modos, sin cambiar nada en Railway. El backend actual sigue en modo compartido.
2. **Infraestructura** (una persona, con confirmación en cada paso):
   - `Postgres` y `Redis` para Filosófica y Segundazo;
   - servicios `backend-filosofica` y `backend-segundazo` desde `AsurasDev/libreria-onix@develop`, raíz `apps/libreria/backend`, con `BOOKSTORE_ID`, `STOREFRONT_URL`, `OTEL_SERVICE_NAME`, su propio `GOOGLE_CALLBACK_URL` y sus `MERCADOPAGO_*_URL`;
   - bootstrap de cada base según [el runbook](../runbooks/production.md#backend-por-tienda).
3. **Datos:** un script de un solo uso, en un PR propio, copia desde el backend actual, filtrando por `sales_channel_id` y conservando los ids:
   - clientes;
   - identidades de Google;
   - wishlists;
   - pedidos.

   El catálogo se reconstruye con la sincronización de ERPNext y Akeneo, que es la fuente de verdad.
4. **Corte por tienda:**
   - en el storefront, `NEXT_PUBLIC_MEDUSA_BACKEND_URL` y la clave publicable nueva (son de build, así que hay que redesplegar);
   - los callbacks de Google y las URL de MercadoPago;
   - `MEDUSA_BASE_URL_<TIENDA>` en ERPNext y `MEDUSA_BASE_URL` en n8n;
   - el webhook de Akeneo hacia cada backend;
   - los targets de monitorización.
5. **Contract:**
   - el backend actual pasa a `BOOKSTORE_ID=literaria`;
   - tras observarlo, se borran de su base los datos de los otros canales;
   - un PR final elimina el modo compartido y las variables `FILOSOFICA_/SEGUNDAZO_*`.

## Data and compatibility

- Sin `BOOKSTORE_ID`, todas las pruebas existentes pasan sin cambios. El merge no altera el backend en producción.
- No hay migraciones de esquema nuevas. Las reservas de ERPNext siguen ligadas a `custom_medusa_order_id`, y los ids de Medusa son únicos entre bases.
- Mientras exista el modo compartido, el backend actual conserva los datos de Filosófica y Segundazo. El job periódico de un backend dedicado ignora el inventario ajeno que quede tras la migración, así que esos restos no bloquean la reconciliación.
- **Rollback:**
  - antes del corte de una tienda, basta con no apuntar nada al backend nuevo;
  - después del corte, volver a apuntar el storefront y las integraciones al backend compartido. Los pedidos creados mientras tanto en el backend nuevo no vuelven solos y hay que migrarlos.

## Verification and exit

- **Fase 1:**
  - pruebas unitarias del backend en los dos modos;
  - unittest del puente de ERPNext con una y con varias URL;
  - `promtool test rules` de la alerta por servicio;
  - `make verify-quick`, `make qa-pr-check`.
- **Tras cada corte:**
  - `make verify-smoke` contra el backend y su tienda;
  - la tienda sin `Store API 404` en los logs;
  - `store_process_uptime_seconds{service="medusa-<tienda>"}` presente y sin `StoreTelemetryMissing`;
  - un pedido de prueba sin cobro real, solo en un entorno que no sea producción.
- **Criterio para retirar el modo compartido:** las tres tiendas atienden desde su backend dedicado durante al menos una semana sin incidentes atribuibles al corte, y la base del backend de Literaria ya no tiene datos de otros canales.

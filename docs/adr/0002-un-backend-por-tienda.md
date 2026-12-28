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
3. **Un backend por tienda con el mismo código y con base de datos y Redis propios.** Aísla procesos, datos y despliegues. Requiere más servicios en Railway y conciliar las operaciones anteriores al abrir cada tienda.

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

## Integraciones compartidas

Directus, Akeneo, ERPNext y n8n siguen compartidos. Los [flujos versionados](../../apps/integraciones/n8n/README.md#traslado-progresivo-a-tres-medusa) resuelven los destinos de cada tienda. El flujo 03 atiende los ejemplares usados, el 06 entrega eventos de Akeneo una vez por instancia activa y el 07 gestiona el inventario y la consulta de pedidos anteriores. ERPNext y n8n deben coincidir en la lista de tiendas trasladadas y los orígenes esperados.

El canal de una tienda en el servidor anterior y su canal predeterminado en la instancia nueva tienen identificadores distintos. También cambian las ubicaciones. La relación estable es la tienda junto con el SKU. Un ejemplar usado conserva su identidad propia aunque comparta ISBN.

## Despliegue por etapas

1. Conservar el modo compartido en el origen. Crear un proyecto de Railway por tienda con frontend, Medusa, PostgreSQL y Redis propios. Publicar las versiones de Medusa tienda por tienda según el [mapa de servicios](../system-map.md#proyectos-independientes).
2. Comenzar con bases limpias, sin trasladar cuentas, identidades, listas de deseos, carritos, pedidos ni pagos. Reconstruir los catálogos con el inventario de ERPNext y los datos de Directus y Akeneo. Repetir la carga y cotejar identificadores, precios COP, disponibilidad, reservas, rutas y borradores. No consumir los avisos ni el cursor del origen durante la preparación.
3. Cambiar en orden Filosófica, Segundazo y Literaria. Aplicar el [procedimiento por canal](../runbooks/production.md#pausar-las-compras-en-el-medusa-compartido). Mantener el origen para las tiendas aún pendientes y para las operaciones anteriores.
4. Tras validar las tres tiendas, desvincular las compilaciones antiguas antes de retirar las copias de código del monorepo por PR. Conservar las pruebas conjuntas, referencias visuales, historial y base original. La retirada del servicio compartido requiere además conciliar todos los pedidos, pagos, notificaciones y reservas que dependen de él.

## Datos y recuperación

Conservar los dos destinos durante el cambio. Antes de la primera operación nueva, comprobar precios y saldos para volver al anterior. Si ya hay actividad en el nuevo, primero pausar las ventas y conciliar ambos lados. Revertir una versión no revierte los datos.

## Verificación

- Ejecutar los controles locales y el ensayo conjunto con las revisiones exactas. Los ensayos de compra usan entornos de prueba.
- Antes de abrir ventas, verificar los retornos registrados con Google y MercadoPago, los orígenes permitidos, cookies, alertas, métricas, ubicaciones y saldo disponible tras reservas. Conservar las notificaciones de sesiones anteriores en el servidor original.
- Por tienda, exigir salud y versión de ambos servicios, portada, ficha propia, aislamiento de canal, precio, disponibilidad, latencia y actualización de inventario. Para Segundazo comprobar también fotos, condición y separación por ejemplar. No inventar existencias si no hay ejemplares.
- Comprobar que no aparezcan errores de Store API en los registros, que se reciba la métrica `store_process_uptime_seconds` por servicio y que no esté activa `StoreTelemetryMissing`. Validar las reglas con `promtool test rules` al modificarlas.
- Comprobar el ciclo completo de inventario y distinguir la aceptación de un evento de Akeneo de su aplicación efectiva por ISBN. Ante una comprobación fallida o incompleta, detener el avance a la siguiente tienda.

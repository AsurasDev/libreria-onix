# Runbook de producción (Railway)

Los agentes nunca despliegan, revierten ni cambian la configuración de producción. Estos pasos son para las personas responsables (@AsurasDev).

Proyecto Railway `6b86d28f-e338-4b4a-bb62-ee8489f183a8`, entorno `production`. El mapa de servicios, carpetas y Dockerfiles está en [docs/railway-componentes.json](../railway-componentes.json).

## Servicios y comprobación posterior al despliegue

| Servicio | Fuente | `/health` | `/version` |
|---|---|---|---|
| Medusa por tienda | `backend/Dockerfile` en libreria-backend | nativo de Medusa | revisión de la rama de la tienda |
| Next.js por tienda | `frontends/<tienda>/Dockerfile` en libreria-frontends | ruta de aplicación | revisión de `develop` |
| Entradas de dominio | `edge/Dockerfile` en libreria-frontends | comprueba el frontend de destino | revisión de la entrada |
| Medusa histórico | despliegue conservado en el proyecto compartido | nativo de Medusa | revisión histórica |
| ERPNext, Akeneo, Directus, n8n | proyecto compartido | según servicio | según servicio |

`/version` devuelve solo `RAILWAY_GIT_COMMIT_SHA` y `RAILWAY_ENVIRONMENT_NAME`.

### Healthchecks de Railway

Railway llama al healthcheck solo durante el despliegue: si la versión nueva no responde 200 a tiempo, el despliegue falla y sigue atendiendo la anterior. No vigila el servicio después; eso lo hacen el smoke y la monitorización.

| Servicio | `healthcheckPath` | Origen |
|---|---|---|
| Frontends y entradas de dominio | `/`, timeout 300 s | configuración de cada servicio |
| `backend` | configurado en el panel de Railway | no versionado |
| `onix-sync` | `/health` | `apps/catalogo-libros/railway.json` |
| `n8n` | `/healthz`, timeout 120 s | `apps/integraciones/n8n/railway.json` |
| `ERPNext` | `/api/method/ping`, timeout 600 s | `apps/inventario/railway.json` |

**Decisión (2026-11-06):** las tiendas mantienen `/` y no pasan a `/health`. Renderizar la portada comprueba que la tienda arranca, conecta con el backend y tiene bien su configuración (por ejemplo, la clave publicable de Medusa); `/health` solo comprobaría que el proceso de Next.js está vivo. A cambio, con el backend caído no se pueden desplegar las tiendas: primero se recupera el backend. `/health` y `/version` quedan para el smoke posterior al despliegue.

## Flujo de publicación

1. Valida localmente la cabecera con `make qa-pr-check` y abre el PR en borrador con `make pr`. Marca el PR como listo después de comprobar el SHA validado y las aprobaciones aplicables. [Instrucciones del repositorio](../../AGENTS.md).
2. La automatización local usa la cuenta de GitHub enlazada a Railway para fusionar los PR internos listos hacia `main` o `develop` sobre la cabecera exacta, sin requerir checks remotos. Railway construye por servicio según la rama vinculada en la configuración de cada entorno. Consulta el despliegue del servicio y su SHA para confirmar qué versión llegó al entorno.
3. El healthcheck de Railway debe pasar antes de cambiar el tráfico; si falla, sigue activo el despliegue anterior.
4. Tras un despliegue de `main` o `develop`, ejecuta el smoke manual con la URL y el SHA desplegado cuando necesites comprobar `/health` y `/version`. Railway publica los eventos de `libreria-medusa / production` con el SHA como referencia, así que ese entorno también usa el smoke manual.
5. En otros entornos y ramas, el smoke automático sigue disponible para los entornos incluidos en la variable de repositorio `SMOKE_ENVIRONMENTS`. El resumen indica el resultado por servicio web.
6. La persona observa errores, latencia y el monitor sintético (`store_synthetic_success`) durante la ventana acordada.

Comprobación manual de una tienda:

```bash
make verify-smoke BASE_URL=https://<dominio-de-la-tienda> EXPECTED_COMMIT=<sha>
```

## Backend por tienda

Cada canal activo tiene su propio Medusa y su rama de publicación. El Medusa histórico mantiene los pedidos, reservas y retornos anteriores. [ADR 0002](../adr/0002-un-backend-por-tienda.md)

| Variable | Dónde | Uso |
|---|---|---|
| `BOOKSTORE_ID` | backend dedicado | `literaria`, `filosofica` o `segundazo-libros`. Activa el modo tienda única. Otro valor no impide arrancar, pero hace fallar cada ruta, job o script que consulta la tienda. |
| `STOREFRONT_URL` | backend dedicado | Origen HTTPS de su tienda: retorno de MercadoPago, `bookstore-auth` y enlaces de correo. |
| `OTEL_SERVICE_NAME` | backend dedicado | Etiqueta `service` de la telemetría, por ejemplo `medusa-filosofica`. |
| `MEDUSA_SPLIT_STORES` | ERPNext y n8n | Lista acumulativa idéntica en ambos servicios. Omitir antes del primer cambio. |
| `MEDUSA_BASE_URL` | ERPNext y n8n | Origen compartido para las tiendas pendientes y las operaciones anteriores. |
| `MEDUSA_BASE_URL_<TIENDA>` | ERPNext | Origen HTTPS esperado por tienda trasladada. El intercambio pasa por n8n. |
| `CATALOG_PREPARATION=true` | Medusa dedicado | Mantiene cerradas las escrituras de clientes durante la carga. Mantener también los pagos desactivados. |

Usar las [variables por destino de los flujos 03, 06 y 07](../../apps/integraciones/n8n/README.md#traslado-progresivo-a-tres-medusa). En modo separado, n8n necesita una clave administrativa propia por destino y un token de ingestión distinto para cada buzón. Conservar el acceso a los pedidos anteriores hasta conciliarlos.

**Bootstrap de una base nueva** (lo hace una persona; nunca contra la base del backend compartido):

1. Crear el Postgres y el Redis propios y el servicio desde `AsurasDev/libreria-backend`, rama `release/<tienda>`, raíz `/backend`, con `BOOKSTORE_ID`, `STOREFRONT_URL`, `OTEL_SERVICE_NAME`, su `GOOGLE_CALLBACK_URL` y sus `MERCADOPAGO_*_URL`.
2. `npx medusa db:migrate`. También ejecuta `src/migration-scripts`:
   - `initial-data-seed` y `colombia-only-commerce` dejan el Store, la región y `warehouse-co`;
   - con `BOOKSTORE_ID`, `filosofica-store` y `segundazo-store` no crean canales;
   - `store-ui-texts-seed` solo siembra textos en el backend de Literaria.

   Revisa el log. Si un script falló, por ejemplo porque aún no existía `warehouse-co`, vuelve a ejecutarlo con `npx medusa exec ./src/migration-scripts/<script>.ts`.
3. Comprobar que la clave publicable está ligada al canal por defecto del Store, en Administración > Ajustes > Claves API, y llevar su token a la tienda (`NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`, variable de build).
4. Smoke: `make verify-smoke BASE_URL=<backend>` y `GET /store/ui-texts` con la clave publicable.

Los pasos de migración de datos, corte y contract están en el ADR.

### Pausar las compras en el Medusa compartido

Antes de mover una tienda, verificar en la base original el ID de su canal y añadirlo a `CLOSED_CHECKOUT_SALES_CHANNEL_IDS` del backend compartido. Conservar los canales ya cerrados. Usar identificadores completos separados por comas, por ejemplo `sc_10,sc_20`. Sin la variable o con una cadena vacía no se pausa ningún canal. Una lista mal formada pausa todos los canales. Verificar los ID contra la base antes de aplicar los cambios y esperar la retirada de las réplicas anteriores.

El bloqueo usa el canal de la bolsa guardada, incluso para pestañas abiertas. Afecta a la creación de grupos y sesiones de pago y a la finalización de bolsas. No cancela sesiones, pedidos ni pagos anteriores y conserva las notificaciones. Contabilizar también las solicitudes que ya estaban en curso. Con la lista activa, las bolsas sin canal quedan bloqueadas.

Antes de reabrir, conciliar pedidos, pagos y reservas de ambos destinos y verificar saldos y precios. Mantener un único destino de venta habilitado por tienda. Para volver al anterior, pausar primero el nuevo y retirar únicamente el ID correspondiente de la lista anterior. Conservar ambas bases.

### Cambiar una tienda

1. Confirmar fin del ciclo en curso, pausar el proceso de comercio y conciliar los pedidos, pagos y reservas del canal cerrado. Descontar cualquier unidad comprometida. Conservar las notificaciones de sesiones anteriores en el origen.
2. Verificar que la revisión del Medusa dedicado admite `STOREFRONT_READ_ONLY`. Activar `STOREFRONT_READ_ONLY=true` antes de desactivar `CATALOG_PREPARATION` para admitir actualizaciones en vivo mientras las ventas permanecen cerradas. Configurar los destinos y ubicaciones. En n8n y ERPNext avanzar de `filosofica` a `filosofica,segundazo-libros` y finalmente a `filosofica,segundazo-libros,literaria`. Seguir las comprobaciones de los flujos antes de reiniciar un único proceso de comercio. Verificar el ciclo completo y el inventario por SKU.
3. Preparar el frontend con el canal, clave publicable y URL del Medusa correspondiente. Comprobar el dominio público, permisos de origen, cookies, retorno de Google y retorno y notificaciones de MercadoPago. Validar con proveedores de prueba fuera de producción. Retirar la pausa de lectura únicamente en el destino verificado y mantener la pausa del canal original.
4. Ejecutar `make verify-smoke BASE_URL=<url> EXPECTED_COMMIT=<sha>` por servicio con su propia revisión. Comprobar ficha, precio, inventario, aislamiento, tiempos y alertas. Si falta evidencia, detenerse antes de la siguiente tienda. Guardar el resultado sin credenciales.

## Entornos de PR

Si se activan entornos de PR en Railway, cada uno usa **sus propios datos**: bases nuevas con datos ficticios, nunca copia de producción ni credenciales productivas. Sin stock ficticio ni compras reales en producción.

## Migraciones: expand and contract

Medusa (`wishlist`, `search-insights`, `currency-equivalence`), el esquema ONIX de `apps/catalogo-libros/schema/migrations` y ERPNext siguen estos pasos:

1. **Expand**: tablas, columnas o índices nuevos compatibles hacia atrás (nullable o con default). El código antiguo y el nuevo funcionan.
2. **Migrate**: código que escribe ambas formas o rellena en lotes pequeños.
3. **Switch**: leer la forma nueva, detrás de un flag si afecta a clientes.
4. **Contract**: en una publicación posterior, tras observar, eliminar la forma antigua.

Nunca combines un paso destructivo con el cambio de código que lo necesita. Revertir un despliegue revierte código, **no datos**.

## Incidentes

### HTTP 503 del flujo 07

Correlaciona el código HTTP del webhook de n8n con el de `/admin/erpnext/snapshot` en el Medusa de destino. Ante un timeout de catálogos, comprueba la conectividad HTTPS autenticada con Directus y Akeneo desde ese Medusa. Revisa la progresión confirmada del ciclo ERPNext y el resultado de pedidos. El proceso retoma el último tramo confirmado. Mantén una sola instancia del proceso comercial y conserva su cursor durante la recuperación. Registra por tramo el número de respuestas y la latencia antes de cerrar el incidente.


1. **Mitigar**: desactivar el flag o volver al despliegue anterior en Railway (Deployments → despliegue anterior → Rollback). Los datos no se revierten.
2. **Confirmar**: `make verify-smoke BASE_URL=<url> EXPECTED_COMMIT=<sha revertido>`.
3. **Registrar**: abrir o actualizar la issue de incidente si falla el smoke manual. El smoke automático abre la issue en los entornos de producción donde está habilitado.
4. **Causa**: corregir por el flujo normal (`plan-work` → `implement` → `verify` → `deliver`).
5. **Prevenir**: añadir una prueba que falle sin la corrección.

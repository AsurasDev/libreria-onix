# Operación

## Puesta en marcha desde cero

El orden importa: cada etapa depende de que la anterior exista.

### 1 · Directus

Plantilla oficial de Railway (Directus + PostGIS + Redis). Después:

```bash
cd onix-directus
npm ci
npm run --silent snapshot | railway ssh --service Directus -- \
  sh -lc 'umask 077; tee /tmp/onix-schema.json >/dev/null'
railway ssh --service Directus -- npx directus schema apply --yes \
  --ignoreRules directus_activity,directus_oauth_clients,directus_oauth_codes,directus_oauth_consents,directus_oauth_tokens,directus_revisions,directus_sessions \
  /tmp/onix-schema.json
```

El primer acceso a `/admin` pide crear el propietario. No hay credencial en el
repositorio.

### 2 · Akeneo

Fork desplegado con su MySQL y su Elasticsearch. Crear el usuario y el cliente de API
dentro del contenedor:

```bash
php bin/console pim:user:create onix_sync '<clave>' onix@example.com ONIX Sync es_ES --admin -n
php bin/console pim:oauth-server:create-client "onix-sync"
```

Guardar `client_id` y `secret` como variables del servicio `onix-sync`.

### 3 · Estructura de Akeneo

```bash
cd onix-directus
npm run sync:akeneo:structure
```

Crea canal, locales, grupos, 30 atributos, ~10.611 opciones, 9 tipos de asociación y la
familia `libro`. Empieza con una validación en seco de todos los códigos. Tarda unos diez
minutos y es idempotente.

### 4 · onix-sync

Servicio Railway desde el repo `catalogo-libros`. Variables: las de Akeneo,
`DIRECTUS_DATABASE_URL` (referenciando `${{PostGIS.DATABASE_URL}}`) y `SYNC_SECRET`.

### 5 · n8n

Servicio desde el repo `apps/integraciones/n8n`, con volumen persistente. Variables según
`variables.example.env`. El arranque seguro importa y activa únicamente el flujo 01;
el flujo 02 queda retirado. Después se ejecuta
`npm run provision:n8n-webhook` en `catalogo-libros` para instalar el Event Hook
`items.create/items.update` que llama a n8n.

### 6 · Medusa

Configura `AKENEO_BASE_URL` para que Medusa pueda leer Akeneo. El contrato de firma
del emisor personalizado sigue usando `AKENEO_WEBHOOK_SECRET`. n8n valida la
firma de la suscripción nativa con `AKENEO_NATIVE_WEBHOOK_SECRET` y se autentica
ante la API de Medusa con `AKENEO_MEDUSA_INGEST_TOKEN`.

## Verificación end-to-end

```bash
# 1. cargar o actualizar los cinco libros de ejemplo; Directus emite el webhook
cd onix-directus
npm run bootstrap

# 2. verificar en n8n que 01 · ONIX (Directus) → Akeneo terminó correctamente

# 3. comprobar que llegaron a Akeneo
curl -s -H "Authorization: Bearer $TOKEN" \
  "$AKENEO/api/rest/v1/products?limit=10&with_count=true" | python3 -m json.tool | head

# 4. ingresar inventario SKU=ISBN en Medusa; su workflow nativo reconcilia el producto

# 5. comprobar en Medusa
curl -s "$MEDUSA/admin/products?limit=5" -H "Authorization: Bearer $MTOK"
```

## Verificación del modelo

```bash
cd onix-directus
npm test                      # 22 pruebas del esquema y las listas

railway ssh --service PostGIS -- sh -lc 'psql "$DATABASE_URL"' < schema/verify.sql
railway ssh --service PostGIS -- sh -lc 'psql "$DATABASE_URL"' < schema/verify-codelists.sql
railway ssh --service PostGIS -- sh -lc 'psql "$DATABASE_URL"' < schema/verify-thema.sql
```

Comprueban el recuento de colecciones y relaciones, que no haya columnas JSON, que todo
desplegable tenga opciones, que ninguna etiqueta anteponga el código a la descripción,
las condiciones dependientes, y que no quede rastro del esquema `onix_legacy`.

## Cuando algo falla

**El flujo 01 se detiene con error.** Mira la ejecución en n8n y el resultado de
`onix-sync`. El HTTP 202 confirma que se encoló el evento. La ejecución asíncrona
puede fallar después, por lo que se comprueba el resultado en `onix-sync` y por
identificador exacto en Akeneo.

**Directus guarda muchas relaciones a la vez.** Cada escritura genera un webhook.
`onix-sync` serializa las llamadas y fusiona las que llegan mientras hay una pasada en
curso. Con la cola Thema activada, las altas y ediciones de materias se registran
en PostgreSQL antes del HTTP 202. Una vez libre el sincronizador, atiende los ISBN
pendientes de Thema antes del siguiente barrido general.

**Akeneo rechaza un valor en silencio.** No falla la llamada: descarta el valor y sigue.
Por eso conviene comparar recuentos entre los dos sistemas y no fiarse del código de
respuesta.

### Activar la cola Thema

1. Con la versión que incluye la cola desplegada, la persona operadora ejecuta
   `node scripts/provision-thema-sync-queue.mjs` desde el servicio onix-sync.
   La creación aditiva de la tabla se puede repetir. Comprueba `thema_sync.ready`
   igual a `true` en el `/health` de ese servicio.
2. Habilita `ONIX_DURABLE_THEMA=true` en n8n cuando no haya un lote de clasificación
   en curso. En el flujo 01, un evento de materias va al mismo endpoint asíncrono
   con los UUID afectados. `thema_sync` muestra los pendientes por ISBN y si hay
   un barrido completo pendiente.
3. Confirma el campo `onix_thema` por ISBN en Akeneo y, tras la conciliación
   de Medusa, coteja `metadata.subjects` con esos mismos códigos. Para recuperar
   ISBN aceptados antes de activar la cola, la persona operadora usa
   `npm run sync:akeneo:products -- --isbn=<lista explícita>` con las materias ya
   guardadas en Directus.

### Activar la suscripción de Akeneo a Medusa a través de n8n

El agente `integraciones` puede configurar y activar `medusathema` en
producción dentro del alcance de [AGENTS.md](../AGENTS.md#restricciones).
El aprovisionamiento de la bandeja corresponde a la persona operadora.
Si la conexión ya estaba activa con la firma validada en Medusa, pausa la
suscripción antes del cambio y prueba de nuevo tras actualizar n8n y Medusa.
Cada versión nueva requiere que el otro servicio esté preparado para usar el
token de la integración.

1. Con el backend nuevo sano, ejecuta
   `npx medusa exec ./src/scripts/provision-akeneo-product-update-inbox.js` desde
   `/server` en el servicio Medusa.
   El comando crea la bandeja PostgreSQL de forma aditiva y se puede repetir.
2. Genera un token aleatorio exclusivo de esta integración y guarda el mismo
   valor como `AKENEO_MEDUSA_INGEST_TOKEN` en Medusa y en n8n. En n8n,
   configura `MEDUSA_BASE_URL` con la URL del backend y activa
   `AKENEO_MEDUSA_WORKFLOW_ENABLED=true`. El arranque seguro publica **06 ·
   Eventos de Akeneo a Medusa** y registra `POST /webhook/akeneo-medusa-events-v1`.
3. En Akeneo Connect, usa la conexión dedicada **Medusa Thema**, de tipo
   **Destino**, con un usuario separado de lectura. En **Subscripciones a
   eventos**, guarda la URL de n8n con la ruta `/webhook/akeneo-medusa-events-v1`.
   Deja apagadas la activación y la opción **Use UUID**. Transfiere la clave de
   firma de la suscripción a `AKENEO_NATIVE_WEBHOOK_SECRET` en n8n por
   `stdin`, conforme al alcance de producción de `integraciones`. Aplica los
   cambios de variables y comprueba la salud de ambos servicios.
4. Pulsa **Prueba** en Akeneo. n8n verifica la firma del cuerpo vacío y llama a
   la API de Medusa con el token dedicado. Habilita la suscripción tras comprobar
   que recibe HTTP 200.
5. Con un ISBN ya publicado, comprueba por separado el cambio de `onix_thema` en
   Akeneo, la entrega por el flujo 06 y el resultado aplicado por ISBN en los
   registros de Medusa. Coteja los códigos en `metadata.subjects` y en el bloque
   **Temas** de la ficha. Verifica
   ese recorrido antes de que la conciliación periódica actualice el libro.
   HTTP 202 confirma que Medusa guardó el evento en su bandeja. La aplicación
   se confirma con el registro del ISBN y la relectura del producto. La
   conciliación periódica sigue cubriendo los avisos que Akeneo no entrega.
   Tras validar la entrega, retira `AKENEO_NATIVE_WEBHOOK_SECRET` del servicio
   Medusa si quedó configurada allí durante la versión anterior.

### Enviar precios e inventario de ERPNext a Medusa por n8n

La persona operadora publica el **flujo 07** y después activa el envío por
librería. Los pedidos, reservas y despachos siguen a cargo del recorrido
actual del puente.

1. En n8n, configura `N8N_ERP_INVENTORY_WEBHOOK_TOKEN` con un token exclusivo
   de ERPNext. Configura los backends en `ERP_INVENTORY_MEDUSA_LITERARIA_URL`
   y `ERP_INVENTORY_MEDUSA_FILOSOFICA_URL`, y sus respectivas credenciales
   `ERP_INVENTORY_MEDUSA_LITERARIA_API_KEY` y
   `ERP_INVENTORY_MEDUSA_FILOSOFICA_API_KEY`. Establece
   `ERP_INVENTORY_WORKFLOW_ENABLED=true`. Confirma la publicación del flujo 07
   y la ausencia de variables pendientes en su registro de arranque.
2. En ERPNext, configura el mismo `N8N_ERP_INVENTORY_WEBHOOK_TOKEN` y la URL
   completa en `N8N_ERP_INVENTORY_WEBHOOK_URL` con la ruta
   `/webhook/erpnext-book-inventory-v1`. Para cada librería, la URL configurada
   en n8n debe apuntar a la misma instancia de Medusa que ERPNext consulta
   mediante `MEDUSA_BASE_URL_LITERARIA`, `MEDUSA_BASE_URL_FILOSOFICA` o la
   variable compartida `MEDUSA_BASE_URL`. ERPNext obtiene de esa instancia
   los identificadores de ubicación que envía con las existencias.
3. Selecciona una librería en `ERP_INVENTORY_RELAY_STORES` y comprueba en el
   ciclo habitual el precio y la cantidad exactos de un artículo en Medusa.
   En Literaria, comprueba también el saldo local cuando el artículo tenga
   inventario local aprobado. ERPNext avanza después de recibir el resultado
   de Medusa para el snapshot general y, cuando aplica, el local.
4. Para activar ambas librerías, usa
   `ERP_INVENTORY_RELAY_STORES=literaria,filosofica`. Para revertir una
   librería, quítala de la lista en ERPNext y comprueba que el ciclo retome
   el último artículo pendiente. Desactiva el flujo 07 cuando la lista esté
   vacía. Si un envío falla, ERPNext conserva el punto de reintento y aplaza
   los artículos que siguen en el ciclo.

### Retomar los lotes de Filosófica de #121 y #122

1. Abre `CELESA-IMP-00018` (Abada) y `CELESA-IMP-00019` (Trotta) en ERPNext y
   verifica el estado `Importado` y el destino `filosofica`. Busca cada ISBN en
   `Book Supplier Offer` y registra su estado de envío a Directus.
2. Para Abada (`9791387521165` y `9791387521493`), comprueba primero `pending_books`
   en Directus. Si falta un pendiente, revisa el estado de la oferta y la salida
   `pending_books_retry` del puente de ERPNext. Con `abada_v1` desplegado, la
   persona operadora verifica que `publisher_extractors` tenga un único mapping
   activo `ABADA` → `abada_v1`. Conserva el lote original. Si un pendiente quedó
   en error o interrumpido, revisa el motivo antes de devolverlo a `pending`.
3. Cuando se vean los ISBN en `books`, consulta los productos por identificador
   exacto en Akeneo, incluyendo los deshabilitados. Para Trotta (`9788413642574`
   y `9788498797411`), Directus ya mostró borradores en la verificación de #121.
   Akeneo representa los borradores de Directus como productos deshabilitados.
4. Si el evento previo no se procesó, la persona operadora puede reenviar solo los
   ISBN confirmados en Directus desde `apps/catalogo-libros`, con la configuración
   autorizada del sincronizador. Ejemplo para los dos ISBN de Trotta:

   ```bash
   npm run sync:akeneo:products -- --isbn=9788413642574,9788498797411
   ```

   Confirma cada producto en Akeneo después del reenvío. El éxito del reenvío
   confirma la propagación bibliográfica. La publicación en Medusa y Filosófica
   depende de la aprobación del catálogo y de las condiciones de venta.

**n8n no arranca tras un cambio.** Casi siempre es el propietario del volumen. Revisa que
`RAILWAY_VOLUME_MOUNT_PATH` y `N8N_USER_FOLDER` apunten al mismo sitio y que el
`entrypoint.sh` lo esté ajustando.

**Se perdió `N8N_ENCRYPTION_KEY`.** Las credenciales guardadas dentro de n8n dejan de
poder descifrarse. Hay que recrearlas a mano. Guarda esa clave aparte.

## Vaciar los catálogos

Conservando la estructura:

```sql
-- Directus: las 18 tablas se referencian entre sí, se vacían en una sentencia
TRUNCATE TABLE book_identifiers, book_series, series, book_works, works,
  organizations, contributors, books, book_contributors, book_organizations,
  book_values, book_subjects, text_contents, supporting_resources,
  related_products, book_supplies, prices, price_territories CASCADE;
```

En Akeneo y Medusa hay que borrar por API. En Medusa, **las categorías hijas antes que
las padres**, o la jerarquía lo impide.

## ERPNext, importación en euros y prueba local

El puente local está documentado en `../apps/inventario/README.md`. La regla
activa es PVP más importación, sin margen adicional. Las observaciones diarias de
SFC y BCE se guardan en ERPNext junto con sus fechas y fuentes. Medusa recibe el
precio COP calculado por ERPNext; no aplica una segunda conversión.

Con Docker y los servicios existentes activos, `make test-pool-local` ejecuta
pruebas de reglas monetarias, consulta de fuentes oficiales, contratos de APIs,
recorridos de catálogo, compra/reserva/entrega, conservación del precio contratado,
cancelación y navegador real. Requiere el entorno local inicializado; un servicio
faltante hace fallar la prueba. Guarda evidencia en `.local-integration/pool/`.

Los servicios de la demo persistente tienen reinicio automático al volver Docker.
El proceso diario opera desde las 12:15 de Bogotá mientras el equipo está
encendido. Un error de las fuentes no sobrescribe una cotización válida; el
registro de `commerce-bridge` indica `fx_error` y reintenta a los 15 minutos.

No ejecutar `test/integracion/cleanup-local.sh` para detener esta demo:
es un reinicio destructivo del entorno de pruebas. Detener contenedores conserva
los datos; borrar sus volúmenes no los conserva.

## Despliegue ERPNext de producción

ERPNext está en `https://erpnext-production-4dd6.up.railway.app`. Sus servicios
`ERPNext`, `ERPNext-DB` y `ERPNext-Redis` pertenecen al proyecto Railway
`libreria`, entorno `production`. Base de datos, Redis y archivos tienen
volúmenes independientes. La aplicación tiene comprobación de salud `/api/method/ping`.

La receta de imagen y arranque está en `../apps/inventario/` dentro del
workspace BooksStores. `prepare.py` sincroniza los módulos usados en local antes
de publicar la imagen; las credenciales son variables de Railway, nunca archivos
copiados dentro de la imagen.

`make test-erp-production` (contratos ERP contra producción con cinco libros
ficticios) se retiró el 2026-11-07 junto con `test/integracion/production`; los
contratos ERP se ejecutan en el gate Docker (`QA_PATH=erp-medusa` o `full`) y,
cuando exista, en staging. El código sigue en el historial de Git.

La recuperación de Akeneo usa un snapshot firmado de Debian fechado el
2026-08-31 porque los paquetes Bullseye desaparecieron del espejo activo.
MinIO se compila desde la misma versión upstream fijada, conservando su volumen,
porque las antiguas imágenes del registro ya no se pueden descargar.

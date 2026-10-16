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

Servicio Railway desde el repo `onix-directus`. Variables: las de Akeneo,
`DIRECTUS_DATABASE_URL` (referenciando `${{PostGIS.DATABASE_URL}}`) y `SYNC_SECRET`.

### 5 · n8n

Servicio desde el repo `onix-n8n`, con volumen persistente. Variables según
`variables.example.env`. El arranque seguro importa y activa únicamente el flujo 01;
el flujo 02 queda retirado. Después se ejecuta
`npm run provision:n8n-webhook` en `onix-directus` para instalar el Event Hook
`items.create/items.update` que llama a n8n.

### 6 · Medusa

El conector ya está en `main`. Solo hay que apuntarle `AKENEO_BASE_URL` y compartir
`AKENEO_WEBHOOK_SECRET` con n8n.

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

**El flujo 01 se detiene con error.** Mira la ejecución en n8n y el informe que
devolvió `onix-sync`, que trae hasta diez errores con su identificador. Una nueva
edición en Directus vuelve a disparar el webhook; para reintentar sin cambiar datos se
puede guardar otra vez el mismo registro.

**Directus guarda muchas relaciones a la vez.** Cada escritura genera un webhook.
`onix-sync` serializa las llamadas y fusiona las que llegan mientras hay una pasada en
curso; una reconciliación completa domina listas parciales de ISBN.

**Akeneo rechaza un valor en silencio.** No falla la llamada: descarta el valor y sigue.
Por eso conviene comparar recuentos entre los dos sistemas y no fiarse del código de
respuesta.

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

El puente local está documentado en `../../../erpnext-local/README.md`. La regla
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

No ejecutar `integration-tests/cleanup-local.sh` para detener esta demo:
es un reinicio destructivo del entorno de pruebas. Detener contenedores conserva
los datos; borrar sus volúmenes no los conserva.

## Despliegue ERPNext de producción

ERPNext está en `https://erpnext-production-4dd6.up.railway.app`. Sus servicios
`ERPNext`, `ERPNext-DB` y `ERPNext-Redis` pertenecen al proyecto Railway
`libreria-medusa`, entorno `production`. Base de datos, Redis y archivos tienen
volúmenes independientes. La aplicación tiene comprobación de salud `/api/method/ping`.

La receta de imagen y arranque está en `../../../erpnext-production/` dentro del
workspace BooksStores. `prepare.py` sincroniza los módulos usados en local antes
de publicar la imagen; las credenciales son variables de Railway, nunca archivos
copiados dentro de la imagen.

`make test-erp-production` crea un grupo con identificador `ERP-PROD-*`, cinco
libros ficticios e ISBN sintéticos. Verifica APIs reales y precios diarios y
retira las fichas de publicación al terminar. No toca el lote canónico anterior
ni ejecuta su limpieza. Los resultados y el manifiesto quedan en
`.production-integration/ERP-PROD-*/`.

La recuperación de Akeneo usa un snapshot firmado de Debian fechado el
2026-08-31 porque los paquetes Bullseye desaparecieron del espejo activo.
MinIO se compila desde la misma versión upstream fijada, conservando su volumen,
porque las antiguas imágenes del registro ya no se pueden descargar.

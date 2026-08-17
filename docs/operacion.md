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
`variables.example.env`. Después, importar y activar los dos flujos por API — ver el
README de ese repositorio.

### 6 · Medusa

El conector ya está en `main`. Solo hay que apuntarle `AKENEO_BASE_URL` y compartir
`AKENEO_WEBHOOK_SECRET` con n8n.

## Verificación end-to-end

```bash
# 1. cargar los dos libros de ejemplo
cd onix-directus
railway ssh --service PostGIS -- sh -lc 'psql "$DATABASE_URL" -v ON_ERROR_STOP=1' < schema/seed.sql

# 2. forzar la sincronización sin esperar al cron
curl -s -X POST https://onix-sync-production.up.railway.app/sync/products \
  -H "Authorization: Bearer $SYNC_SECRET" -H 'Content-Type: application/json' -d '{}'

# 3. comprobar que llegaron a Akeneo
curl -s -H "Authorization: Bearer $TOKEN" \
  "$AKENEO/api/rest/v1/products?limit=10&with_count=true" | python3 -m json.tool | head

# 4. esperar al flujo 02, o dispararlo desde la interfaz de n8n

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

**El flujo 01 se detiene con error.** Es intencionado: la marca de tiempo solo avanza si
la pasada fue limpia, así que la siguiente ejecución reintenta el mismo rango. Mira la
ejecución en n8n y el informe que devolvió `onix-sync`, que trae hasta diez errores con
su identificador.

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

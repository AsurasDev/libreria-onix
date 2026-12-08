# Integración Directus → Akeneo

Directus es la autoridad del catálogo ONIX, personas, editoriales y archivos.
Akeneo recibe la proyección comercial por un webhook firmado de n8n. Directus
lo emite al crear o actualizar datos ONIX; no existe una ejecución periódica.
Medusa se enriquece desde su
propio workflow cuando entra inventario con `SKU = ISBN`; n8n ya no empuja datos
hacia Medusa.

```
MinIO ← Directus/directus_files → onix-sync → Akeneo
              ↑                                │
              └──── consulta por ISBN ─ Medusa/inventario
```

## Archivos

Directus usa un adaptador S3 compatible con MinIO:

```env
STORAGE_LOCATIONS=s3
STORAGE_S3_DRIVER=s3
STORAGE_S3_KEY=...
STORAGE_S3_SECRET=...
STORAGE_S3_BUCKET=libreria-onix
STORAGE_S3_REGION=us-east-1
STORAGE_S3_ENDPOINT=http://minio:9000
STORAGE_S3_FORCE_PATH_STYLE=true
```

`organizations.logo_file`, `contributors.image_file` y
`supporting_resources.file_id` referencian `directus_files`. Los consumidores
usan `DIRECTUS_PUBLIC_URL/assets/{id}`: el bucket puede permanecer privado y el
objeto se elimina cuando el fichero se borra mediante Directus.

`npm run bootstrap` provisiona de forma idempotente una política anónima de
solo lectura sobre `directus_files`. Directus Core bloquea los filtros por fila
sin `custom_permission_rules_enabled`, así que esta instancia debe dedicarse al
catálogo. La política no cambia el bucket MinIO, es persistente y la limpieza
normal de fixtures no la borra porque también sirve al catálogo real.

```bash
# Prueba real: Directus sirve assets y MinIO conserva acceso anónimo desactivado.
# El temporal y su objeto S3 se eliminan incluso si la comprobación falla.
npm run verify:public-assets

# Rollback administrativo explícito, solo de la política/permiso/acceso propios.
npm run rollback:public-assets
```

## Contrato con Akeneo

Akeneo conserva `onix_cover_url`, que apunta al asset servido por Directus. No
crea ni conserva `onix_cover`, `onix_author_photo_url`,
`onix_publisher_logo_url` ni `onix_author_bio`. Autoría y editorial siguen como
códigos/opciones para clasificación, no como perfiles multimedia.

```bash
npm run sync:akeneo:structure
npm run sync:akeneo:products
npm run sync:akeneo:products -- --isbn=9797553066508
# Solo informa; no elimina nada.
npm run audit:akeneo:orphans
```

En una recuperación por `--isbn`, la CLI sincroniza los registros encontrados,
muestra cuáles siguen ausentes en Directus y termina con código 1 si falta alguno.

La sincronización estructural retira los cuatro atributos obsoletos de la
familia `libro` y los elimina después de preservar atributos externos como
`marketing_copy`. El flujo 01 de n8n llama `/sync/products/async` sin `withCovers` y
el sincronizador nunca usa `/media-files`.

El parámetro `since` se conserva en el endpoint para compatibilidad. Los
cambios se reciben por webhook, pero la lectura es un delta conservador que
recorre el catálogo vigente. Es la
única forma de detectar también eliminaciones de precios, recursos y relaciones
sin introducir un journal de tombstones. Para aplicar la purga opcional después
de revisar el informe de huérfanos se requieren simultáneamente `--apply` y
`AKENEO_ORPHAN_PURGE_CONFIRM=DELETE_AKENEO_PRODUCTS_NOT_IN_DIRECTUS`.

## Catálogo repetible

`npm run bootstrap` crea cinco ISBN fijos. Cada uno tiene exactamente un PVP
España: EUR, tipo ONIX 02 y territorio `country/ES`. También carga cuatro
objetos por libro mediante `/files`: portada, foto de autor, logo editorial y
muestra PDF. Las imágenes usan `resource_mode=03`; el PDF usa modo 04.

`npm run cleanup:fixtures` borra primero los libros y después perfiles,
editoriales y `directus_files`. Borrar por la API de Directus elimina asimismo
los objetos del adaptador MinIO/S3. Conserva la política pública de catálogo;
su rollback deliberado es `npm run rollback:public-assets`.

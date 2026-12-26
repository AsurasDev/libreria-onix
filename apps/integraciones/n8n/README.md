# onix-n8n

Despliegue y flujos de n8n que orquestan las integraciones del catálogo.
El flujo 01 coordina **Directus → n8n → Akeneo**. El flujo 06 completa la
entrega de materias con **Akeneo → n8n → Medusa**.

Forma parte de [AsurasDev/libreria-onix](https://github.com/AsurasDev/libreria-onix).
El modelo de datos y los sincronizadores están en
[AsurasDev/onix-directus](https://github.com/AsurasDev/onix-directus).

## Flujos

| Fichero | Disparador | Qué hace |
| --- | --- | --- |
| `workflows/01-onix-a-akeneo.json` | Webhook `POST /webhook/onix-directus-akeneo-v1` | Valida la firma, encola inmediatamente en `onix-sync` y responde `202`; no contiene temporizadores ni espera cada sincronización completa |
| `workflows/02-akeneo-a-medusa.json` | Desactivado | Marcador del flujo retirado; solo tiene disparador manual y no hace llamadas HTTP |
| `workflows/03-segundazo-inventory.json` | Webhook `POST /webhook/segundazo-inventory-v1` | Recibe ejemplares usados de ERPNext para Segundazo |
| `workflows/04-thema-clasificacion.json` | Webhook `POST /webhook/onix-thema-v1` y disparador manual «Lote manual» | Un agente con Claude propone materias Thema a partir de la sinopsis y `onix-sync` las valida y escribe en Directus |
| `workflows/06-akeneo-medusa-events.json` | Webhook `POST /webhook/akeneo-medusa-events-v1` | Valida la firma de Akeneo y llama a la API de Medusa con una credencial propia |
| `workflows/07-erpnext-book-inventory.json` | Webhook `POST /webhook/erpnext-book-inventory-v1` | Entrega a Medusa los precios y saldos de Literaria y Filosófica enviados por ERPNext |

### Flujo 07: precios e inventario de Literaria y Filosófica

n8n valida el token de ERPNext y llama a la API Medusa configurada para la
librería del aviso. Devuelve el estado HTTP y el resultado de Medusa. ERPNext
confirma el artículo después de recibir el resultado de todos sus snapshots.
[Guía de activación](../../../docs/operacion.md#enviar-precios-e-inventario-de-erpnext-a-medusa-por-n8n).

### Flujo 06: eventos de Akeneo a Medusa

El arranque seguro publica el flujo con `AKENEO_MEDUSA_WORKFLOW_ENABLED=true`.
Akeneo llama al webhook de n8n con **Use UUID** apagado. n8n valida el cuerpo
original y la fecha de la firma con `AKENEO_NATIVE_WEBHOOK_SECRET`, configurada
en el servicio n8n. Solo los avisos válidos llegan a `/admin/akeneo/webhook`
en `MEDUSA_BASE_URL`, con un Bearer dedicado `AKENEO_MEDUSA_INGEST_TOKEN`
configurado en ambos servicios. Una prueba firmada válida recibe HTTP 200.
Un cambio de producto recibe HTTP 202 después de que Medusa guarde el evento
por ISBN. El flujo usa `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` para leer la
configuración. Si falta la clave de firma o el token, el webhook responde
HTTP 503 y los demás flujos siguen activos. [Guía de activación](../../../docs/operacion.md#activar-la-suscripción-de-akeneo-a-medusa-a-través-de-n8n).

### Flujo 04: clasificación Thema con IA

Ver [ADR 0001](../../../docs/adr/0001-clasificacion-thema-con-claude.md).

1. **Disparo:**
   - Directus llama al webhook cuando se crea o cambia un `text_contents`, a través del Flow que instala `node scripts/provision-thema-webhook-flow.mjs` en `apps/catalogo-libros`. `POST /thema/events` deja solo los libros cuya sinopsis (tipo 03) cambió.
   - En el flujo 04, pulsa **Ejecutar flujo** desde «Lote manual». La consulta `GET /thema/pending?missing_only=1` recorre el catálogo y reúne los libros con sinopsis y sin Thema válido antes de guardar ninguna clasificación. El lote vuelve a comprobar la elegibilidad antes de clasificar y al guardar.
2. **Contexto:** `GET /thema/books/:id/context` devuelve:
   - el prompt versionado y el esquema de salida;
   - el mensaje con los datos del libro;
   - `needs_classification`, que es falso sin sinopsis, con una principal manual o si el texto no cambió.
3. **Agente:**
   - El modelo es `claude-haiku-5-5` con Thinking Mode desactivado. El agente de n8n 2.35.3 usa las herramientas sin bloques de pensamiento firmados.
   - Herramientas: `thema_hijos` (`/thema/children`), `thema_buscar` (`/thema/search`) y `thema_validar` (`/thema/validate`).
   - Devuelve una materia principal (93) y como máximo un calificador por esquema 94–99.
4. **Guardado:** `POST /thema/books/:id/classification` revalida y responde:
   - `422` si hay códigos inválidos;
   - `409` si la sinopsis cambió;
   - en caso contrario, sustituye solo las filas `origin = 'ai'`.

   n8n completa y guarda un libro antes de pedir la clasificación del siguiente. El resumen final recoge guardados, omisiones y fallos. Si se interrumpe el lote, la siguiente ejecución vuelve a consultar los libros pendientes y conserva los que ya tienen Thema. El Flow 01 lleva las materias guardadas a Akeneo.

**Variables de n8n:**
- `THEMA_WORKFLOW_ENABLED=true` hace que el arranque seguro importe y active el flujo. Sin ella, el flujo se desactiva en cada arranque.
- `ANTHROPIC_API_KEY` se importa como credencial «Anthropic Librería».
- Reutiliza `ONIX_SYNC_URL`, `ONIX_SYNC_SECRET` y `DIRECTUS_WEBHOOK_SECRET`.

**Variables de Directus:**
- `N8N_THEMA_WEBHOOK_URL` (por ejemplo `http://n8n:5678/webhook/onix-thema-v1`), que también se añade a `FLOWS_ENV_ALLOW_LIST`.

**Variable de onix-sync:** `THEMA_PROVISION_ON_START=true` crea al desplegar las columnas IA de `book_subjects` y el Flow de Directus que llama a este webhook.

El flujo 01 manda a Akeneo la URL de portada administrada por Directus/MinIO;
nunca sube el binario ni transporta fotos, logos o biografías.

Directus instala un Event Hook no bloqueante para `items.create` e
`items.update`. La cabecera `X-Onix-Webhook-Secret` se compara con
`DIRECTUS_WEBHOOK_SECRET` antes de tocar Akeneo. Cuando una edición genera
varios eventos de relaciones, `onix-sync` los fusiona y procesa en serie.

## Importar los flujos

En Railway, el arranque seguro importa los flujos versionados y los publica
según sus variables de activación. En una instancia local sin arranque seguro,
puedes cargar los archivos mediante la API:

```bash
N8N=https://tu-n8n.up.railway.app
KEY=...   # Ajustes → n8n API → crear clave

for f in workflows/*.json; do
  curl -s -X POST "$N8N/api/v1/workflows" \
    -H "X-N8N-API-KEY: $KEY" -H 'Content-Type: application/json' \
    --data-binary @"$f" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["id"],d["name"])'
done
```

Para el catálogo editorial debe activarse el flujo 01: `POST /api/v1/workflows/{id}/activate`. El flujo
02 se conserva inactivo para que una importación local no reviva la integración anterior.

Para exportar de vuelta lo que esté corriendo y versionarlo:

```bash
curl -s -H "X-N8N-API-KEY: $KEY" "$N8N/api/v1/workflows/{id}" > workflows/01-onix-a-akeneo.json
```

## Por qué hay un Dockerfile

La imagen oficial corre como el usuario `node`, pero Railway monta el volumen
persistente como `root`. Sin ajustar el propietario, n8n no puede escribir su
configuración y el contenedor muere al arrancar. El `entrypoint.sh` corrige el
propietario y baja privilegios con la herramienta que traiga la imagen base
—`su-exec` o `gosu`, que han ido cambiando entre versiones Alpine y Debian.

## Variables

Ver `variables.example.env`. La crítica es `N8N_ENCRYPTION_KEY`: si se pierde, las
credenciales guardadas dentro de n8n dejan de poder descifrarse cuando el volumen
se recrea.

## Segundazo Libros

El flujo `03-segundazo-inventory.json` recibe snapshots autenticados de ejemplares usados y llama al endpoint administrativo de inventario. Puede activarse además del 01. Ver [configuración y campos de Segundazo](../segundazo/README.md). El ISBN ya no es el SKU de los ejemplares usados.


En Railway el arranque seguro conserva el flujo 03 cuando `SEGUNDAZO_WORKFLOW_ENABLED=true`, además del flujo bibliográfico 01; el flujo retirado 02 continúa desactivado. Requiere `SEGUNDAZO_WEBHOOK_TOKEN`, `SEGUNDAZO_MEDUSA_API_KEY` y `MEDUSA_BASE_URL`. El token entrante usa Bearer; la clave secreta nativa de Medusa usa Basic (clave como usuario y contraseña vacía). Los archivos temporales con credenciales sin cifrar se borran inmediatamente después de importarlas.

## Traslado progresivo a tres Medusa

El primer despliegue conserva el modo anterior si se omite `MEDUSA_SPLIT_STORES`
en n8n y en el proceso de comercio de ERPNext. El flujo 01 sigue siendo común.
La activación y la retirada de un origen son operaciones humanas.

### Preparación

1. En cada Medusa habilitar su buzón de Akeneo, su token de ingestión y su clave
   administrativa independiente. Mantener PostgreSQL y Redis privados. Entre
   proyectos usar un origen HTTPS distinto por tienda, sin ruta ni barra final.
2. Mantener `MEDUSA_BASE_URL` para el origen histórico. En n8n conservar su
   `AKENEO_MEDUSA_INGEST_TOKEN` mientras sirva catálogo y configurar
   `ERP_INVENTORY_MEDUSA_SHARED_API_KEY` para consultar pedidos anteriores.
   Mantener la firma vigente de Akeneo y el acceso del flujo al entorno.
3. Habilitar el arranque seguro y los flujos con `SEGUNDAZO_WORKFLOW_ENABLED`,
   `AKENEO_MEDUSA_WORKFLOW_ENABLED` y `ERP_INVENTORY_WORKFLOW_ENABLED` en
   `true`. Para una tienda pendiente, la URL en n8n debe coincidir con
   `MEDUSA_BASE_URL` y la clave administrativa debe servir en ese origen.
   Para cada tienda trasladada, configurar las columnas de la tabla. En n8n la
   clave administrativa sustituye el sufijo `_URL` por `_API_KEY`.

| Tienda | Origen en n8n | Origen esperado por ERPNext | Token en n8n para 06 |
| --- | --- | --- | --- |
| literaria | `ERP_INVENTORY_MEDUSA_LITERARIA_URL` | `MEDUSA_BASE_URL_LITERARIA` | `AKENEO_MEDUSA_INGEST_TOKEN_LITERARIA` |
| filosofica | `ERP_INVENTORY_MEDUSA_FILOSOFICA_URL` | `MEDUSA_BASE_URL_FILOSOFICA` | `AKENEO_MEDUSA_INGEST_TOKEN_FILOSOFICA` |
| segundazo-libros | `SEGUNDAZO_MEDUSA_URL` | `MEDUSA_BASE_URL_SEGUNDAZO` | `AKENEO_MEDUSA_INGEST_TOKEN_SEGUNDAZO` |

ERPNext emite hacia dos webhooks del mismo servicio n8n. El 07 usa
`N8N_ERP_INVENTORY_WEBHOOK_URL` y `N8N_ERP_INVENTORY_WEBHOOK_TOKEN`. El 03 usa
`N8N_COMMERCE_WEBHOOK_URL` y `N8N_COMMERCE_WEBHOOK_TOKEN`, que corresponde a
`SEGUNDAZO_WEBHOOK_TOKEN` en n8n. Usar tokens distintos. La conexión debe
viajar por red privada o HTTPS. Con la separación activa todos los saldos
pasan por n8n, independientemente de `ERP_INVENTORY_RELAY_STORES`.

### Cambio y comprobación por tienda

- Pausar nuevas compras de esa tienda y el proceso de comercio, esperar al fin
  del ciclo y conciliar operaciones abiertas. Conservar el endpoint anterior
  de MercadoPago para notificaciones de las sesiones anteriores. Configurar
  cada checkout y sus nuevas notificaciones en el Medusa correspondiente.
- En ambos servicios usar la misma lista acumulativa `MEDUSA_SPLIT_STORES`,
  por ejemplo `literaria`, después `literaria,filosofica` y finalmente
  `literaria,filosofica,segundazo-libros`. Validar el inicio de n8n antes de
  reanudar un único proceso de comercio. Una lista o un origen discrepantes
  bloquean el envío. Ninguna petición elige su propia URL de destino.
- Verificar el reinicio del cursor y la finalización de un ciclo. El 07 lee
  ubicaciones y pedidos paginados mediante operaciones cerradas. El 03 publica
  solo ejemplares de segunda mano. Comprobar canal, precio y saldo desde
  cada tienda antes de reabrir sus compras. La variante local es de Literaria.
- El 06 valida los bytes originales y envía una copia por instancia activa.
  Cada buzón decide qué ISBN tiene en inventario. La instancia compartida
  recibe una sola copia mientras atienda alguna tienda. HTTP 202 acredita
  persistencia en todos los buzones, con recuentos por entrega. La aplicación
  se verifica después en cada Medusa por evento e ISBN. Las pruebas vacías
  devuelven 200. Un error de red, 429 o 5xx activa un segundo intento solo
  para los destinos pendientes. Si falla, conservar el error y reenviar desde
  el emisor con firma vigente y los mismos identificadores de evento.
- En ERPNext verificar una venta por identificador de origen, las referencias
  de sesiones, la reserva y el despacho acumulativo. Los pedidos nuevos llevan
  un prefijo de tienda. Los anteriores conservan su identificador y se
  consultan una sola vez por ciclo en el origen histórico. Sus reservas
  pendientes siguen descontando existencias. La conciliación de Literaria
  separa entregas de la base limpia de aquellas anteriores al traslado.
- Solo tras conciliar todos los pedidos, pagos, devoluciones y despachos del
  origen histórico, establecer `MEDUSA_LEGACY_ORDERS_RETIRED=true` en ambos
  servicios. En una reversión pausar compras y el proceso, conciliar también
  las operaciones del destino nuevo antes de retirarlo y restaurar juntos
  la lista, los orígenes, las credenciales y las rutas de compra. Conservar
  los datos y los callbacks pendientes. Nunca iniciar otro consumidor paralelo.

# onix-n8n

Despliegue y flujos de n8n que orquestan la cadena
**Directus (ONIX) → Akeneo PIM**. Medusa ya no recibe un push de n8n: su propio
workflow se activa cuando entra inventario con `SKU = ISBN`.

Forma parte de [AsurasDev/libreria-onix](https://github.com/AsurasDev/libreria-onix).
El modelo de datos y los sincronizadores están en
[AsurasDev/onix-directus](https://github.com/AsurasDev/onix-directus).

## Flujos

| Fichero | Disparador | Qué hace |
| --- | --- | --- |
| `workflows/01-onix-a-akeneo.json` | Webhook `POST /webhook/onix-directus-akeneo-v1` | Valida la firma, encola inmediatamente en `onix-sync` y responde `202`; no contiene temporizadores ni espera cada sincronización completa |
| `workflows/02-akeneo-a-medusa.json` | Desactivado | Marcador del flujo retirado; solo tiene disparador manual y no hace llamadas HTTP |

El flujo 01 manda a Akeneo la URL de portada administrada por Directus/MinIO;
nunca sube el binario ni transporta fotos, logos o biografías.

Directus instala un Event Hook no bloqueante para `items.create` e
`items.update`. La cabecera `X-Onix-Webhook-Secret` se compara con
`DIRECTUS_WEBHOOK_SECRET` antes de tocar Akeneo. Cuando una edición genera
varios eventos de relaciones, `onix-sync` los fusiona y procesa en serie.

## Importar los flujos

n8n no lee los ficheros del repositorio al arrancar. Se cargan por la API pública:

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

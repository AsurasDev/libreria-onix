# Decisiones de arquitectura

Lo que sigue no es documentación de referencia: es la lista de cosas que costaron
trabajo descubrir. Si vas a cambiar alguna, lee primero por qué está así.

## El tope de 25 colecciones de Directus

Directus Core 12 no permite más de 25 colecciones físicas, y bloquea `schema apply` en
cuanto el proyecto llega al límite. El modelo llegó a ocuparlas todas y quedó atascado:
no se podía ni añadir ni migrar.

La salida es el patrón de cuatro pasos que usan todas las migraciones de
`apps/catalogo-libros/schema/`:

```
park     ALTER TABLE ... SET SCHEMA onix_legacy   ← mover, no borrar
         + limpiar directus_collections/fields/relations
apply    directus schema apply                    ← ya por debajo del límite
load     INSERT ... SELECT desde onix_legacy      ← conservando los UUID
cleanup  informar de lo no representable, DROP SCHEMA CASCADE
```

Mover la tabla de esquema arrastra sus índices y restricciones, así que las tablas
nuevas se crean sin colisiones de nombres. Y como los datos siguen ahí hasta el último
paso, un fallo a mitad no pierde nada.

Los guiones de `cleanup` cuentan lo que el modelo nuevo **no** puede representar
(`dropped_extra_*`, `unmapped_*`) **antes** de borrar. Mantén esa costumbre.

## Los códigos ONIX son los códigos de Akeneo

La palanca principal del diseño. Las listas de EDItEUR se descargan a un fichero
generado donde `value` es el código ONIX y `text` la descripción oficial en español.
Ese mismo fichero genera los atributos y opciones de Akeneo.

Resultado: **el código de opción en Akeneo _es_ el código ONIX**, y el mapeo entre los
dos sistemas es la identidad para todo campo codificado. No hay tabla de conversión que
mantener, y cuando EDItEUR publique un Issue nuevo basta con volver a generar.

Issue 74: 56 listas, 3.276 opciones, más 9.187 códigos Thema.

## Thema lleva guiones y Akeneo no los admite

Los códigos de Akeneo son `[a-zA-Z0-9_]`. De los 9.187 códigos Thema, **4.170 son
calificadores compuestos con guion** (`1DXX-ES-A`). La conversión es `-` ↔ `_`, y está
verificada como **biyectiva sobre el conjunto completo**: ningún par distinto colapsa en
el mismo código.

Antes de crear miles de opciones, el guion de estructura hace una pasada en seco que
valida todos los códigos. No la quites.

## Nada de columnas JSON

El modelo ONIX no usa una sola columna JSON. Los elementos repetibles son colecciones
O2M, y los códigos se muestran como desplegables con la descripción oficial mediante el
display `labels` de Directus.

Hay **una** tabla genérica, `book_values`, para los grupos con forma
«tipo + código + valor»: títulos, idiomas, audiencias, formatos, fechas, extensiones,
medidas y derechos de venta. `value_group` decide qué columnas se usan y qué lista ONIX
alimenta cada desplegable, mediante condiciones nativas.

Se probó meter ahí también materias, textos, recursos, colecciones, obras,
identificadores, productos relacionados y territorios de precio. **Fue un error** y se
revirtió: cada uno tiene tabla propia.

El coste de agrupar es que las etiquetas de esos campos genéricos son fijas — Directus
puede cambiar opciones y visibilidad por condición, pero no el nombre del campo. La
tabla de correspondencias está en el README de `catalogo-libros`.

## Catálogo separado del vínculo

Para colaboradores, editoriales, colecciones y obras hay dos niveles:

```
contributors / book_contributors     rol ONIX Lista 17
organizations / book_organizations   función editorial Lista 45
series / book_series                 número dentro de la colección
works / book_works                   relación Lista 164
```

`series.collection_title` lleva **restricción única**: la base de datos rechaza que la
misma colección se escriba de dos formas. Esto no es cosmético — antes de ponerla, una
migración y el seed crearon dos filas «Biblioteca Horizonte» y hubo que reconciliarlas.

## Obras: cómo se agrupan ediciones y traducciones

ONIX no trata la obra como elemento de primer nivel. Vive en `<RelatedMaterial>` →
`<RelatedWork>`, que es **repetible** y solo lleva un código de relación (Lista 164) y un
identificador de obra (Lista 16). Por eso son dos colecciones y no un campo en `books`.

Una edición traducida lleva dos filas: `01` «manifestación de» hacia su obra, y `29`
«derivado mediante traducción» hacia la original. Con un simple `books.work_id` ese caso
no se puede expresar.

**La Lista 16 ya no incluye ISTC.** Los identificadores vigentes son `01` propio, `06`
DOI, `15` ISBN-13, `18` ISRC, `19` ISAN, `31` EIDR, `32` GLIMIR, `33` OWI y `39` ISCC.
Un ISTC recibido de un proveedor solo cabe como tipo `01` con su nombre de esquema.

No metas bajo el mismo product model ediciones de **editoriales distintas** aunque
compartan obra: son productos comerciales separados.

## Los identificadores no son polimórficos

Solo el producto los tiene repetibles (`book_identifiers`, Lista 5). Para colaboradores,
organizaciones y colecciones, el identificador principal son tres columnas en su propia
fila.

Hubo una tabla polimórfica con `entity_type` y cuatro claves ajenas de las que tres
siempre estaban vacías. Era confusa de leer y nada impedía que el discriminador y la
clave rellena se contradijeran. Se deshizo a propósito.

## Límites de Akeneo Community

No tiene Reference Entities, Asset Manager, atributo tabla ni motor de reglas.
Consecuencias que hay que asumir:

- **Autores**: no pueden ser entidades ricas con ISNI y biografía. La autoridad se queda
  en Directus y a Akeneo solo va el nombre para mostrar.
- **Imágenes**: `supporting_resources` referencia `directus_files`/MinIO. Akeneo solo
  conserva `onix_cover_url`; no copia binarios ni perfiles visuales de autor/editorial.
- **Thema**: va como multiselect, no como árbol de categorías. 9.187 códigos son
  inmanejables como jerarquía.
- **Permisos**: no hay control por atributo ni por locale, así que la separación de
  propiedad es convención, no barrera.

## Escritura en Akeneo

`PATCH` es *upsert*: crea si no existe, actualiza si existe. Por eso todos los guiones
son idempotentes y se pueden relanzar.

Por lotes: endpoint de colección, `Content-Type: application/vnd.akeneo.collection+json`,
JSON delimitado por líneas, **máximo 100 por llamada**, respuesta con una línea de
resultado por elemento. Autenticación OAuth2 `password` grant con `client_id:client_secret`
en Basic; el cliente cachea el token y lo renueva un minuto antes de caducar.

## n8n: tres ajustes que no son evidentes

| Variable | Por qué |
| --- | --- |
| `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` | Sin ella, `$env.X` en expresiones da «access to env vars denied» |
| `NODE_FUNCTION_ALLOW_BUILTIN=crypto` | El Code node necesita `crypto` para la firma HMAC |
| `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` | Permite que el nodo de validación compare la firma con `DIRECTUS_WEBHOOK_SECRET` |

Y el `Dockerfile` existe porque Railway monta el volumen como `root` mientras la imagen
oficial corre como `node`: sin ajustar el propietario, n8n no puede escribir su
configuración y el contenedor muere al arrancar.

Los flujos se definen como JSON versionado y se suben por `POST /api/v1/workflows`. No se
construyen a mano en la interfaz. El flujo 01 no habla con Akeneo: llama al servicio
`onix-sync`, de modo que la lógica de mapeo vive en código testeable y n8n solo hace de
reloj y de guardián de errores.

## Medusa

`Autor = Product Category`, `Libro = Product`. **No cambies ese modelo**: el storefront
depende de él.

# Colecciones de las tiendas (`metadata.collection_slug`)

Las tiendas agrupan los libros por `metadata.collection_slug` del producto de Medusa: la barra de categorías, las filas del inicio y `/coleccion/[slug]` leen ese campo (`book-adapter.ts`, `collection`). Ninguna persona lo escribe a mano en Medusa. Medusa lo calcula al reconciliar cada libro a partir de las materias Thema, que se editan en Directus.

No hay que confundirlo con la colección editorial de ONIX (`series` y `book_series` en Directus, por ejemplo «Estructuras y Procesos. Filosofía» de Trotta). Ese dato es de la editorial y no decide la colección de la tienda.

## De dónde sale

| Paso | Dónde | Qué pasa con la clasificación |
|---|---|---|
| 1. Materias | Directus, `book_subjects` (`apps/catalogo-libros`) | Las personas del catálogo asignan los códigos Thema del libro: materias (esquema 93) y calificadores, como el lugar (1KL…). Los extractores editoriales no rellenan Thema. |
| 2. Akeneo | `onix-sync` y flujo n8n 01 (`akeneo-mapping.mjs`) | Los esquemas 93–99 se copian al atributo `onix_thema`. Los códigos cambian `-` por `_` (`themaToAkeneo`). |
| 3. Medusa | Webhook de Akeneo → `reconcileInventoryBook` (`apps/libreria/backend/src/workflows/inventory-book/`) | `mapAkeneoProduct` lee `onix_thema` y lo guarda en `metadata.subjects`. Con esas materias se calcula `metadata.collection_slug`. |

Un cambio de materias en Directus llega a Akeneo por el flujo 01. El webhook de Akeneo vuelve a reconciliar los productos de ese ISBN en cada librería, y con eso se recalcula la colección. El flujo 02 de n8n está retirado y no participa.

**Quién lo asigna:** el reconciliador de Medusa, con una regla fija en el código. Para cambiar la colección de un libro, una persona corrige sus materias Thema en Directus. La única excepción es `nuevos`, que se explica más abajo.

## Literaria y Segundazo

`collection_slug` es el género derivado de Thema (`themaGenre` en `sources.ts`), convertido en slug: `DNC*` da `cronica`, `F*` da `ficcion` y `WN*`, `P*` o `J*` dan `ensayo`. Este cambio no modifica esa regla.

## Filosófica

Los productos de Filosófica (`metadata.bookstore_id = "filosofica"`, SKU `filosofica-<ISBN>`) llevan una de las ocho colecciones del inicio (#55) o ninguna. La regla está en `philosophy-collections.ts`. Se aplica la primera fila de la tabla que encaja, sin importar el orden de las materias del libro:

| Prioridad | Slug | Materias Thema (prefijos) |
|---|---|---|
| 1 | `latinoamericana` | Alguna `QD*` y algún calificador de lugar `1KL*` (México, Centroamérica y Sudamérica) o `1KJ*` (Caribe) |
| 2 | `estetica` | `QDTN` |
| 3 | `etica` | `QDTQ` (ética y moral) y `QDTS*` (filosofía social y política, teoría crítica) |
| 4 | `antigua` | `QDHA` (griega y romana) |
| 5 | `moderna` | `QDHH` (humanista), `QDHM` (Ilustración) y `QDHR1` (idealismo) |
| 6 | `contemporanea` | `QDHR3` (pragmatismo), `QDHR5` (fenomenología y existencialismo), `QDHR7` (estructuralismo y posestructuralismo) y `QDHR9` (analítica) |
| 7 | `ensayo` | `DNL` (ensayos) y `QDX*` (filosofía popular) |

El tema o el lugar pesan más que la época, y la época más que la forma. Por ejemplo, un libro sobre la ética de Aristóteles (`QDHA` + `QDTQ`) va a `etica`.

**Sin colección.** Un libro queda sin colección (`collection_slug: null`) si no encaja en ninguna fila. Es el caso de los que solo tienen `QD`, `QDH`, `QDT` o `QDHR` («desde 1800», que mezcla la época moderna y la contemporánea), de las tradiciones no occidentales (`QDHC`, `QDHK`, `QDHL`, `QDHP`), de la filosofía medieval (`QDHF`), de metafísica, epistemología, lógica o mente (`QDTJ`–`QDTM`) y de los libros sin Thema. Para que entren, una persona añade en Directus una materia más concreta. El valor anterior se borra: un `ficcion` heredado no se conserva.

**`nuevos` (Novedades).** Depende de la fecha, no de la materia, así que la regla nunca lo asigna. Si una persona pone `nuevos` en un producto, la reconciliación y la carga lo conservan. Calcular las novedades por fecha queda pendiente.

## Carga de los productos existentes

Los productos que se reconcilien a partir de este cambio ya reciben su colección. Para los que ya existen, una persona ejecuta la carga desde `apps/libreria/backend`, con las variables del entorno de destino. Un agente no la ejecuta.

```bash
# Simulación: muestra cada cambio (valor anterior → nuevo) y los totales por colección. No escribe.
npx medusa exec ./src/workflows/inventory-book/assign-philosophy-collections.ts

# Escritura: solo toca metadata.collection_slug de los productos de Filosófica que cambian.
npx medusa exec ./src/workflows/inventory-book/assign-philosophy-collections.ts apply
```

La carga solo usa `metadata.subjects`, que ya está guardado en Medusa: no llama a Akeneo ni a Directus. Conviene guardar la salida de la simulación, porque es el rollback: si hay que deshacer, se restaura el valor anterior de cada producto.

Cada fila del inicio necesita al menos 2 libros (`MIN_ROW_BOOKS` en `home-config.ts`). Los totales de la simulación muestran qué filas se verán.

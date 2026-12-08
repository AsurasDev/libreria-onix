# Enriquecimiento editorial: Python + Scrapy

Worker independiente para Directus. Una sola réplica, sin solapamiento de despliegues.

- `publisher_extractors`: relaciona editorial en texto (se normalizan acentos,
  mayúsculas y espacios) con `script_key`. Están instalados `anagrama_v1`, `asteroide_v1`, `periferica_v1`, `acantilado_v1`, `impedimenta_v1`, `seix_barral_v1`, `trotta_v1` y `abada_v1`.
  `enabled` permite activar o pausar una editorial. Nunca se evalúa código almacenado
  en Directus ni se aceptan URLs arbitrarias como destinos del crawler.
- `pending_books`: ISBN/editorial de ERPNext, estado de extracción, intentos,
  último resultado, fuente y enlace a la ficha ONIX.
- `book_extraction_runs`: historial por intento, fechas, estados y datos extraídos.

Estados: pending → processing → completed / error / interrupted. Para reintentar,
cambiar el estado de extracción del pendiente a pending. Error e interrupted no
se reintentan indefinidamente. La parada del servicio y el límite de 300 segundos
producen interrupted. Una ejecución sin señal durante 10 minutos se recupera como
interrupted en el siguiente ciclo, incluso tras un reinicio brusco.

CLI de extracción, sin escribir Directus:

```
python -m enrichment.scrape --publisher ANAGRAMA --isbn 9788433980830 --output book.json
```

CLI que extrae y carga ONIX (requiere que el ISBN exista en pendientes):

```
python -m enrichment.worker --publisher ANAGRAMA --isbn 9788433980830 --once
```

Configuración: DIRECTUS_URL, DIRECTUS_TOKEN (cuenta técnica por colecciones),
POLL_SECONDS=10 y PORT=8080. Docker ejecuta el worker continuamente y expone /health.

Anagrama: utiliza el buscador público que usa su web, verifica el ISBN de la ficha
JSON-LD y extrae título/subtítulo cuando constan, autores, traductores, formato,
páginas, fecha, colección, código editorial, sinopsis y URL de portada. Respeta
robots.txt, descarga de forma secuencial, espera entre solicitudes y limita
reintentos y tiempos. Solo accede a dominios Anagrama permitidos.

ONIX: books, book_identifiers (15 y 01), contributors y book_contributors (A01/B06),
organizations y book_organizations (01), book_values (fecha 01, páginas 11/03),
series/book_series, text_contents (03) y supporting_resources (portada 01).
No se infieren idioma, dimensiones, temas o disponibilidad si la fuente no los
identifica. La portada conserva la URL pública y se importa a archivos de Directus.
El precio editorial con IVA se conserva como evidencia de origen, no sustituye
los precios comerciales calculados en ERPNext ni se convierte en una oferta COP.

Las inserciones usan identificadores estables y búsqueda previa, de modo que un
reintento completa una escritura parcial sin duplicar relaciones. Solo rellena
campos vacíos y no reemplaza textos ya revisados. Los libros nuevos quedan draft,
active=false; el estado de publicación de libros existentes se conserva.

Una ejecución completed indica que finalizó la carga de los metadatos disponibles;
no equivale a publicación o a disponer de todos los campos posibles de ONIX.

Esquema/cuenta técnica: `setup-publisher-extractors.mjs`, retirado el 2026-11-07 con `test/integracion/production`; recuperable con `git show 23fb343:test/integracion/production/scripts/setup-publisher-extractors.mjs`.

## Validación de producción · 2026-10-06

Servicio Railway `Publisher-Enrichment` (`6b8bd6aa-1b40-4259-9e34-b7bb2a53a028`).
Deployment `d9be648e-f99e-4389-b63a-91611ebc87bb`: SUCCESS.

Ejemplo verificado: Las gratitudes, ISBN 9788433980830, ficha ONIX
`be645070-68dd-599d-9874-38366e135fe8` y pendiente
`58f4481c-1db5-49a0-aba0-33ed793e38ad`.
Las ejecuciones repetidas conservaron una ficha, dos colaboradores (autor y
traductor), una editorial, dos identificadores, dos valores (fecha/páginas), una
sinopsis, una portada y una colección. Se comprobó SIGTERM real: estado interrupted
registrado y reintento posterior completado por el servicio de Railway. El estado
editorial permaneció draft. Los siguientes libros también se completaron desde
Railway; el resto continúa en la cola, no se declara finalizado el catálogo entero.

Siete pruebas unitarias: registro de errores, interrupciones por ausencia de
señal, selección de extractor, dominios permitidos, ISBN exacto, idempotencia y
conservación de datos revisados. Pantallas de configuración e historial verificadas.

### Publicación con datos completos (prueba desde cero, 2026-10-06)

Con `AUTO_APPROVE_METADATA=1`, el extractor importa la portada en archivos de
Directus y aprueba la ficha editorial solo si tiene título, autor, sinopsis,
portada, páginas, formato y fecha. Los subtítulos, fotos de autores, logotipos,
temas y muestras no se inventan cuando la editorial no los facilita.
La aprobación editorial no basta para vender: Medusa requiere el pendiente
`completed`, la proyección habilitada de Akeneo con título/páginas/formato y
portada coincidentes, un precio ERPNext vigente y disponibilidad propia o
bajo demanda confirmada con plazo positivo. El perfil se identifica por
`metadata_workflow=publisher` en los snapshots de Celesa.

Si falla una condición, el producto permanece en borrador (`awaiting_sources`,
`awaiting_price` o `awaiting_availability`). Los reintentos también evalúan los
productos ya publicados. La portada importada se reutiliza por ISBN.
El servicio necesita read/create en `directus_files`; el lector Medusa necesita
read en `pending_books`. No se modifica el acceso administrativo de esas cuentas.

El CSV de Celesa no aporta disponibilidad ni costos/plazos de importación.
Estos datos deben confirmarse en ERPNext: no se interpretan importes ausentes
como costo cero ni se transforma `Desconocida` en disponibilidad confirmada.


## Perfiles de autores (Anagrama)

El extractor sigue la URL de cada autor declarada por la ficha del ISBN. Verifica
que el nombre de la página coincida y extrae la biografía, la imagen de autor y
su crédito fotográfico. No utiliza portadas como retratos ni completa datos que
no existan en la fuente. `authors[].profile_status` distingue completed, partial
y error; fuente y crédito quedan en extracted_data y en la descripción del archivo.

La biografía se guarda en `book_contributors.biography` (rol A01); el retrato,
en `contributors.image_file`. Solo se completan campos vacíos para preservar
ediciones manuales. Los archivos se reutilizan mediante la URL estable del autor.
La integración existente proyecta estos datos a las páginas de autor de Medusa.

Al iniciar, el worker identifica extracciones completed anteriores a
`author_profiles_version=1`. Completa un perfil de libro por ciclo, además de
continuar las nuevas cargas. Este backfill escribe su propio historial y no
cambia el estado de publicación ni el estado completed del libro. Los fallos
quedan en book_extraction_runs; se pueden reintentar con la ejecución habitual
por ISBN. No se afirma que una fuente sin retrato tenga un perfil completo.

El extractor también lee el `logo` de la organización Editorial Anagrama en los datos estructurados de cada ficha. Lo importa una sola vez a Directus y completa `organizations.logo_file` únicamente cuando está vacío. La integración existente publica el logotipo en las páginas de editoriales de Medusa. Se conserva la URL de origen en la descripción del archivo.


## Libros del Asteroide

`asteroide_v1` consulta el catálogo público de `www.librosdelasteroide.com/libros`,
localiza candidatos mediante el título original de Celesa (`pending_books.source_title`)
y exige coincidencia del ISBN en la pestaña **Papel**. No utiliza el ISBN de ebook
ni audiolibro para una edición física. Respeta robots.txt, un único acceso concurrente,
pausas y límites de tamaño/tiempo. Guarda fuente, portada, sinopsis con párrafos,
autores con biografía/retrato, traductores, páginas, mes de publicación y videos.
El mes se conserva en `publication_date_precision`; su fecha normalizada usa día 01.
No modifica metadatos curados, stock ni precios. Una edición ausente o sin datos
esenciales queda con error para revisión y no obtiene aprobación automática.

Ejemplo de comprobación sin escribir al catálogo:

```sh
python -m enrichment.scrape --publisher 'LIBROS DEL ASTEROIDE' \
  --title 'COMERAS FLORES' --isbn 9788410178595 --output /tmp/asteroide.json
```

Preparar el campo y la opción del extractor con `setup-publisher-extractors.mjs`
(retirado el 2026-11-07 con `test/integracion/production`; recuperable con `git show 23fb343:test/integracion/production/scripts/setup-publisher-extractors.mjs`); la nueva
asociación se crea desactivada hasta desplegar el código. El exportador de ERPNext
incluye el título original en las nuevas solicitudes. El acceso del ejecutor sigue
limitado a los scripts instalados; nunca ejecuta código introducido en Directus.

## Periférica

`periferica_v1` utiliza exclusivamente `www.editorialperiferica.com` y su búsqueda
pública de productos para localizar el título de Celesa. Acepta también la
redirección automática de una búsqueda con un único resultado. Verifica el campo
**ISBN** de la ficha física y no el campo **isbn ebook**; si hay varias ediciones,
prueba los candidatos hasta encontrar el ISBN exacto (máximo 12 fichas).

Guarda sinopsis con párrafos y texto en línea, portada, autora/autor, biografía y
retrato del perfil editorial correspondiente, traductor, colección, páginas,
mes de publicación, logo y videos cuando existen. Registra la precisión mensual
de la fecha. Los datos curados y las condiciones comerciales siguen conservándose.

```sh
python -m enrichment.scrape --publisher PERIFERICA --title 'CRUZ TORCIDA,LA' \
  --isbn 9788410171770 --output /tmp/periferica.json
```

Crear/actualizar el esquema con `setup-publisher-extractors.mjs` instala una única
asociación `PERIFERICA` (el nombre recibido del CSV) con `periferica_v1`, inicialmente
desactivada. Activarla después de desplegar. Las tildes y mayúsculas se normalizan
al comparar nombres; no hace falta crear otra asociación «Periférica».


## Acantilado

`acantilado_v1` busca por ISBN en `https://www.acantilado.es/` y verifica el
ISBN impreso en `.cont_datos`. Importa ficha técnica, colección, traductores,
sinopsis, portada y perfiles oficiales de autores. La fecha de primera edición
se extrae exclusivamente de las primeras cuatro páginas del extracto PDF oficial,
cuando su ISBN coincide; se conserva precisión mensual. No se usan fechas de
reimpresión, copyright ni de publicación de la página. Sin fecha verificable,
el registro queda para revisión. Robots, concurrencia y límites son compartidos
con los extractores existentes.

La asociación única es `ACANTILADO -`, tal como aparece en Celesa. Cada archivo
reemplaza la disponibilidad Celesa de esa editorial; no cambia otras editoriales,
proveedores ni existencias propias. Se mantiene la revisión completa previa y
la publicación mediante el flujo nativo ERPNext → Directus → Akeneo → Medusa.

```bash
python -m enrichment.scrape --publisher 'ACANTILADO -' \
  --isbn 9788495359926 --output /tmp/acantilado.json
```


## Impedimenta

`impedimenta_v1` busca el título original en la búsqueda oficial de productos de
`https://impedimenta.es/`, acepta la redirección a un resultado único y verifica
el ISBN en la tabla **VERSIÓN PAPEL** antes de guardar datos. Revisa hasta 12
candidatos, sin confundir ediciones especiales, ebooks o fichas externas.
Obtiene portada, sinopsis, colección, encuadernación, páginas, traductores,
autores con nombres en orden natural, biografía y retrato de la propia ficha.

La ficha web no muestra una fecha bibliográfica fiable. El outbox conserva los
datos originales del CSV en `pending_books.source_metadata`. Solo para este
proveedor, y solo si faltara una fecha editorial, el trabajador usa
`FECHA_EDICION` de Celesa cuando editorial e ISBN de origen coinciden con la
edición física verificada. Valida día/mes/año y deja procedencia e importación en
los datos extraídos; no deduce fechas de reseñas ni de WordPress. Datos inválidos
o ausentes siguen requiriendo revisión. No reemplaza fechas curadas existentes.

La asociación única es `IMPEDIMENTA`; se aplica la disponibilidad del archivo
completo únicamente a esa editorial y a Celesa, preservando otros proveedores y
stock propio. El outbox también envía a enriquecimiento los libros canónicos
vacíos, conservando su identidad por ISBN.

```bash
python -m enrichment.scrape --publisher IMPEDIMENTA \
  --title 'VERANO EN QUE MI MADRE TUVO LOS OJOS VERDES,EL' \
  --isbn 9788417553036 --output /tmp/impedimenta.json
```


## Trotta

`trotta_v1` pide la ficha oficial por ISBN en `https://www.trotta.es/libros/ficha/<ISBN>/`
(la web resuelve la ficha por ISBN e ignora el tramo intermedio), sin buscador ni
título. Antes de guardar datos exige que la ficha imprima ese mismo ISBN y que
ofrezca la edición en papel. Un 404 queda como error explícito: algunos EAN del CSV
de Celesa no tienen ficha (revistas, títulos retirados o reediciones con otro ISBN).

Obtiene título, subtítulo, autores, traductores, colección (solo `/colecciones/`, no
las bibliotecas de autor), páginas, encuadernación (tapa dura, cartoné o tela → BB),
portada ampliada, sinopsis y, de la ficha de cada autor, biografía y retrato. Las
personas de «Edición de» no se cargan: el escritor ONIX solo admite A01 y B06.

La fecha de la ficha es la de la impresión vigente. Solo se usa cuando la ficha dice
«1ª edición» sin reimpresiones (precisión mes); en reediciones y reimpresiones queda
vacía para revisión, como en Acantilado.

Trotta es exclusiva de Filosófica. El catálogo ONIX de Directus es compartido; la
librería la decide la carga de Celesa en ERPNext. La editorial `TROTTA` debe tener
**Librería exclusiva = filosofica** en `/desk/celesa-publisher`; con eso ERPNext
rechaza cualquier carga con filas de Trotta hacia Literaria al guardar, analizar e
importar. La asociación de Directus es `publisher_text = TROTTA`,
`script_key = trotta_v1`, `enabled = true`.

```bash
python -m enrichment.scrape --publisher TROTTA \
  --isbn 9788498790474 --output .local-quality/trotta.json
```


## Abada

`abada_v1` usa la tienda pública de Abada Editores (PrestaShop). Respeta robots.txt:
no usa el buscador (`/busqueda`, `controller=search`) ni `?order=`/`?n=`. Recorre la
categoría raíz `https://abadaeditores.com/2-inicio` (unas 7 páginas de 100 títulos,
límite 20) con concurrencia 1 y pausas, propone hasta 12 candidatos por el título de
Celesa y solo acepta la ficha cuya ficha técnica imprime ese mismo ISBN y que no es
un producto virtual. Un título de Celesa con erratas («LA DIVINIDAD COMEDIA») queda
como error explícito para revisión.

Obtiene título, autor (el «fabricante» de PrestaShop), páginas, encuadernación (tapa
dura, cartoné o tela → BB), portada `superlarge_default` y sinopsis (la descripción
larga; si está vacía, la corta). Las páginas de autor de Abada no tienen biografía ni
retrato, así que los autores quedan `partial`. La web no publica traductores, colección
ni fecha: la fecha se toma de `FECHA_EDICION` de Celesa con el mismo respaldo que
Impedimenta (EAN y editorial exactos; se descartan años anteriores a 1900).

Abada es exclusiva de Filosófica, como Trotta. La editorial `ABADA` debe tener
**Librería exclusiva = filosofica** en `/desk/celesa-publisher`. La asociación de
Directus es `publisher_text = ABADA`, `script_key = abada_v1`, `enabled = true`.
Al habilitarla, el worker toma los ISBN de `ABADA` que sigan en estado Pendiente
en `pending_books`. Para esos ISBN conserva el lote de origen y no requiere una nueva importación.

La migración de datos
[`register-abada-extractor.sql`](../catalogo-libros/schema/migrations/register-abada-extractor.sql)
registra la asociación directamente en PostgreSQL. Usa una conexión autorizada
a la base de Directus. Crea la asignación si falta y conserva una asignación
activa equivalente. Ante un conflicto, aborta sin modificar las filas existentes.

Para el despliegue, la persona operadora aplica el archivo desde la raíz del
monorepo en la conexión de PostgreSQL de Directus del entorno elegido.

```bash
psql -X -v ON_ERROR_STOP=1 -f apps/catalogo-libros/schema/migrations/register-abada-extractor.sql
```

Para incorporar otra editorial, incluye la migración que registra su nombre y
su `script_key` activo en el mismo cambio del extractor. Aplica y verifica la
migración como paso del despliegue, antes de activar el worker que la utiliza.

El arranque normal de `Publisher-Enrichment` también aprovisiona la asociación antes
de abrir `/health` cuando recibe `ABADA_DEPLOY_DIRECTUS_TOKEN`. Usa un token
de Directus con permisos de lectura y creación limitados a
`publisher_extractors`. Si la instancia admite reglas de validación por fila,
limita la creación a la asociación activa `ABADA` → `abada_v1`.

El log `abada_mapping_ready` confirma la asociación activa. Ante un conflicto
o error de Directus, el servicio registra `abada_mapping_failed` y termina
antes de anunciar disponibilidad. Sin el token registra `abada_mapping_skipped`
y sigue usando las asociaciones existentes. `python -m enrichment.abada --provision`
también permite ejecutar la misma comprobación de forma independiente.
La recuperación
de ISBN de lotes previos sigue el procedimiento de [operación](../../docs/operacion.md#retomar-los-lotes-de-filosófica-de-121-y-122).

```bash
python -m enrichment.scrape --publisher ABADA --title 'FILOSOFIA DE EL CAPITAL,LA' \
  --isbn 9788417301002 --output .local-quality/abada.json
```


## Seix Barral

`seix_barral_v1` utiliza el catálogo público de Seix Barral en PlanetadeLibros.
Respeta robots.txt: no consulta `textoBuscador` ni el buscador del sitio. El
índice inicial incluye 1.028 títulos de 52 páginas públicas filtradas por
`editoriales=9`. Solo almacena título y URL. El trabajador lo renueva cada día en
un proceso separado y con concurrencia 1 y pausas; una descarga incompleta no
sustituye el índice anterior. Una renovación fallida se reintenta después de una
hora. La caché temporal se publica mediante sustitución atómica y el paquete
incluye un índice de arranque. Los títulos nuevos pueden localizarse también en
la página pública de la editorial.

Las coincidencias de título (incluidos truncamientos y errores menores del CSV)
solo seleccionan candidatos. La ficha debe acreditar el ISBN exacto, editorial
Seix Barral y presentación física; se rechazan otras editoriales, ebooks y audio.
Las variantes de un mismo título también se validan por ISBN. No se publica por
coincidencia de título sola.

Recupera sinopsis completa desde los datos públicos JSON/UTF-8 React Flight de la
misma ficha, sin ejecutar scripts. Evita guardar el avance recortado que se ve
antes de pulsar «Leer más». Preserva párrafos y énfasis inline como texto.
Completa ficha técnica, colección, traductores, autores y perfiles/retratos. La
fecha es la bibliográfica explícita de la ficha oficial, conservando la del CSV
como dato original de Celesa. Si faltan datos esenciales, se mantiene revisión.
Los recursos solo admiten HTTPS y los dominios oficiales y CDN observados.

La asociación única es `SEIX BARRAL`, con `seix_barral_v1`. Se conserva la regla de
archivo completo por editorial para disponibilidad Celesa y el flujo nativo de
publicación y precios.

```bash
python -m enrichment.scrape --publisher 'SEIX BARRAL' --title COSAMALA \
  --isbn 9788432251436 --output /tmp/seix-barral.json
python -m enrichment.seix_catalogue --output /tmp/seix-barral-catalogue.json
```

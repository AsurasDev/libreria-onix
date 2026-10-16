# Enriquecimiento editorial: Python + Scrapy

Worker independiente para Directus. Una sola réplica, sin solapamiento de despliegues.

- `publisher_extractors`: relaciona editorial en texto (se normalizan acentos,
  mayúsculas y espacios) con `script_key`. Solo `anagrama_v1` está instalado.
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

Esquema/cuenta técnica: ../integration-tests/production/scripts/setup-publisher-extractors.mjs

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

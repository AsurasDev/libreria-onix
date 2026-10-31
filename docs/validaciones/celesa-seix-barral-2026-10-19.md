# Seix Barral: carga y extractor editorial

Archivo `busqueda_articulos (9).csv`: 703 filas válidas, sin errores,
EDITORIAL=SEIX BARRAL. SHA-256 original:
`11ae7a71a02d169c56ea2c2c764900cad97b37e9e0dc72fa8dfb65bac8b27610`.

Lote **CELESA-IMP-00017**, Importado: 703 artículos nuevos, 703 ofertas y costos
actualizados, 0 cambios de stock y 0 retiradas (primera carga). Verificación
nativa ERPNext: 703 ofertas Disponible, último lote 00017 y 0 bins de stock propio.
Maestro y asociación de extractor únicos para SEIX BARRAL.

Se aplica la disponibilidad de un archivo completo por editorial: futuros ISBN
ausentes de una carga válida dejan de estar disponibles únicamente en Celesa y
para esa editorial. Se conservan los libros, otros proveedores y existencias.
Archivos vacíos, mixtos o con errores impiden retiradas. Condiciones existentes:
PVP sin IVA EUR, importación de 2 EUR + 3.000 COP por ejemplar, cambio diario y
plazo de 15 días.

Extractor `seix_barral_v1`, fuente editorial oficial:
https://www.planetadelibros.com/editorial/seix-barral/9

El sitio restringe su buscador en robots.txt. Se utiliza exclusivamente el
catálogo público paginado con editoriales=9: índice inicial de **1.028 títulos,
52 páginas**, verificado completo. El trabajador lo actualiza cada día en un
proceso separado, con concurrencia 1, pausas y sustitución atómica. Se conserva el
índice anterior si falla la actualización y se reintenta después de una hora.
No ejecuta scripts ni usa la ruta restringida del buscador.

La comparación de título admite truncamientos y erratas menores del CSV solo
para localizar candidatos. Antes de aceptar datos verifica ISBN exacto,
editorial Seix Barral y presentación física. Rechaza ebooks, audiolibros y otras
editoriales, incluso si comparten título. Considera variantes del mismo libro
sin aceptar una edición por su título únicamente.

La página muestra inicialmente una sinopsis recortada. Se recupera el texto
completo de los datos públicos React Flight JSON/UTF-8 de esa misma ficha, sin
interpretar JavaScript. Conserva los párrafos, las palabras con énfasis inline y
los caracteres multibyte. Completa portada, autora/autor, biografía y retrato,
traductor, colección, presentación, páginas y fecha bibliográfica oficial.
Solo admite dominios oficiales y CDN observados, con HTTPS y controles de URL.

Validación:

- 68 pruebas de enriquecimiento aprobadas, con regresiones de las otras cinco
  editoriales y casos de ISBN, editorial, ebook, hosts, robots, caché, traductor,
  sinopsis completa con caracteres multibyte y rechazo de textos de otro libro.
- Índice real completo de las 52 páginas, sin usar el buscador.
- Extracción real de **Cosamala**, ISBN 9788432251436: Alana S. Portero,
  Biblioteca Breve, 272 páginas, rústica con solapas, perfil completo y sinopsis
  completa de 1.141 caracteres.
- Extracción real de **La intriga del funeral inconveniente**, ISBN 9788432249747:
  Eduardo Mendoza, 256 páginas, publicación 08/04/2026 y sinopsis completa.
- Extracción real de la ficha de **El hijo del oligarca**, ISBN 9788432251269:
  Patrick Radden Keefe, traducción de Javier Calvo Perales, 496 páginas y
  publicación 16/09/2026.

En Cosamala existe una diferencia de fecha: el CSV dice 30/09/2026 y la ficha
oficial dice **14/10/2026**. Se utiliza la fecha oficial para metadatos
bibliográficos; se conserva el CSV original y sus condiciones comerciales en
Celesa. No se deduce la publicación de la fecha de la página ni de una reseña.

Auditorías privadas: `.production-integration/seix-barral/`.

Deployment del extractor **a7689216-8fa0-4855-ae12-edc018954bdf**, SUCCESS.
Se activó la asociación SEIX BARRAL tras comprobar el despliegue. El servicio ERP
mantiene la versión ya validada con conservación del CSV original en la cola;
esta incorporación no necesitó desplegar ERPNext ni cambiar su esquema.

El outbox nativo terminó el envío en grupos de 20 (último grupo de 3,
siguiente lectura 0). Los 703 pendientes conservan datos originales de Celesa
con ISBN y editorial coincidentes. La aprobación real de Cosamala verificó
272 páginas, 1.141 caracteres de sinopsis completa, perfil de autora completado
y fecha oficial 14/10/2026. Akeneo recibió 1 producto correcto, sin fallos.
Repetir el análisis del CSV reutilizó el lote Importado 00017 sin duplicarlo.

Google Docs devolvió nuevamente 403 PERMISSION_DENIED en esta validación.
Se conserva el registro local sin modificar el documento ni solicitar acceso
a terceros.

La reconciliación nativa ERPNext / Medusa devolvió **ready**. Ficha pública:
https://www.literaria.com.co/producto/cosamala-alana-s-portero-isbn-9788432251436

La tienda mostró portada, autora, Seix Barral, 2026, 272 páginas, ISBN correcto
y la sinopsis completa (incluido el final). Precio **81.755 COP**, referencia
**20,10 EUR**, cambio diario del 19/10/2026 (**3.563,5671 COP/EUR**) y plazo de
**15 días**. Se mantienen las condiciones comerciales del CSV de Celesa.

Estado al cierre: {"pending": 702, "completed": 1}. La importación de
ofertas está completa; el enriquecimiento restante continúa en la cola
persistente habitual. No se afirma que los 703 títulos estén ya publicados.

Prueba real de bolsa completada: 0 → 1 artículo, ISBN 9788432251436 y subtotal
81.755 COP correctos; retirada posterior → 0 artículos y mensaje «Tu bolsa está
vacía». Sin compra ni cobro. Evidencias privadas `bolsa-validada.png` y
`bolsa-restaurada.png`.

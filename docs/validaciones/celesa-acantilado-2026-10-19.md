# Acantilado: carga y extractor editorial

Archivo `busqueda_articulos (7).csv`: 642 registros válidos, sin errores, todos con
EDITORIAL=`ACANTILADO -`. SHA-256 original:
`33f0fb4aa45c7fe9809428fe88771952eb44b6e87ce8538cac138194c835d46c`.

Lote **CELESA-IMP-00015**, Importado: 642 artículos nuevos, 642 ofertas Celesa,
0 movimientos de stock y 0 retiradas (primera carga). Maestro editorial y
asociación de extractor únicos, con el nombre recibido del CSV.

Archivo completo por editorial: los ausentes de futuras cargas válidas quedan
no disponibles únicamente en Celesa para esa editorial. Se preservan otros
proveedores, existencias propias y metadatos curados. Condiciones heredadas:
PVP sin IVA EUR, importación por ejemplar de 2 EUR + 3.000 COP, cambio diario y
plazo de 15 días. Archivos vacíos, mixtos o con errores no autorizan retiradas.

Extractor `acantilado_v1`: búsqueda por ISBN en https://www.acantilado.es/ y
coincidencia exacta con el ISBN impreso. Recupera portada, sinopsis con párrafos,
autores y sus perfiles/retratos oficiales, traductores, páginas, colección,
encuadernación, logo y videos presentes. Solo dominios oficiales HTTPS, robots.txt,
concurrencia 1, pausas y límites de tiempo y tamaño compartidos con los extractores
anteriores.

Las fichas HTML no proporcionan fecha bibliográfica. El extractor descarga el
extracto PDF oficial, lee sus primeras cuatro páginas y exige el mismo ISBN y
una fecha explícita de **primera edición**. Se conserva precisión mensual. No
reemplaza la fecha por una reimpresión, copyright o publicación de la página.
Sin evidencia suficiente, conserva el registro para revisión y evita publicarlo.

Validación realizada:

- 46 pruebas aprobadas, incluidas las regresiones de Anagrama, Asteroide y Periférica.
- 8 pruebas del parser Celesa aprobadas.
- Extracción real de **Momentos estelares de la humanidad**, ISBN 9788495359926:
  Stefan Zweig, traducción de Berta Vias Mahou, 312 páginas, octubre de 2002.
  El extracto también menciona septiembre de 2021 como reimpresión; se descartó
  esa fecha para la primera edición.
- Extracción real de **Erietta**, ISBN 9791387964214: Clara Pastor, 240 páginas,
  mayo de 2026, con ISBN 979 verificado y fecha desde su extracto oficial.
- ERPNext: 642 ofertas Disponible, último lote 00015, 0 bins de stock propio.
- Deployment `3968ba3c-caee-47df-bdbe-9173a8c8186d`, SUCCESS y healthcheck aprobado.
- El registro de Periférica que se interrumpió al desplegar, ISBN 9788410171435,
  fue devuelto a Pendiente sin alterar los errores de fuente ya identificados.

Auditorías y evidencias privadas: `.production-integration/acantilado/`.

El documento Google solicitado devolvió 403 PERMISSION_DENIED en el conector;
el navegador confirmó «Necesitas acceso». No se modificó ni se envió una
solicitud de acceso a terceros. Se conserva este registro local para su traslado.

Recorrido nativo comprobado con **Momentos estelares de la humanidad**:
Directus → Akeneo (1 producto correcto, 0 fallos) → snapshot ERPNext / Medusa,
que devolvió **ready**. Ficha pública:
https://www.literaria.com.co/producto/momentos-estelares-de-la-humanidad-stefan-zweig-isbn-9788495359926

La tienda mostró portada, autor, editorial, año 2002, 312 páginas, ISBN correcto,
precio **85.497 COP**, referencia **21,15 EUR**, cambio diario del 19/10/2026
(**3.563,5671 COP/EUR**) y entrega estimada de **15 días**. Prueba real de bolsa:
0 → 1 artículo, mismo ISBN y subtotal 85.497 COP → retirada correcta → 0 artículos.
Sin compra ni cobro. Evidencia: `bolsa-validada.png` en el directorio privado.

La importación de ofertas está completa. El enriquecimiento del resto de los
libros sigue la cola persistente habitual; no se afirma que los 642 estén ya
publicados. La creación de productos y su disponibilidad siguen exclusivamente
el flujo nativo y sus controles de metadatos y condiciones comerciales.

Conciliación final: el outbox procesó las 642 ofertas en grupos de 20 (último
grupo de 2, siguiente lectura 0). Inicialmente generó 638 pendientes porque
cuatro ISBN ya tenían un libro canónico vacío, inactivo y en borrador. Se
verificaron estos estados antes de incorporar los cuatro a la misma cola de
extracción, con sus datos originales de oferta y título, sin eliminar ni duplicar
los libros canónicos. ISBN: 9788416011452, 9788415277927, 9788419958419 y
9791387964122. El extractor reutiliza los libros por ISBN y conserva datos curados.

Estado final de los 642 pendientes: {"pending": 641, "completed": 1}.

# Periférica: carga y extractor editorial

Archivo `busqueda_articulos (6).csv`: 268 registros válidos, sin errores, todos con
EDITORIAL=PERIFERICA. SHA-256 original:
`f199ea2c97a029e7c1b15e56b95bab2f3ea7a48ab2f290c236f7d7141c0c759b`.

Lote **CELESA-IMP-00014**, Importado: 268 artículos nuevos, 268 ofertas Celesa,
0 movimientos de stock y 0 retiradas (primera carga de esta editorial). Repetir el
archivo reutilizó el lote 00014. El maestro de editoriales contiene PERIFERICA.

Mantiene la estrategia de archivo completo por editorial: ausentes de futuras
cargas válidas quedan no disponibles únicamente en Celesa para esa editorial;
se conservan otros proveedores y stock propio. Condiciones existentes de Celesa:
PVP sin IVA EUR, importación por ejemplar de 2 EUR + 3.000 COP y plazo de 15 días.

Extractor `periferica_v1`, asociación única PERIFERICA en Directus. Solo admite
el dominio oficial, respeta robots.txt y limita concurrencia a una petición,
con pausas, límites de tamaño y tiempo. La búsqueda del título puede redirigir a
una ficha única. Si hay varias ediciones, verifica la coincidencia del ISBN físico;
no confunde el ebook ni acepta una edición distinta por compartir título.

Datos: portada, sinopsis con párrafos, autor y perfil/imagen, traductor, colección,
páginas, fecha con precisión mensual, logo y videos si la fuente los incluye.
No sobrescribe datos curados ni publica cuando faltan metadatos esenciales.

Validación:

- 40 pruebas del extractor aprobadas, incluidas las de Anagrama y Asteroide.
- 8 pruebas del parser Celesa aprobadas.
- Extracción real de **La cruz torcida**, ISBN 9788410171770: Sally Carson,
  traducción de Jesús González Yumar, 352 páginas, marzo de 2026 y perfil completo.
- Extracción real de **La librería ambulante**, ISBN 9788492865505: ficha de la
  edición correcta (febrero de 2012, 184 páginas), descartando la otra edición.
- Producción ERPNext: 268 ofertas Disponible, último lote 00014 y 0 bins de stock.
- Deployment del extractor: `a7b94437-3eb9-4fae-9c49-55848c2d76b2`, SUCCESS.

Auditorías y evidencias privadas en `.production-integration/periferica/`.
La importación de ofertas está completa; la extracción de metadatos se procesa
mediante la cola habitual y no equivale a afirmar que los 268 libros estén publicados.

Recorrido real comprobado: La cruz torcida pasó a Akeneo (1 producto correcto,
0 fallos), y la reconciliación nativa Medusa devolvió **ready**. Ficha pública:
https://www.literaria.com.co/producto/la-cruz-torcida-sally-carson-isbn-9788410171770

Precio observado: 76.945 COP, referencia 18,75 EUR, cambio diario 19/10/2026 y
entrega estimada 15 días. Añadir a bolsa pasó de 0 a 1 artículo; se retiró el
ejemplar de prueba y volvió a 0, sin compra ni cobro. La primera retirada
encontró un error transitorio de red; recarga y reintento completaron la retirada.

El envío inicial de 268 pendientes en una petición agotó el tiempo del cliente.
La operación se reintentó mediante el outbox nativo en grupos de 20, verificando
primero los ISBN existentes para evitar duplicados. Los 268 pendientes quedaron
registrados con su título fuente. No se alteró el código de ERPNext para ello.

Estado de la cola al cerrar la validación: {"pending": 263, "completed": 3, "error": 1, "processing": 1}.

Excepción de fuente identificada: **Europeana**, ISBN 9788410171947. La ficha
editorial contiene el campo Publicación vacío. Se conservó en estado Error para
revisión por falta de `publication_date`; no se inventó una fecha ni se utilizó
la fecha de publicación de la página web como fecha bibliográfica. Los restantes
metadatos extraídos y los datos originales del CSV siguen disponibles.

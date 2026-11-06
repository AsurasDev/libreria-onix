# Libros del Asteroide: carga y extracción editorial

Implementado y desplegado el 18 de octubre de 2026 (America/Bogota).

## Regla de catálogo

Cada archivo nuevo representa toda la disponibilidad de una editorial en Celesa.
La editorial se obtiene de EDITORIAL si todas las filas coinciden. Un ISBN ausente
en el archivo queda **No disponible** únicamente en las ofertas Celesa de esa
editorial. Se conservan libros, metadatos curados, stock propio y otros proveedores.
Si reaparece, su oferta vuelve a Disponible. Archivos vacíos, mezclados o con
filas inválidas bloquean la retirada. La repetición no crea artículos duplicados.

## Archivo suministrado

- `busqueda_articulos (4).csv`: Windows-1252, separador `;`, 357 filas válidas y 0 errores.
- SHA-256 original: `245807e9d5e348000a47f1160123e057eb9f65a8bcc4ed2717d2105459e67354`.
- Editorial única: LIBROS DEL ASTEROIDE.
- Lote definitivo: **CELESA-IMP-00013**, Importado, 357 ofertas disponibles,
  0 retiradas (primera carga de esta editorial), 0 movimientos de stock.
- La carga convierte el archivo a UTF-8 antes de enviarlo: Frappe detectaba una
  codificación incorrecta y cambiaba Ñ por Ń. Se verificó «PUNTO DE ARAÑA» en ERPNext.
- Lotes 00011 y 00012 conservan las primeras aplicaciones anteriores a corregir
  la codificación; 00013 actualiza las mismas 357 ofertas y artículos. 00010 solo
  quedó revisado. No se duplicaron artículos ni ofertas; se conserva la auditoría.
- Condiciones iguales a las cargas Celesa anteriores: PVP base de PRECIO S/IVA,
  importación por ejemplar 2 EUR + 3.000 COP, cambio diario y plazo de 15 días.
- El archivo contiene una bolsa de tela Nora Ephron (ISBN 9788410178489): no tiene
  ficha bibliográfica validada y no debe publicarse como libro.

## Extracción

Nuevo `asteroide_v1`, asociado y activado en Directus. Busca el título original del
proveedor en el catálogo oficial, pero exige coincidencia del ISBN en la pestaña
**Papel** antes de guardar. No confunde ebook o audiolibro con edición impresa.
Recupera portada, sinopsis con párrafos, autores y sus perfiles/retratos, traductor,
páginas, mes de publicación, logo y videos. La precisión mensual queda registrada
en los datos extraídos; la fecha normalizada usa el día 01.

No sobrescribe contenido curado. Los libros con fuentes incompletas o sin ISBN
impreso coincidente quedan para revisión. La publicación conserva los controles
habituales de metadatos aprobados, PIM, precio y disponibilidad confirmada.

## Validación

- 32 pruebas unitarias del extractor, 18 de integración ERP pura/políticas y
  8 del parser aprobadas.
- 20 comprobaciones en documentos nativos ERPNext locales, con rollback:
  catálogo completo, normalización/editorial inferida, activación, retirada
  acotada, preservación de otras editoriales/artículos/stock, repetición,
  reaparición, archivos inválidos y puente de disponibilidad.
- Repetir el archivo ya normalizado reutilizó CELESA-IMP-00013.
- Producción: 357 ofertas, 357 disponibles, último lote 00013, 0 bins de stock propio
  creados y texto «PUNTO DE ARAÑA» conservado. Nuevo catálogo completo por defecto: 1.
- «Comerás flores», ISBN 9788410178595, completó Directus → Akeneo → inventario
  nativo Medusa; reconciliación **ready**. Página pública con portada, autora,
  sinopsis completa, páginas, video y precio **78.665 COP**, importación 15 días.
- Añadir a la bolsa en el navegador real incrementó la bolsa de 1 a 2 artículos.
  El ejemplar de validación se retira al terminar; no se realiza compra ni cobro.
- La importación de las 357 ofertas está terminada. La extracción y publicación
  del resto del catálogo continúa por la cola activa; no se declara que los 357
  registros ya estén publicados.

## Operación y versiones

- Extractor: deployment `1535ea1d-0726-46ca-bfd6-cf01205c7d36`, SUCCESS.
- ERPNext: deployment `4456cbd9-bc9e-46f4-82a3-8f5cefde150d`, SUCCESS.
- Campo `pending_books.source_title`, exportador y asociación de editorial instalados.
- Backup nativo de base/archivos anterior al despliegue y copia externa guardados
  bajo `.production-integration/asteroide/` (carpeta privada ignorada por Git).
- En esa carpeta se conservan auditorías de importación/repetición, verificación
  ERP, sincronización PIM, reconciliación Medusa, estados de cola y capturas.

Página de ejemplo:
https://www.literaria.com.co/producto/comeras-flores-lucia-solla-sobral-isbn-9788410178595

Última observación de la cola al cerrar la validación: 9 extracciones completas,
1 en proceso, 346 pendientes y 1 artículo no bibliográfico señalado para revisión.
El documento original de Google recibió el registro al final; se comprobó que
conserva todo el texto previo y las dos imágenes originales.

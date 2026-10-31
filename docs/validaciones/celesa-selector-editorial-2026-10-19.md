# Editorial seleccionable en la carga Celesa

El campo Editorial del catálogo pasa de texto libre a un enlace nativo al maestro
Celesa Publisher. Incluye búsqueda, selección y alta rápida de una editorial nueva
con su nombre. La lista se administra en `/desk/celesa-publisher`.

La instalación migra editoriales de cargas y ofertas anteriores. Mantiene una
identidad normalizada para impedir duplicados por espacios, mayúsculas o tildes.
Los nombres visibles se conservan. La importación sigue comprobando que toda la
columna EDITORIAL corresponda a la selección antes de retirar ofertas ausentes.

Validación local realizada sobre documentos nativos ERPNext con rollback:

- 20 comprobaciones previas del catálogo y su disponibilidad por editorial.
- 8 comprobaciones del selector, creación, nombre visible, identidad, duplicados,
  enlace de importación, correspondencia del archivo y conservación del historial.
- 18 pruebas de políticas/exportador ERP y 8 del parser aprobadas.

La creación de la editorial no instala automáticamente un scraper. La extracción
web continúa utilizando únicamente los extractores instalados y habilitados.

Backup nativo previo y copia externa privada en
`.production-integration/publisher-selector/`. Despliegue ERPNext:
`b595cf73-3c9a-46b7-85de-95670c93ecab`.

Producción verificada: deployment SUCCESS; campo Link al maestro; Anagrama y
Libros del Asteroide disponibles; 8 cargas anteriores conservan enlaces válidos.
La prueba de navegador abrió el selector y su alta rápida con Nombre de la
editorial y Guardar, sin crear datos ficticios ni alterar el formulario del usuario.
Captura: `.production-integration/publisher-selector/nueva-editorial.png`.

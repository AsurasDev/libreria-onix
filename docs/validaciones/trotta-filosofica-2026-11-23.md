# Trotta: extractor y exclusividad de Filosófica

Fecha: 23 de noviembre de 2026. Validación local, sin Directus, ERPNext ni Railway compartidos.

## Extractor `trotta_v1`

La web de Trotta resuelve `/libros/<cualquier-tramo>/<ISBN>/` por ISBN, así que el
extractor pide la ficha directamente y verifica el ISBN impreso y el formato papel.
No usa título ni buscador. `robots.txt` responde 404 (sin restricciones); se mantienen
concurrencia 1, pausas y el agente de catálogo de los demás extractores.

Comprobaciones reales de solo lectura:

- CLI `enrichment.scrape` con 9788413643472 (Cartas filosóficas) y 9788498790474
  (Ser y tiempo): título, autor con retrato, páginas, colección, portada y sinopsis.
  Fecha solo en la primera (1ª edición); la segunda es 3ª edición, 7ª reimpresión.
- 9788413643571 (Echar raíces en el CSV): 404; la web publica la obra con
  9788498795325. Error explícito «Trotta no tiene una ficha publicada para este ISBN».
- Muestra de 30 EAN del CSV `busqueda_articulos (10).csv`: 28 con ficha. Sin ficha:
  9771138463807 (revista Bandue) y 9788481643206 (fila del CSV sin datos).

## Exclusividad por librería

El catálogo ONIX es compartido; la librería la fija la **Librería de destino** de cada
Celesa Import. Celesa Publisher incorpora **Librería exclusiva** (vacío, literaria o
filosofica). Si está definida, ERPNext rechaza la carga hacia otra librería:

- al guardar, si la editorial seleccionada es exclusiva de otra librería;
- al analizar, revisar e importar, si cualquier fila del CSV pertenece a una
  editorial exclusiva de otra librería, aunque no se haya seleccionado editorial.

Pendiente de una persona tras desplegar: en `/desk/celesa-publisher`, poner
TROTTA con Librería exclusiva = filosofica; en Directus, crear la asociación
`TROTTA → trotta_v1` habilitada. Revisar también si ya existen artículos de Trotta
en Literaria: la regla impide cargas nuevas, no reasigna stock existente.

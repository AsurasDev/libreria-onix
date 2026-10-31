# Impedimenta: carga y extractor editorial

Archivo `busqueda_articulos (8).csv`: 359 registros válidos, sin errores, todos
con EDITORIAL=IMPEDIMENTA. SHA-256:
`0f19d10d680388accdba23e1ff43470967a5e7265e4d9b1709205f55376a2002`.

Lote **CELESA-IMP-00016**, Importado: 359 artículos nuevos, 359 ofertas,
359 costos actualizados, 0 cambios de stock y 0 retiradas (primera carga). Asociación única de editorial IMPEDIMENTA
con el extractor `impedimenta_v1`. Se conserva la estrategia de un catálogo
completo por editorial: futuras cargas válidas retiran la disponibilidad Celesa
solo de los ISBN ausentes de esa editorial. No eliminan libros, otros proveedores
ni existencias propias. Archivos vacíos, mixtos o con errores bloquean retiradas.
Condiciones heredadas: PVP sin IVA EUR, 2 EUR + 3.000 COP por ejemplar,
cambio diario y plazo de 15 días.

La búsqueda oficial de https://impedimenta.es/ se hace por título y verifica
exactamente el ISBN de **VERSIÓN PAPEL** antes de aceptar datos. Puede haber
varias ediciones o una redirección directa al único producto. Recupera portada,
sinopsis con párrafos y texto en cursiva bien unido, traductores, colección,
páginas, encuadernación y perfiles oficiales de los autores, incluidos biografía
y retrato. Solo admite dominios oficiales HTTPS, respeta robots.txt, pausas,
concurrencia 1 y límites existentes.

Las fichas y extractos revisados no muestran una fecha bibliográfica completa.
No se usan fechas de reseñas, del sitio WordPress, copyright ni premios. El CSV
sí aporta FECHA_EDICION. El outbox nativo conserva el catálogo original como
`pending_books.source_metadata`; el trabajador solo admite ese dato para
Impedimenta si ISBN y editorial coinciden con el pendiente y la ficha física
extraída. Valida una fecha real DD-MM-AAAA y conserva fuente e importación.
No sustituye fechas editoriales ya extraídas ni datos curados del catálogo.
Sin fuente válida, mantiene revisión y no publica de forma automática.

Se corrigió además la omisión de borradores canónicos vacíos en el outbox:
se enriquecen reutilizando el mismo ISBN, sin duplicar libros ni pendientes.

Validación:

- 53 pruebas de enriquecimiento aprobadas, incluidas las cuatro editoriales previas.
- 20 pruebas unitarias de la integración ERP aprobadas, incluidas procedencia del CSV,
  borradores vacíos, idempotencia y respuesta perdida.
- 8 pruebas del parser Celesa aprobadas.
- Extracción real de **El verano en que mi madre tuvo los ojos verdes**,
  ISBN 9788417553036: Tatiana Țîbuleac, traducción de Marian Ochoa de Eribe,
  256 páginas, rústica y perfil completo.
- Extracción real de **Cuando seas feliz, golpea tú primero**, ISBN 9791387641962:
  misma autora, 264 páginas, cartoné; se verificó el ISBN 979.

Antes del despliegue ERPNext: backup nativo de base y archivos y copia externa
privada de los cuatro ficheros, verificada (6.692.639 bytes; SHA-256
`f189455e786414a3ae89a5e22631d42ca7ceed3f65faa434f9fcda229127d274`).
Deployments: ERPNext `700c0a0d-7f1f-40f5-a26f-48def584c144`;
Publisher-Enrichment `bd5e22ab-3904-49fc-9332-610f0855c9c5`.

Auditorías privadas: `.production-integration/impedimenta/`.
Google Docs devolvió nuevamente 403 PERMISSION_DENIED en esta validación.
Este registro local conserva el trabajo sin modificar el documento ni solicitar
acceso a terceros. Ambos deployments terminaron en SUCCESS, con healthchecks
aprobados. El registro de Periférica activo antes del despliegue finalizó
correctamente; no fue necesario reencolarlo.

El CSV contiene 356 fechas válidas y tres vacías, que requieren revisión
bibliográfica y no se completan por suposición:

- BABA YAGA PUSO UN HUEVO — ISBN 9788417553395
- DAMAS OSCURAS — ISBN 9788417115302
- PROMESA DE KAMIL MODRACEK,LA — ISBN 9788415130420

ERPNext confirmó 359 ofertas Disponible, último lote 00016 y 0 bins de stock
propio. El outbox terminó en 18 grupos (17 de 20 y uno de 19, siguiente lectura
0). Los 359 pendientes conservan ISBN y editorial coincidentes en los datos
originales; no se omitió ningún ISBN ni se requirió reparar borradores a mano.

El primer pendiente completó extracción y aprobación. Se verificó en producción
la fecha **2019-03-04**, fuente **Celesa: FECHA_EDICION**, importación
**CELESA-IMP-00016**, vinculadas al ISBN 9788417553036. La sincronización nativa
con Akeneo terminó con 1 producto correcto y 0 fallos.

La reconciliación nativa ERPNext / Medusa devolvió **ready** para el ISBN de
prueba, sin crear productos por una ruta alternativa. Ficha pública:
https://www.literaria.com.co/producto/el-verano-en-que-mi-madre-tuvo-los-ojos-verdes-tatiana-tibuleac-isbn-9788417553036

La tienda mostró portada, autora, editorial, 2019, 256 páginas, ISBN correcto,
precio **87.208 COP**, referencia **21,63 EUR**, cambio diario del 19/10/2026
(**3.563,5671 COP/EUR**) y entrega estimada de **15 días**.
Repetir el análisis del mismo CSV reutilizó el lote Importado 00016, sin crear
un lote duplicado ni volver a importar artículos.

Estado al cierre: 359 pendientes registrados con datos originales verificados;
1 completado y 358 en espera en la cola persistente habitual. Esto no equivale
a afirmar que los 359 títulos estén publicados.

Prueba real de bolsa completada: 0 → 1 artículo, ISBN 9788417553036 y subtotal
87.208 COP correctos; retirada posterior → 0 artículos y mensaje «Tu bolsa está
vacía». Sin compra ni cobro. Evidencias privadas `bolsa-validada.png` y
`bolsa-restaurada.png`.

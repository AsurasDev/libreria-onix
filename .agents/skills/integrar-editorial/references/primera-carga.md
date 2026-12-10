# Evidencia de primera carga

Registra editorial canónica y alias, destinos, scraper/versiones, SHA del código y del CSV, ID de recepción, lotes por destino y fecha/hora de Bogotá. Conserva originales y derivados fuera de Git. Si la revisión es por muestra, especifica criterio y tamaño y no la presentes como revisión de todo el fondo.

| Etapa | Evidencia exigida |
|---|---|
| Archivo manual | Encabezados/codificación, filas totales, editoriales, ISBN válidos/duplicados/errores; cobertura completa solo con evidencia independiente |
| n8n | Ejecución del workflow 05, editoriales identificadas y respuesta ERP; no decisiones de destino en el workflow |
| ERPNext | Asociación vigente, un lote por destino, análisis por fila, aplicación y reintento sin duplicados; retiros de ausentes solo en Celesa, con stock local y otros proveedores preservados |
| Directus | Para un ISBN nuevo, petición única en pending_books desde el outbox nativo con editorial/alias, metadatos fuente y lote ERP correctos; después, mismo ISBN físico y recursos con fuentes, campos curados preservados y estado bibliográfico |
| Akeneo | Mismo identificador y atributos pertinentes sincronizados; estado habilitado cuando corresponda |
| Medusa | Producto/canal correspondiente a cada destino, precio COP, variantes e inventario correctos; ficha compartida sin duplicar metadatos |
| Tienda por destino | Buscar ISBN, abrir edición exacta y comprobar editorial, precio, disponibilidad y plazo en días hábiles; probar también exclusión de destinos no asociados |

Registra esperado/observado, URL, hora y resultado por etapa: aprobado, pendiente, discrepancia o inconcluso. No declares publicado por existir la ficha en Directus ni por un despliegue SUCCESS. El enriquecimiento sigue siendo por demanda de ISBN; activar una asociación no significa importar todo el sitio editorial.

Usa una ventana de propagación acordada; si falta, documenta 60 minutos y comprueba al inicio y a los 5/15/30/60 minutos, retomando solo los hitos futuros. Evita esperas bloqueantes largas. Un fallo de acceso no acredita que el dato esté ausente. Busca una incidencia equivalente antes de reportar un bug interno, e identifica la última etapa donde se confirmó el cambio. Celesa es un sistema externo: no propongas modificar su aplicación por fallos de exportación.

El informe final incluye enlaces a PR, validaciones y pantallas; totales recibidos, aceptados, rechazados, aplicados, enriquecidos y publicados por editorial/librería, sin sumar categorías incompatibles. Detalla lo que falta y quién debe actuar. Nunca uses stock ficticio ni compras reales en producción para cerrar la validación.

En QA incluye una segunda recepción que actualice el PVP de un ISBN ya publicado. Comprueba el cálculo nativo con la tasa vigente y su propagación al precio de Medusa y de la ficha. Conserva metadatos y destinos. Usa datos controlados; no alteres precios reales en producción para simular el caso.

Las recepciones automáticas aceptan las filas válidas y registran las rechazadas con su línea original, ISBN y motivo. El original es el catálogo disponible por editorial/librería: los ausentes quedan no disponibles solo en Celesa, preservando stock local y otros proveedores. Un ISBN válido presente en una fila rechazada por otro dato conserva su disponibilidad; no se adivina un ISBN mal formado. Repetir el original no debe reaplicar retiros contra un catálogo posterior. Probar estas condiciones y la indisponibilidad en Medusa con servicios reales.

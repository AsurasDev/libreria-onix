# Validación de la primera carga y resultado

Usa esta referencia al diseñar las pruebas y antes de declarar una incorporación completada. Sigue [el contrato de calidad](../../../../test/quality/README.md) y [la operación productiva](../../../../docs/runbooks/production.md); verifica los comandos y requisitos de la rama base actual.

## QA y gates

Comprueba primero procesos, servicios y espacio disponible. Usa el aislamiento previsto por el gate y no limpies recursos de otra sesión. Una falta de Docker o dependencia se informa como bloqueo concreto, sin omitir las pruebas exigidas ni reiniciar servicios compartidos para desbloquearlas.

Para la incorporación ejecutable, selecciona con la política de impacto los componentes, contratos y recorridos realmente afectados. Comprueba al menos los comportamientos pertinentes:

| Caso | Resultado que debe observarse |
|---|---|
| Editorial nueva y alias comprobados | n8n identifica lo que contiene el original; ERP acepta la identidad y aplica su asociación, sin destino implícito. |
| Editorial desconocida, destinos vacíos o exclusividad contradictoria | Bloqueo explicado antes de cambios comerciales; ninguna ruta paralela en n8n. |
| Una editorial en dos tiendas existentes | Lotes/ofertas/identidades comerciales separados, bibliografía compartida y precios/canales por destino; no se publica en una tercera tienda. |
| ISBN inválido o duplicado; precio inválido con ISBN válido | Filas aceptadas procesadas, originales/rechazos trazables y sin retiro por excluir una fila del derivado. |
| Catálogo parcial frente a completo | El parcial conserva omitidos; el completo solo retira ausentes acreditados de Celesa en su editorial/destino, manteniendo stock local y otros proveedores. |
| Reentrega y reinicio tras avance parcial | Se reutilizan recepciones/lotes según la clave nativa, sin duplicar productos, extracciones o descuentos; se retoma desde el avance confirmado. |
| Extractor nuevo y aprovisionamiento repetido | Edición exacta, campos reales, límites/robots respetados; asociación única y conflictos explícitos. |
| Error de fuente o propagación | No se aprueba contenido incompleto ni se confirma como éxito un fallo transitorio; el mecanismo normal conserva el avance y puede recuperarse. |
| Datos previos curados y coexistencia local/Celesa | Metadatos, stock físico, reservas y ofertas fuera del alcance permanecen conservados. |

Estas son pruebas de comportamiento, no instrucciones para duplicar todas las suites. Usa QA para fallos inducidos, reentregas y reservas; servicios propios reales para integración, sin credenciales productivas. En producción solo usa datos reales y lecturas autorizadas; no provoques fallos, compras, reservas, stock ficticio ni estrés.

Para la creación de esta skill Markdown, valida estructura, referencias y recorrido de decisiones; las pruebas de aplicaciones no aplican. Si se añaden helpers ejecutables o cambia una aplicación, esa excepción deja de cubrir el cambio. Un validador de frontmatter no prueba integración ni publicación.

## Evidencia de aplicación y propagación

Guarda un registro privado por issue, huella, editorial y destino bajo `.local-quality/`; incluye origen, IDs de recepción/lote, etapa, muestras, expectativas, comprobaciones y siguiente paso. Al reanudar, lee ese registro y el estado real antes de crear o aplicar algo. Conserva la distinción entre etapa preparada y ejecutada; no repitas un lote aplicado para actualizar su verificación.

Comprueba la versión desplegada mediante los mecanismos de lectura existentes y verifica la aplicación real en ERPNext. Después recorre con el mismo ISBN:

| Etapa | Evidencia mínima pertinente |
|---|---|
| ERPNext | Estado de recepción/lote, filas y rechazos, tienda, oferta, precio COP vigente, disponibilidad y políticas esperadas. |
| Directus | Ficha y procedencia, asociación editorial/extractor, ejecución y completitud actual; no aprobar datos incompletos. |
| Akeneo | Mismo libro y atributos que debían propagarse; registra fallos de acceso sin sustituirlos por una suposición. |
| Medusa | Producto/variante únicos en el canal correcto, estado público, precio y disponibilidad/origen coherentes; conservar inventario/reservas. |
| Tienda pública de cada destino | Catálogo y ficha exacta como visitante, portada cargada, bibliografía, precio COP, botón/estado de compra y etiqueta de 15 días hábiles para Celesa. |

Para una incorporación nueva fija las muestras antes de empezar: tres ISBN válidos distintos, o todos si hay menos. Usa el primero, central y último del orden original para que otro agente pueda reproducir la selección. Si hay varios tipos de cambio, añade casos que cubran altas, actualización o retiro cuando existan. En una incidencia conserva sus ISBN originales; no los sustituyas por libros fáciles. Si un caso no puede completarse, permanece como retenido/pendiente y, si añades otro, informa ambos resultados.

Cuadra el conjunto completo por ISBN y destino cuando las consultas lo permitan; las tres páginas son comprobación visual adicional. Si solo puedes comprobar una muestra, informa su tamaño y el total sin afirmar que se auditó todo. Separa filas originales, ISBN únicos, ofertas por tienda, metadatos completos y productos realmente publicados; un CSV con varias tiendas puede generar más ofertas que filas.

Registra fecha/hora en `America/Bogota`, URL, valores esperados y observados, fuente y alcance de cada consulta. Un precio del día anterior o un contador histórico del lote no prueba el precio actual. Un caché de verificación vencido se registra como tal y se contrasta con consultas actuales; no se fuerza otro import ni una recuperación reservada para refrescarlo.

## Espera acotada y fallos

Acuerda o recupera la ventana de propagación documentada para la carga; si no existe usa 60 minutos desde su aplicación real, dejando explícito ese valor de referencia. Comprueba al inicio y a los 5, 15, 30 y 60 minutos mientras sigan dentro del plazo, y al vencimiento si es distinto. Al retomar, consulta de inmediato y continúa en el siguiente hito futuro, sin fingir comprobaciones pasadas. Si no hay una hora fiable de aplicación, registra esa limitación. Finaliza la espera cuando se cumpla la condición, sin observadores duplicados o indefinidos.

Dentro de la ventana distingue pendiente de sincronización, contenido retenido y fallo de acceso. Al vencer, documenta el resultado parcial/inconcluso y el siguiente paso, sin declarar completada la publicación. Un bloqueo no impide terminar diagnósticos independientes. No atribuyas un timeout a una carrera, CPU o base de datos sin cuerpo de error y secuencia que lo acrediten; conserva trazas sanitizadas y distingue hipótesis de causa confirmada.

Si un fallo propio requiere corrección, busca una issue equivalente y vincúlala a la incorporación; crea otra solo para una causa distinta y reproducible. Los problemas de acceso o datos de Celesa se documentan como dependencia externa, sin prometer modificar su portal. Aplica los estados de bugs de AGENTS: tras fusión y validación productiva pendiente, In Review; fallo persistente confirmado, Ready; resultado inconcluso conserva revisión. Los estados de la incorporación siguen su progreso real, sin sobrescribir decisiones posteriores del equipo.

## Informe final y cierre de GitHub

Guarda en `docs/validaciones/` un informe por incorporación, con enlace a la issue y fecha; el nombre debe distinguir corridas/editoriales si comparten día. Mantén CSV y evidencia sensible en privado. El informe y el comentario final deben incluir:

- Editorial, destinos, huella del archivo y cobertura acreditada o no comprobada; recepciones y lotes reutilizados/creados.
- Implementado, desplegado, verificado, pendiente y bloqueado por componente y destino, con PR/commit y siguiente acción responsable cuando dependa de otra persona.
- Conteos de recibidas, aceptadas, rechazadas, duplicadas, ISBN únicos, enriquecidas completas, retenidas, publicadas, actualizadas y retiradas; usa «no medido» cuando corresponda. No sumes categorías superpuestas como si fueran excluyentes.
- Pruebas y checks con resultado exacto: aprobado/salida 0, VERIFY_FAIL o VERIFY_ENV. Explica los no aplicables; nunca los presentes como ejecutados.
- ISBN originales y enlaces de las muestras públicas, hora, precio/disponibilidad/plazo previstos y observados. Para un retiro, compara también la URL anterior y una ficha de control.
- Datos preservados, reintentos y límites de la evidencia; distingue estado coincidente de transición causada por el lote.

Comenta el resultado en la issue, vincula los PR y verifica la lectura posterior. Conserva abierta una incorporación parcial o inconclusa; no cierres por tener solo código fusionado o metadatos completos. Si se cumplieron los criterios acordados, registra evidencia, cierra y comprueba estado/Project. Las filas retenidas conocidas requieren explicación explícita y no se cuentan como publicadas. No cierres otras incidencias o seguimientos por cerrar esta incorporación.

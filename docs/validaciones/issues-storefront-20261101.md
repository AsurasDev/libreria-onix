# Correcciones de la auditoría funcional y visual

El usuario autorizó corregir los bugs de GitHub por prioridad, delegar a Claude y comprobarlos con Playwright antes de publicar. Claude preparó las correcciones; el coordinador revisó los cambios y ejecutó las verificaciones contra los servicios propios reales del Compose de calidad. Los cambios compartidos se aplican a Literaria, Filosófica y Segundazo, conservando sus diferencias de marca y funcionalidades.

## Alcance

| Issue | Corrección |
| --- | --- |
| #4 · P1 | Una pila coordina los diálogos: solo el superior atiende Tab/Escape; al cerrar se recuperan foco, fondo y scroll. |
| #10 · P1 | Perfil, direcciones y pedidos se consultan sin caché privada. Las rutas de cuenta comprueban de nuevo la identidad y muestran login con sesión vencida. |
| #3 | El filtro de búsqueda se valida contra los resultados de cada consulta; un filtro vacío no oculta coincidencias de la consulta nueva. |
| #5 | La bolsa conserva su interfaz e informa del rechazo al superar stock local; corrección previa 014bbac, incluida en las regresiones de integración. |
| #6 | Las variantes de Bogotá con puntuación se reconocen tanto en ficha como en bolsa. Se amplía la corrección previa 1cb7d80 a la estimación por línea. |
| #7 | El callback de Google muestra errores conocidos y cancelación con texto fijo; conserva el regreso al checkout y descarta detalles del proveedor. |
| #8 | El catálogo conserva filtros, orden y vista en su URL; cantidad cargada y posición se restauran desde una instantánea validada de sesión. |
| #9 | Los filtros y controles de vista exponen su estado mediante `aria-pressed` y grupos accesibles. |
| #11 | Cada etiqueta de perfil y direcciones está asociada a un campo; los formularios simultáneos tienen identificadores distintos. |
| #12 | Se envía `address_name` en altas/ediciones y se solicita explícitamente al listar direcciones: Medusa no lo incluye por defecto. |
| #13 | Un celular vacío se envía como `null`; los campos ausentes del formulario conservan su valor. |
| #15 | El menú móvil no acepta clics antes de hidratar; el cierre depende de cambios reales de ruta y conserva Escape/foco. |
| #14 | Hallazgo durante Playwright: el formulario de edición desbordaba sobre Agregar dirección. La tarjeta editada ocupa la fila y campos/botones se ajustan al ancho. |
| #2 · B1/B2 | La introducción se revela desde el primer encuadre. Las fuentes incluyen el eje óptico `opsz` del original. |

Los ajustes editoriales/visuales A1–A4 y las features F1/F2 de #2 quedan separados de los bugs. No se retiran Guardados ni el menú móvil, ni se cambian silueta SVG, copy o énfasis editorial para forzar igualdad con un prototipo de contenido distinto. Su resolución posterior está en [literaria-ajustes-visuales-20261125.md](literaria-ajustes-visuales-20261125.md).

## Verificación previa al commit final

- 379 pruebas unitarias de las tres tiendas: 134 Literaria, 121 Segundazo y 124 Filosófica, aprobadas con el ajuste final de foco. TypeScript se repite al reconstruir QA y en el gate del nuevo HEAD.
- Playwright P1: 3/3, incluyendo teclado en 1280×900 y 390×844 y expiración real de un JWT de QA. Medusa acepta primero el token y después responde 401; seis rutas privadas vuelven al login sin filtrar perfil o direcciones.
- Playwright catálogo: 5/5, incluyendo cambio de consulta, estados accesibles y retorno desde una ficha con filtros/orden/vista/scroll conservados en ambos tamaños.
- Playwright cuenta/etiquetas: 5/5, incluyendo persistencia de etiquetas y vaciado del celular verificados en la API real; clics sobre etiquetas, dos formularios simultáneos y cancelación, en escritorio y móvil, sin clics forzados ni desbordamiento horizontal.
- Playwright inicio/menú: 7/7 (seis regresiones nuevas y la prueba móvil existente), incluyendo movimiento normal/reducido, fuentes con eje óptico y descarga lenta real de JavaScript.
- Diez referencias generadas únicamente con `make qa-baselines`, inspeccionadas y comprobadas mediante `make qa-visual`: 10/10. No se cambiaron tolerancias ni presupuestos.

Son 19 regresiones E2E nuevas; las comprobaciones anteriores proceden de ejecuciones independientes por familia. El gate posterior al commit debe ejecutarlas de nuevo junto con las pruebas existentes, contratos, integración real y rendimiento. Un resultado previo o una entrega de Claude no sustituye ese gate.

## Bloqueo encontrado por el primer gate

El gate de `a587b9e` se detuvo: las 18 regresiones nuevas entonces presentes pasaron, pero la prueba móvil existente no abrió el menú al primer clic. No se publicó ese intento. La repetición aislada y seis cargas con CPU normal/ralentizada pasaron, por lo que se investigó la intermitencia.

Retrasando únicamente los 13 scripts originales de Next, se comprobó que el HTML mostraba Menú habilitado antes de tener su manejador: el primer clic se perdía, al terminar la hidratación seguía cerrado y el segundo funcionaba. No se sustituyeron respuestas ni se simularon APIs propias. Esto queda registrado como #15.

Claude corrigió las tres tiendas: el botón permanece deshabilitado hasta estar listo y el menú se cierra por cambios reales de ruta, sin un efecto de montaje que pueda revertir una apertura. No se demuestra cuál mecanismo exacto originó el primer fallo del gate. La prueba existente se conserva sin cambios; una nueva prueba E2E mantiene los scripts reales en espera, exige un control deshabilitado, libera su descarga y comprueba apertura con un clic, Escape y foco. Ambas pasan contra la reconstrucción corregida. El gate completo debe repetirse en el nuevo HEAD.

## Restauración del foco al terminar la carga inicial

El recorrido completo posterior aprobó 80/80, pero su recibo fue rechazado por una edición concurrente de PROGRESS.md de otro trabajo. Se creó una copia Git independiente dentro de `.local-quality/` para aislar la validación, conservando las notas paralelas sin incorporarlas al arreglo.

Esa ejecución detectó un fallo intermitente de #4 al cerrar el último diálogo en móvil. La instrumentación nativa de `HTMLElement.focus` reprodujo tres fallos en nueve recorridos: en todos los fallos se enfocaba Buscar antes de abrir el buscador y antes de cualquier Escape; al cierre final no se llamaba a focus y el fondo ya no estaba inerte. El efecto inicial de Shell con `open=false` consumía una captura realizada antes de vaciar ese efecto. No era un intento fallido de enfocar un elemento todavía inerte.

Claude añadió un helper puro de transición y quince unitarias. Shell y WishlistProvider restauran únicamente tras abierto→cerrado; el montaje cerrado no consume la captura nueva. La pila modal, sus efectos y las E2E originales se conservan. Las repeticiones reales y el gate de la copia aislada deben aprobar este nuevo HEAD antes de publicarlo. La evidencia queda en `claude/focus-evidence.json` y `validated-checkout/.local-quality/reports/focus-debug/`.

## Comparación con el original

La referencia conserva los 21 archivos originales, etags y SHA256 del proyecto Claude Design `019e2912-e7b5-7656-8e52-62b855bf1765`. Con el mismo Chrome, escala 1, idioma es-CO y tamaños 1280×900/390×844, se comparó un encuadre tipográfico idéntico del título con las fuentes realmente servidas:

| Tamaño | Anchura de caracteres original/corregida | Píxeles con delta RGB >16 |
| --- | --- | --- |
| Escritorio, fuente 281,6 px | 933,3125 / 933,3125 px | 0 |
| Móvil, fuente 85,8 px | 289,046875 / 289,046875 px | 0 |

La causa era la ausencia del eje óptico en los archivos descargados por next/font; no se compensó con escalas ni márgenes. La comparación del encuadre tipográfico elimina diferencias de posición y contenido ajenas a la fuente. **No certifica igualdad de toda la página**: siguen existiendo las diferencias de contenido y funciones documentadas en #2.

## Evidencia y publicación

Artefactos locales ignorados por Git en `.local-quality/issue-fixes-20261101/`: informes de Claude bajo `claude/`; JUnit, capturas, trazas y comparación bajo `reports/`; revisión de referencias en `reports/baseline-review.json`. Los artefactos no están adjuntos a GitHub y pueden incluir datos ficticios de QA. Las pruebas reproducibles sí quedan versionadas en `test/quality/tests/e2e/test_issue_*_regressions.py`.

La publicación se controla mediante el gate obligatorio `make qa-pr-check`, vinculado al HEAD y a la huella exacta del monorepo. Su recibo queda en `.local-quality/pr-receipt.json`; el registro final de gate, push, despliegues y comprobaciones públicas se conserva en `.local-quality/issue-fixes-20261101/release-state.json` y se comunica en las issues. No se debe modificar una fuente y reutilizar el recibo anterior.

QA usa exclusivamente servicios y credenciales ficticias locales. No se prueban cobros externos ni una autorización real de Google. Las comprobaciones públicas posteriores son anónimas; no se altera stock productivo para probar inventario.

## Compatibilidad del gate con permisos Linux (#16)

Las correcciones de las tiendas se publicaron desde `8345a86` después del gate local completo y las comprobaciones públicas. Su CI remoto aprobó el conjunto rápido y detectó un fallo al preparar n8n: tools generaba dos JSON privados como root y el importador, ejecutado como node, no podía abrirlos en el bindmount Linux. El montaje de Colima/macOS no revelaba esa diferencia de UID.

La preparación conserva `0600` y entrega los bytes capturados por una tubería a un proceso node no privilegiado. Este crea un temporal propio `0600` en un directorio `0700`, ejecuta el n8n real y limpia el temporal. Se propagan todos los fallos y no se incluyen payloads en argumentos o logs. La apertura directa de `/dev/stdin` se descartó tras fallar con el importador real; se lee el descriptor 0 sin reabrirlo.

Verificación previa al gate del ajuste: 16 unitarias del traspaso/error, preparación completa real aprobada y tres recorridos HTTP de n8n/Segundazo aprobados. La repetición en Linux remoto sigue siendo obligatoria. Este ajuste afecta exclusivamente a QA y documentación; el árbol Git `apps/` debe coincidir con el de la publicación `8345a86`. Los registros de gate, CI y coincidencia de fuentes se conservan en `release-state.json` y la issue #16.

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
| #14 | Hallazgo durante Playwright: el formulario de edición desbordaba sobre Agregar dirección. La tarjeta editada ocupa la fila y campos/botones se ajustan al ancho. |
| #2 · B1/B2 | La introducción se revela desde el primer encuadre. Las fuentes incluyen el eje óptico `opsz` del original. |

Los ajustes editoriales/visuales A1–A4 y las features F1/F2 de #2 quedan separados de los bugs. No se retiran Guardados ni el menú móvil, ni se cambian silueta SVG, copy o énfasis editorial para forzar igualdad con un prototipo de contenido distinto.

## Verificación previa al commit

- TypeScript y 355 pruebas unitarias de las tres tiendas: 126 Literaria, 113 Segundazo y 116 Filosófica; cero fallos en la reconstrucción QA.
- Playwright P1: 3/3, incluyendo teclado en 1280×900 y 390×844 y expiración real de un JWT de QA. Medusa acepta primero el token y después responde 401; seis rutas privadas vuelven al login sin filtrar perfil o direcciones.
- Playwright catálogo: 5/5, incluyendo cambio de consulta, estados accesibles y retorno desde una ficha con filtros/orden/vista/scroll conservados en ambos tamaños.
- Playwright cuenta/etiquetas: 5/5, incluyendo persistencia de etiquetas y vaciado del celular verificados en la API real; clics sobre etiquetas, dos formularios simultáneos y cancelación, en escritorio y móvil, sin clics forzados ni desbordamiento horizontal.
- Playwright inicio: 5/5, incluyendo movimiento normal/reducido y fuentes con eje óptico.
- Diez referencias generadas únicamente con `make qa-baselines`, inspeccionadas y comprobadas mediante `make qa-visual`: 10/10. No se cambiaron tolerancias ni presupuestos.

Son 18 regresiones E2E nuevas; las comprobaciones anteriores proceden de ejecuciones independientes por familia. El gate posterior al commit debe ejecutarlas de nuevo junto con las pruebas existentes, contratos, integración real y rendimiento. Un resultado previo o una entrega de Claude no sustituye ese gate.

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

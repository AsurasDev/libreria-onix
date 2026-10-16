# Validación de cambios y creación de PR

Antes de crear un pull request de esta librería o de uno de sus submódulos:

1. Sigue `quality/README.md`. Ejecuta `make qa-pr-check` después de guardar los cambios en commits; el gate exige pruebas unitarias existentes, contratos Python, integración real, E2E Playwright Python, comparación visual y presupuestos de rendimiento.
2. Crea el PR mediante `make pr PR_REPO=... PR_ARGS="--draft --fill"` (por defecto PR_REPO es este repositorio). No ejecutes directamente `gh pr create` para omitir el gate. La cobertura se amplía a `catalog` o `full` cuando cambian sus fronteras; las dependencias faltantes deben fallar.
3. Un resultado de otra revisión, un mock de un servicio propio, una referencia visual recién generada en CI o una prueba omitida no cuentan como aprobación. Las referencias visuales se actualizan únicamente con `make qa-baselines`, se inspeccionan y se guardan en el commit.
4. No uses credenciales ni servicios de producción en esta suite. No omitas validaciones por falta de Docker. Informa del bloqueo concreto.
5. No crees un PR si las fuentes cambiaron desde la validación. El recibo de `.local-quality/pr-receipt.json` es local, expira y se vincula a HEAD y al contenido de todos los repositorios.

El hook Git `pre-push` se instala con `make qa-hooks`. Git no tiene hook nativo `pre-pr`. La protección contra fusiones desde GitHub requiere marcar `quality-gate` como check obligatorio; se explica en la documentación.

# Validación de cambios y creación de PR

Antes de crear un pull request del monorepo:

1. Sigue `test/quality/README.md`. Ejecuta `make qa-pr-check` después de guardar los cambios en commits; el gate exige pruebas unitarias existentes, contratos Python, integración real, E2E Playwright Python, comparación visual y presupuestos de rendimiento.
2. Crea el PR mediante `make pr PR_ARGS="--draft --fill"` desde la raíz. No ejecutes directamente `gh pr create` para omitir el gate. La cobertura se amplía a `catalog` o `full` cuando cambian sus fronteras; las dependencias faltantes deben fallar.
3. Un resultado de otra revisión, un mock de un servicio propio, una referencia visual recién generada en CI o una prueba omitida no cuentan como aprobación. Las referencias visuales se actualizan únicamente con `make qa-baselines`, se inspeccionan y se guardan en el commit.
4. No uses credenciales ni servicios de producción en esta suite. No omitas validaciones por falta de Docker. Informa del bloqueo concreto.
5. No crees un PR si las fuentes cambiaron desde la validación. El recibo de `.local-quality/pr-receipt.json` es local, expira y se vincula a HEAD y al contenido del monorepo.

El hook Git `pre-push` se instala con `make qa-hooks`. Git no tiene hook nativo `pre-pr`. La protección contra fusiones desde GitHub requiere marcar `quality-gate` como check obligatorio; se explica en la documentación.

## Continuidad entre sesiones
- Al iniciar: lee PROGRESS.md antes de hacer cualquier cosa.
- Al terminar o antes de un cambio grande de contexto: actualiza PROGRESS.md (mueve tareas entre secciones, registra decisiones, deja el siguiente paso exacto).
- No marques una tarea como hecha si los tests o el lint fallan.

## Comandos sin avisos de permiso
- No escribas ni borres fuera del repo (ni `/tmp`): usa el scratchpad de la sesión o `.local-quality/`.
- Evita la sustitución de comandos `$(…)` y las comillas invertidas en comprobaciones; usa `grep -l … | xargs …` o pasos separados.
- Si un comando pedirá permiso, explica antes qué regla de `.claude/settings.local.json` no lo cubre.

# Métricas DORA

Los datos de entrega e incidentes se registran como campos del GitHub Project «Librerías Leviathan» (https://github.com/users/AsurasDev/projects/2) y se ven en sus gráficas de Insights. Las calcula `.agent-workflow/dora.py`, que se ejecuta desde `.github/workflows/dora.yml` con `PROJECT_TOKEN`.

## Qué se cuenta

| Concepto | Definición en este repositorio |
|---|---|
| Despliegue | PR fusionado en `main`. Railway despliega `main`, así que cada merge equivale a un despliegue. Un despliegue que Railway rechace por el healthcheck cuenta igual. |
| Incidente | Issue con la etiqueta `incident`. `smoke.yml` la pone sola cuando el smoke falla en producción; añádela a mano a cualquier otra issue de un problema en producción. |

## Campos del tablero

El workflow los crea la primera vez que se ejecuta.

| Campo | Tipo | Valor |
|---|---|---|
| `DORA` | selección | `Despliegue` o `Incidente`. |
| `Semana` | selección | Semana ISO del merge o de la apertura del incidente, por ejemplo `2026-W45`. Cada semana nueva se añade como opción. |
| `Lead time (h)` | número | Del primer commit del PR al merge. |
| `Recuperación (h)` | número | De la apertura del incidente a su cierre. Se vacía si se reabre. |

## Cuándo se actualiza

- Con cada push a `main`, el workflow revisa los commits que llegaron a la rama y registra solo los PR fusionados en ese push.
- Al abrir, etiquetar con `incident`, cerrar o reabrir una issue de incidente.
- El smoke que detecta un fallo en producción registra el incidente en DORA con el número de issue.
- A mano: Actions → `dora` → **Run workflow**. Sin indicar un número de issue, recalcula los PR fusionados e incidentes históricos.

## Gráficas y vistas en GitHub Projects

Las vistas **DORA · Semanal** y **DORA · Mensual** tienen una fila por período con PR fusionados, promedio de horas hasta merge, incidentes registrados y promedio de recuperación de los incidentes cerrados. Cada resumen usa la fecha de fusión del PR o de apertura del incidente en UTC. Las celdas de tiempo quedan vacías si no hay mediciones en el período.

El job `summaries` actualiza un borrador por período después de registrar entregas o incidentes. Estos resúmenes usan los registros del repositorio y no calculan tasas de producción sin datos que vinculen los despliegues y los incidentes.

En [Insights](https://github.com/users/AsurasDev/projects/2/insights), configura estas gráficas con los campos existentes.

| Gráfica | Filtro | Eje X | Valor |
|---|---|---|---|
| Entregas a main por semana | `DORA:Despliegue` | `Semana` | Número de PR fusionados |
| Tiempo medio hasta merge | `DORA:Despliegue` | `Semana` | Promedio de `Lead time (h)` |
| Incidentes abiertos | `DORA:Incidente is:open` | `Semana` | Número de issues |
| Incidentes cerrados | `DORA:Incidente is:closed` | `Semana` | Número de issues |
| Tiempo medio de recuperación | `DORA:Incidente is:closed` | `Semana` | Promedio de `Recuperación (h)` |

En una vista de tabla, filtra `DORA:Despliegue`, muestra el PR, `Semana` y `Lead time (h)`, y ordena las horas de mayor a menor para encontrar qué PR explican los picos. Si no hay issues etiquetadas, el dato es **0 incidentes registrados**.

## Validación en producción por servicio

Cada ejecución automática de [smoke](https://github.com/AsurasDev/libreria-onix/actions/workflows/smoke.yml) muestra el SHA, el estado de Railway y el resultado del smoke para backend, Literaria, Filosófica y Segundazo. Los incidentes de smoke incluyen el SHA y enlaces al despliegue y la ejecución.

Un merge registrado mide actividad de entrega. Para calcular una tasa real de fallos se necesitan despliegues de producción como denominador e incidentes asociados a esos despliegues como numerador.

## Límites conocidos

- El lead time de los PR que arrastran commits antiguos (por ejemplo, los que traen la importación inicial del monorepo) sale muy alto. A partir de PR con ramas cortas, la mediana es representativa.
- Un despliegue fallido en Railway que no abre issue `incident` no cuenta como fallo.

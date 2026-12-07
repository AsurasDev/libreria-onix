# Métricas DORA

Las cuatro métricas DORA se registran como campos del GitHub Project «Librerías Leviathan» (https://github.com/users/AsurasDev/projects/2) y se ven en sus gráficas de Insights. Las calcula `.agent-workflow/dora.py`, que se ejecuta desde `.github/workflows/dora.yml` con `PROJECT_TOKEN`.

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
- A mano: Actions → `dora` → **Run workflow** recalcula todos los PR fusionados y todos los incidentes. Úsalo la primera vez y si se pierde algún dato.

## Gráficas en Insights

Créalas una vez en https://github.com/users/AsurasDev/projects/2/insights con **New chart**. Cada gráfica tiene su propio filtro, que se escribe en la barra de arriba de la gráfica.

| Métrica DORA | Filtro | Diseño | Eje X | Agrupar | Eje Y |
|---|---|---|---|---|---|
| Frecuencia de despliegue | `DORA:Despliegue` | Columnas | `Semana` | — | Número de elementos |
| Lead time para cambios | `DORA:Despliegue` | Línea | `Semana` | — | Promedio de `Lead time (h)` |
| Tasa de fallo de cambios | `DORA:Despliegue,Incidente` | Columnas apiladas | `Semana` | `DORA` | Número de elementos |
| Tiempo de recuperación | `DORA:Incidente is:closed` | Columnas | `Semana` | — | Promedio de `Recuperación (h)` |

Insights no puede dividir, así que la tasa de fallo se lee en la gráfica apilada: incidentes de la semana entre despliegues de la semana.

## Límites conocidos

- El lead time de los PR que arrastran commits antiguos (por ejemplo, los que traen la importación inicial del monorepo) sale muy alto. A partir de PR con ramas cortas, la mediana es representativa.
- Un despliegue fallido en Railway que no abre issue `incident` no cuenta como fallo.

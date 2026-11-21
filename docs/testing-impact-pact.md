# Selección de pruebas por impacto y contratos Pact

La selección se calcula sobre el diff y la política versionada de la rama base. El plan enumera componentes, contratos, recorrido de integración y motivos. La política vive en `.agent-workflow/test_scope.py`.

| Plan | Comprobaciones |
|---|---|
| `review-only` | Revisión humana de documentos e instrucciones escritas |
| `harness` | Unitarias del harness con JUnit cuando solo se modifica su auxiliar DORA o se amplían sus unitarias conocidas |
| `component` | Comprobaciones propias de los componentes seleccionados y sus consumidores Pact disponibles |
| `integration` | Componentes y consumidores afectados, contratos Pact y recorrido real `core`, `catalog` o `full` |
| `full` | Validación completa para cambios compartidos, migraciones, configuración del gate o alcance desconocido |

Las rutas internas admitidas son explícitas. En tiendas incluyen componentes comunes, estilos y el hook de estado visual. En Medusa incluyen la interfaz administrativa y pruebas unitarias. Las rutas de clientes HTTP, checkout, bolsa, cuentas, API y reglas de inventario conservan su validación entre servicios. El código de un componente que carece de clasificación interna activa su recorrido de integración.

Los cambios mixtos acumulan componentes y sus dependencias. Una modificación de la API de Medusa incluye las tres tiendas consumidoras. Los workflows de n8n, pagos e inventario mantienen los recorridos completos. Las configuraciones de dependencias y las migraciones amplían la selección. La guarda de contenido de la rama base sigue detectando pruebas eliminadas, omisiones y alteraciones de comprobaciones.

Si falta la política en la rama base, no puede leerse la historia o no hay un diff identificable, el plan es completo. El PR que introduce esta política ejecuta la validación completa.

## Contratos disponibles

| Consumidor | Proveedor | Interacción | Código de prueba |
|---|---|---|---|
| Literaria | Medusa Store | Consulta anónima de catálogo con precios COP | `apps/libreria/frontends/literaria/tests/pact/consumer/` |
| Filosófica | Medusa Store | Consulta anónima de catálogo con precios COP | `apps/libreria/frontends/filosofica/tests/pact/consumer/` |
| Segundazo | Medusa Store | Consulta anónima de catálogo con precios COP | `apps/libreria/frontends/segundazo/tests/pact/consumer/` |
| Workflow ONIX de n8n | onix-sync | POST autenticado a `/sync/products/async` y aceptación 202 | `apps/integraciones/n8n/tests/pact/consumer/` |

Las tiendas ejecutan el mismo transporte `catalog-client.mjs` que usa su acción de servidor `listProducts`, con el SDK de Medusa fijado en la misma versión que las apps. Se conservan los filtros, la paginación, el orden estable y la separación entre caché pública y precios de cliente. Las pruebas existentes del catálogo usan ese transporte real.

Medusa verifica los contratos de las tiendas seleccionadas en `apps/libreria/backend/tests/pact/provider/`. Un cambio de la API compartida selecciona las tres tiendas. Los estados del proveedor seleccionan los libros, región y canales de los fixtures QA existentes. El contenedor exporta por stdout únicamente los campos públicos necesarios; se conservan los permisos 0600 y los JWT de clientes quedan excluidos. La verificación exige `QUALITY_TEST_ENV=docker-local-only` y un endpoint local.

n8n ejecuta en un contenedor desechable el JSON versionado de `01-onix-a-akeneo.json`. Se añaden únicamente identificadores de importación; sus nodos, expresiones y conexiones se conservan. El destino del nodo HTTP apunta al servidor Pact a través de variables QA. El test verifica el envío y la respuesta final del workflow, además del rechazo de una entrada sin autenticación. El contenedor y el directorio temporal se eliminan al finalizar.

onix-sync verifica ese contrato con su handler HTTP y cola reales en `apps/catalogo-libros/tests/pact/provider/`. El trabajo externo de sincronización se sustituye en esta prueba de contrato; Directus, Akeneo y su persistencia se comprueban en las integraciones existentes.

La cobertura inicial de Pact se limita a las cuatro interacciones de la tabla. Los demás endpoints, el webhook emitido por Directus, el workflow Segundazo, checkout, reservas, concurrencia, pagos y despacho conservan sus pruebas reales. El workflow Akeneo → Medusa retirado sigue protegido por sus pruebas existentes.

## Ejecución

Las herramientas están fijadas por `test/pact/package-lock.json`: Pact JS y el SDK Medusa. Los contratos generados quedan en `.local-quality/pacts/<SHA-del-checkout>/`. CI los publica como artefactos ligados al SHA del PR durante 14 días. Esta entrega usa artefactos de CI; Pact Broker queda para una adopción posterior.

```sh
make test-plan BASE=origin/main
make pact-deps
make pact-consumer PACT_PARTICIPANTS="literaria filosofica segundazo"

# Preparar los servicios y fixtures QA antes de verificar Medusa.
make qa-up QA_PATH=core
make pact-provider PACT_PARTICIPANTS="literaria filosofica segundazo"

# n8n ejecuta el workflow real en su propio contenedor.
make pact-consumer PACT_PARTICIPANTS=n8n
make pact-provider PACT_PARTICIPANTS=n8n
```

También hay scripts `test:pact` en los paquetes de las tiendas, Medusa, n8n y catálogo. Los consumidores y proveedores fallan si falta una dependencia, un contrato o el servicio requerido. Los contratos anteriores del participante se retiran antes de generarlos de nuevo.

`make qa-pr-check` ejecuta el alcance seleccionado y emite un recibo ligado a las fuentes y al plan confiable. Un recibo `component` enumera los componentes comprobados y no cubre un recorrido de integración. Un recibo documental tiene `passed: []` y requiere revisión humana. Un cambio de política base invalida la reutilización del recibo.

CI mantiene `quality-gate`, `verify-pr` y `verify-full`. Para componentes aislados, `quality-gate` ejecuta las comprobaciones seleccionadas y los otros checks esperan ese resultado. Para integración o validación completa, el gate genera los contratos consumidores al inicio, verifica onix-sync y después prepara los servicios reales para verificar Medusa. Los logs del contenedor n8n se conservan en los informes si falla. `verify-full` conserva la condición humana `ready-to-merge`.

## Worktrees

El runner QA monta el directorio común de Git en su ruta absoluta con acceso de lectura. Esto permite resolver el archivo `.git` de un worktree dentro del contenedor. El hook obtiene la raíz del worktree activo y su instalación utiliza una ruta relativa para compartir la configuración Git entre worktrees. Cada worktree conserva sus fuentes, contratos y evidencias en su propio `.local-quality/`.

El proyecto Compose existente sigue llamándose `literaria-quality`; dos gates completos no deben usarlo simultáneamente en el mismo daemon. El contenedor aislado de los tests Pact de n8n recibe un nombre UUID por ejecución.

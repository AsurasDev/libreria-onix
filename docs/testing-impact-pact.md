# Selección de pruebas por impacto y contratos Pact

La selección se calcula sobre el diff y la política versionada de la rama base. El plan enumera componentes, contratos, recorrido de integración y motivos. La política vive en `.agent-workflow/test_scope.py`.

| Plan | Comprobaciones |
|---|---|
| `review-only` | Documentos e instrucciones escritas; identificador histórico para pruebas de aplicación no aplicables |
| `component` | Comprobaciones propias de los componentes seleccionados y sus consumidores Pact disponibles |
| `integration` | Adaptadores, contratos y escenarios concretos de las fronteras afectadas |
| `blocked` | Requiere clasificar el cambio en la política de confianza antes de certificarlo |

Un cambio en estilos de Literaria selecciona esa tienda y su contrato consumidor. El selector de dirección añade Medusa y el checkout real de Literaria. Un cambio en el puente de inventario de ERPNext comprueba en la API pública de Medusa qué canal ve el ejemplar. El recorrido ONIX comprueba el webhook desde Directus, n8n y el estado final en Akeneo. El plan distingue componentes sujetos a cobertura de servicios necesarios para preparar los datos de prueba.

El componente de presentación `FilosoficaHome.tsx` y su prueba de categorías seleccionan las comprobaciones y el Pact consumidor de Filosófica. Los cambios en el cliente de catálogo, las rutas HTTP o `tests/pact/consumer/catalog.test.mjs` activan la integración con Medusa y la verificación del contrato del consumidor contra el proveedor real.

Las modificaciones mixtas se validan con la unión de sus componentes, servicios y casos. Una base sin política v2, un diff vacío o una ruta sin clasificación bloquean el gate. Para incorporar una frontera nueva, la rama base debe disponer primero de una regla revisada y de un escenario que observe su efecto.

**Cada flujo de n8n debe ejecutarse.**
- `WORKFLOW_ROUTES` asigna a cada flujo versionado de `apps/integraciones/n8n/workflows/` el recorrido que lo ejecuta en un n8n real. El flujo 02, ya retirado, queda fuera.
- Si un flujo cambia, algún escenario de ese recorrido tiene que llamar a cada uno de sus webhooks (`/webhook/<path>`). Si no lo hace, el plan se bloquea con «Flujo sin prueba que lo ejecute».
- Un escenario que ejecuta otro flujo del mismo servicio no cuenta. Así se escapó el fallo del agente del flujo 04: su ruta `onix-event` solo ejecutaba el flujo 01.
- En CI, el flujo y el escenario se leen del commit comprobado; en local, del árbol de trabajo.
- El Claude simulado del gate (`test/quality/scripts/fake-anthropic.mjs`) selecciona `thema-event`.
- `test/quality/compose.yaml` define los servicios de todos los recorridos. Por eso, al cambiarlo se ejecutan todos.

## Contratos disponibles

| Consumidor | Proveedor | Interacción | Código de prueba |
|---|---|---|---|
| Literaria | Medusa Store | Consulta anónima de catálogo con precios COP | `apps/libreria/frontends/literaria/tests/pact/consumer/` |
| Filosófica | Medusa Store | Consulta anónima de catálogo con precios COP | `apps/libreria/frontends/filosofica/tests/pact/consumer/` |
| Segundazo | Medusa Store | Consulta anónima de catálogo con precios COP | `apps/libreria/frontends/segundazo/tests/pact/consumer/` |
| Workflow ONIX de n8n | onix-sync | POST autenticado a `/sync/products/async` y aceptación 202 | `apps/integraciones/n8n/tests/pact/consumer/` |

Las tiendas ejecutan el mismo transporte `catalog-client.mjs` que usa su acción de servidor `listProducts`, con el SDK de Medusa fijado en la misma versión que las apps. Se conservan los filtros, la paginación, el orden estable y la separación entre caché pública y precios de cliente. Las pruebas existentes del catálogo usan ese transporte real.

Medusa verifica los tres contratos en `apps/libreria/backend/tests/pact/provider/`. Los estados del proveedor seleccionan los libros, región y canales de los fixtures QA existentes. El contenedor exporta por stdout únicamente los campos públicos necesarios; se conservan los permisos 0600 y los JWT de clientes quedan excluidos. La verificación exige `QUALITY_TEST_ENV=docker-local-only` y un endpoint local.

n8n ejecuta en un contenedor desechable el JSON versionado de `01-onix-a-akeneo.json`. Se añaden únicamente identificadores de importación; sus nodos, expresiones y conexiones se conservan. El destino del nodo HTTP apunta al servidor Pact a través de variables QA. El test verifica el envío y la respuesta final del workflow, además del rechazo de una entrada sin autenticación. El contenedor y el directorio temporal se eliminan al finalizar.

onix-sync verifica ese contrato con su handler HTTP y cola reales en `apps/catalogo-libros/tests/pact/provider/`. El trabajo externo de sincronización se sustituye en esta prueba de contrato; Directus, Akeneo y su persistencia se comprueban en las integraciones existentes.

La cobertura inicial de Pact se limita a las cuatro interacciones de la tabla. Los demás endpoints, el webhook emitido por Directus, el workflow Segundazo, checkout, reservas, concurrencia, pagos y despacho conservan sus pruebas reales. El workflow Akeneo → Medusa retirado sigue protegido por sus pruebas existentes.

## Ejecución

Las herramientas están fijadas por `test/pact/package-lock.json`: Pact JS y el SDK Medusa. Los contratos generados quedan en `.local-quality/pacts/`. El workflow de calidad publica las evidencias de los contratos seleccionados. Esta entrega usa artefactos de CI; Pact Broker queda para una adopción posterior.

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

`make qa-pr-check` ejecuta el alcance seleccionado y emite un recibo ligado a las fuentes y al plan confiable. El recibo de impacto incluye el plan y la huella del informe de cobertura. El documental registra `passed: []` y `review_required: false`. Un cambio de política base invalida el recibo.

Los checks automáticos son `quality-gate`, `unit-coverage-90` y `verify-pr`. Para solicitar la suite global, ejecuta `make verify-full` en un checkout limpio o selecciona **Actions → verify-full → Run workflow**. La ejecución manual exige cobertura de las doce aplicaciones y todos los recorridos globales.

## Worktrees

El runner QA monta el directorio común de Git en su ruta absoluta con acceso de lectura. Esto permite resolver el archivo `.git` de un worktree dentro del contenedor. El hook obtiene la raíz del worktree activo y su instalación utiliza una ruta relativa para compartir la configuración Git entre worktrees. Cada worktree conserva sus fuentes, contratos y evidencias en su propio `.local-quality/`.

El proyecto Compose existente sigue llamándose `literaria-quality`; dos gates completos no deben usarlo simultáneamente en el mismo daemon. El contenedor aislado de los tests Pact de n8n recibe un nombre UUID por ejecución.

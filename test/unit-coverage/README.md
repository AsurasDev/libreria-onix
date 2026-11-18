# Unitarias y cobertura del código propio

El objetivo es al menos **90 % de líneas por app**, incluyendo los archivos del
alcance que ninguna prueba ejecuta. No se mezclan dependencias upstream con el
código propio ni resultados de integración/E2E con la medición unitaria.
Las ramas se informan por separado; el 90 % de líneas no acredita 90 % de ramas.

```sh
make coverage-deps
make coverage-unit COVERAGE_APPS="catalogo enriquecimiento n8n monitoring mercadopago"
make coverage-unit                 # Todas las apps; falla mientras haya pendientes
```

Primero instala las dependencias de las apps que vayas a medir, como para sus
comandos `test:unit`. `coverage-deps` solo instala las herramientas de medición,
en directorios locales. No instala ni modifica servicios de producción.

En inventario se excluye también `integration_tests.py`: ese archivo contiene pruebas, no código productivo. La medición inicial lo había incluido por error en el denominador.

Los reportes quedan en `.local-quality/coverage/<app>/`: log de la ejecución,
contadores JSON, HTML y, para Node, LCOV. `summary.json` y `summary.md` registran
el resultado por app y el umbral. Un fallo de pruebas/herramientas o un informe
vacío impide acreditar cobertura, incluso si existe un reporte anterior.

## Alcances

| App | Fuente medida | Suite |
|---|---|---|
| backend | `apps/libreria/backend/src` | Jest `tests/unit/**/*.unit.spec.ts` |
| literaria, filosofica, segundazo | `src` de cada tienda | `tests/unit/*.test.mjs` |
| catalogo | `server.mjs`, `src` y `scripts` | `tests/unit/*.test.mjs` |
| mercadopago | `src` TS, mediante mapas del compilado | `tests/unit/*.test.cjs` |
| n8n | `safe-start.mjs` | `tests/unit/*.test.mjs` |
| monitoring | fuentes del agente, sin el bundle/vendor | `tests/unit/` |
| inventario | paquete `bookstore_imports` y scripts propios | Python unittest |
| enriquecimiento | paquete `enrichment` | Python unittest |
| gate | `test/quality`, `.agent-workflow` y `test/unit-coverage` | pytest unitario existente |
| pim | `src/Onix` | Pendiente: PHPUnit y driver PHP de cobertura |

Solo se excluyen declaraciones de tipos, archivos de pruebas, dependencias y
catálogos generados. Migraciones, scripts y código heredado incluido en nuestras
apps siguen en el denominador. El JSON de workflows n8n no tiene cobertura de
líneas: conserva sus validaciones funcionales en `tests/workflows` y Pact aparte.
Las pruebas originales de Medusa, ERPNext, Akeneo y Directus no están incluidas.

Las tiendas generan mapas al evaluar TS/TSX en VM; se conservan las assertions
existentes. Las pruebas de renderizado con Next sustituido son pruebas locales,
no una ejecución real de navegador. Aún falta comprobar la atribución completa
de todas las formas de carga antes de utilizar la línea base como gate en CI.

## Organización

- Las unitarias de cada app están bajo `tests/unit`.
- La integración propia está bajo `tests/integration` y no entra en esta medición.
- Los Pact permanecen bajo `tests/pact/{consumer,provider}`.
- Los workflows JSON n8n se validan bajo `tests/workflows`.
- La integración entre apps, E2E, visuales y rendimiento siguen en `test/quality`.
- `smoke` es un marcador de selección, no una carpeta nueva.

En Medusa el antiguo comando `test:integration:modules` solo ejecutaba casos
unitarios de módulos. Se conserva como alias de `test:unit:modules`; no se presenta
como una suite adicional de integración. La integración HTTP real mantiene su
runner y su configuración bajo `tests/integration`.

## Estado de la adopción

La medición es estricta: no se aplica un umbral menor a las apps pendientes y no
se activó un check de CI que declare conseguido el 90 % global. Backend, tiendas,
inventario, gate y PHP requieren trabajo adicional. La preparación de CI y los
umbrales obligatorios se completarán con las suites y la instrumentación; el
objetivo global todavía no está terminado.

# Unitarias y cobertura del código propio

El objetivo es al menos **90 % de líneas, ramas y funciones por app**,
incluyendo los archivos del alcance que ninguna prueba ejecuta. No se mezclan
dependencias upstream con el código propio ni resultados de integración/E2E
con la medición unitaria. PIM activa `--path-coverage` y obtiene líneas, ramas
y funciones directamente del reporte nativo de `php-code-coverage`; Clover se
conserva como artefacto interoperable, pero no es la fuente de ramas.

```sh
make coverage-app-deps
make coverage-deps
make coverage-unit COVERAGE_APPS="catalogo enriquecimiento n8n monitoring mercadopago"
make coverage-unit                 # Todas las apps; falla mientras haya pendientes
```

Primero instala las dependencias de las apps que vayas a medir, como para sus
comandos `test:unit`. `coverage-deps` instala en directorios locales las herramientas
de medición y `requests`, que necesitan las unitarias de recepción ERP en un
runner limpio. No instala ni modifica servicios de producción. El job de integración
de CI instala también estos requisitos en su intérprete aislado, porque los
reportes descargados no contienen las dependencias de Python.

En inventario se excluye también `integration_tests.py`: ese archivo contiene pruebas, no código productivo. La medición inicial lo había incluido por error en el denominador.

Los reportes quedan en `.local-quality/coverage/<app>/`: log de la ejecución,
contadores JSON, HTML y, para Node, LCOV. `summary.json` y `summary.md` registran
el resultado por app y el umbral. Un fallo de pruebas/herramientas o un informe
vacío impide acreditar cobertura, incluso si existe un reporte anterior.

## Observabilidad de ramas

`summary.json` conserva `branches.total`, `branches.covered` y
`branch_percent` por aplicación. `summary.md` los muestra en una columna
separada. Un denominador cero se informa como `N/D`, con una razón explícita;
no se convierte en 100 % ni se sustituye con el porcentaje de líneas. El campo
`branch_minimum` vale 90 y tanto el runner como el recibo local comparan los
contadores crudos. Cualquier aplicación medida por debajo de 90 % —o con
denominador vacío— falla cerrada, incluido PIM.

Medición global inicial sobre este runner apilado en `4ca91d4` (los valores
sirven como línea base para los PR siguientes):

| App | Ramas cubiertas/total | Porcentaje |
|---|---:|---:|
| backend | 1271/1569 | 81.01 % |
| literaria | 3459/4417 | 78.31 % |
| filosofica | 3365/4265 | 78.90 % |
| segundazo | 3205/4069 | 78.77 % |
| catalogo | 613/686 | 89.36 % |
| mercadopago | 131/163 | 80.37 % |
| n8n | 34/35 | 97.14 % |
| monitoring | 119/135 | 88.15 % |
| inventario | 411/550 | 74.73 % |
| enriquecimiento | 391/496 | 78.83 % |
| gate | 526/638 | 82.45 % |
| pim | 12/12 con Xdebug path coverage | 100.00 % |

En PIM, Clover continúa emitiendo `conditionals=0`, por lo que no se usa para
decidir el gate de ramas. PHPUnit genera además su objeto de cobertura nativo
con `--path-coverage`; un helper cargado dentro de la misma imagen consulta los
contadores de `php-code-coverage`. Esa fuente reproducible registra 13/13
líneas, 12/12 ramas y 3/3 funciones. Un objeto sin path coverage o cualquier
denominador vacío falla cerrado.

Los tres storefronts ejecutan TS/TSX mediante un loader de pruebas. Ese loader
emite CommonJS sin `esModuleInterop` y normaliza el namespace de dependencias en
su `require`; así conserva imports default y nombrados sin generar
`__importDefault`/`__importStar`. Esos helpers contenían decisiones que V8
atribuía mediante sourcemaps a imports, firmas y JSX de `src`, inflando el
denominador con ramas que no existían en TypeScript. No se excluye ningún
archivo ni se ignora ninguna rama de fuente.

El recolector elimina también los rangos V8 crudos de la ejecución anterior y
ejecuta los archivos unitarios de cada storefront con concurrencia uno. La
selección de pruebas y fuentes es la misma; se evita que transformaciones de
procesos paralelos o artefactos obsoletos compitan al consolidar un mismo path.
Los tests que necesitan evaluar un módulo compilado reutilizan el loader común,
en vez de publicar un segundo sourcemap incompatible para esa fuente.

Antes de invocar c8, `storefront_loader_guard.mjs` compila un fixture con un
import y un condicional real. El guardrail rechaza helpers de import generados,
verifica que el sourcemap conserve la fuente TS y ejecuta ambos outcomes del
condicional. Esto falla cerrado si una modificación vuelve a introducir ramas
de transpile o pierde ramas reales.

Dos mediciones completas consecutivas confirmaron denominadores de ramas
estables: 4028 para Literaria, 3924 para Filosófica y 3729 para Segundazo. Los
conteos cubiertos fueron 3549/3548, 3462/3463 y 3297/3297 respectivamente. Por
tanto, la corrección elimina el denominador artificial. La variación residual
de un outcome cubierto en Literaria/Filosófica permanece documentada, pero ya
no puede acercar ninguna tienda al límite: al activar el gate, y después de
retirar contratos que solo cargaban módulos, quedaron en 3959/4257 (93.00 %),
3854/4148 (92.91 %) y 3622/3911 (92.61 %) respectivamente. Cada resultado final
se repitió dos veces de forma consecutiva.

## Observabilidad de funciones

`summary.json` conserva `functions.total`, `functions.covered` y
`function_percent` por aplicación; `summary.md` muestra la dimensión en una
columna separada. Jest y c8 aportan los contadores de funciones de Istanbul, y
PHPUnit/Xdebug aporta `methods` y `coveredmethods` desde Clover. Para Mercado
Pago, el runner rechaza un reporte que todavía contenga archivos de `dist`
después de aplicar los source maps, porque contar a la vez `src` y `dist`
duplicaría código propio en el denominador.

`coverage.py` no expone un denominador de llamadas a funciones equivalente al
de Istanbul o Clover. Para las aplicaciones Python, `python_functions.py`
compila estáticamente todos los módulos propios del alcance, sin importarlos, y
extrae funciones, métodos, `async`, funciones anidadas y lambdas. Así, los
módulos que la suite nunca importa también permanecen en el denominador. Solo
se omiten los frames implícitos que Python crea para comprensiones y expresiones
generadoras, además de pruebas, dependencias, cachés y wrappers generados.

Durante cada suite, `sys.setprofile` y `threading.setprofile` registran llamadas
cuya ruta, primera línea, nombre y huella de code object coinciden con el
inventario. Inventario ejecuta dos suites; sus artefactos de llamadas se unen
antes de calcular el porcentaje. El resultado reproducible queda en
`function-inventory.json`, `function-calls-*.json` y
`function-coverage.json`. Un artefacto ausente, obsoleto o asociado a otro
inventario falla cerrado; nunca se reutilizan líneas como sustituto.

En cualquier formato, un denominador de funciones igual a cero es `N/D`, no
100 %, y falla cerrado. `function_minimum` vale 90: tanto el runner como el
validador del recibo comparan los contadores crudos de líneas y funciones. Una
fila solo queda `passed` si ambas dimensiones alcanzan su mínimo sobre el mismo
HEAD limpio.

Medición global al activar el gate de funciones:

| App | Funciones cubiertas/total | Porcentaje |
|---|---:|---:|
| backend | 421/461 | 91.32 % |
| literaria | 848/941 | 90.12 % |
| filosofica | 840/930 | 90.32 % |
| segundazo | 811/900 | 90.11 % |
| catalogo | 115/125 | 92.00 % |
| mercadopago | 27/30 | 90.00 % |
| n8n | 1/1 | 100.00 % |
| monitoring | 8/8 | 100.00 % |
| inventario | 86/93 | 92.47 % |
| enriquecimiento | 115/125 | 92.00 % |
| gate | 121/134 | 90.30 % |
| pim | 3/3 métodos en Clover | 100.00 % |

El gate local, el job `unit-coverage-90` de CI y el recibo requerido por
`make pr` usan este mismo contrato. La medición global sobre el HEAD limpio
sigue siendo obligatoria antes de cada PR; un reporte parcial, obsoleto, sin
denominador o con cualquier fila bajo 90 % no acredita cobertura.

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
| pim | `src/Onix` | PHPUnit 10 en Docker con Xdebug y Clover |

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

La medición es estricta: no se aplica un umbral menor a ninguna app. Todas las
apps disponen de suite e instrumentación propias; PIM construye una etapa Docker
de pruebas sin credenciales ni servicios. El resultado global solo se considera
aprobado cuando cada fila termina `passed` en una misma ejecución.

La workflow `Quality` ejecuta el check obligatorio `unit-coverage-90` en cada
PR y en cada push a `main`. El gate local acepta el resultado únicamente si las
doce filas acreditan al menos 90 %, el reporte pertenece al mismo commit, fue
generado con el árbol limpio y tiene menos de 24 horas. Los PR exclusivamente
documentales conservan su recibo de revisión humana local, pero el check remoto
vuelve a medir igualmente para que el contexto requerido nunca desaparezca.

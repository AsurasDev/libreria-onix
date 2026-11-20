# Unitarias y cobertura del código propio

El objetivo es al menos **90 % de líneas por app**, incluyendo los archivos del
alcance que ninguna prueba ejecuta. No se mezclan dependencias upstream con el
código propio ni resultados de integración/E2E con la medición unitaria.
Las ramas y funciones se informan por separado; el 90 % de líneas no acredita
90 % en ninguna de esas dimensiones.

```sh
make coverage-app-deps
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

## Observabilidad de ramas

`summary.json` conserva `branches.total`, `branches.covered` y
`branch_percent` por aplicación. `summary.md` los muestra en una columna
separada. Un denominador cero se informa como `N/D`, con una razón explícita;
no se convierte en 100 % ni se sustituye con el porcentaje de líneas. El campo
`branch_minimum` permanece en `null`: el gate vigente sigue evaluando únicamente
el mínimo de 90 % de líneas.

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
| pim | 0/0 en Clover | N/D |

En PIM, la ejecución reproducible de PHPUnit/Xdebug cubre 13/13 líneas, pero
Clover emite `conditionals=0` incluso con complejidad de método mayor que uno.
Por eso el runner registra ramas como no disponibles, en vez de acreditar un
porcentaje ficticio. El siguiente paso es elevar cada aplicación medida a 90 %
en PR separados y apilados, resolver una medición reproducible para PIM y
habilitar el umbral de ramas solo cuando todas las filas tengan denominador
válido y pasen.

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
100 %. `function_minimum` permanece en `null`: esta instrumentación no cambia
el gate vigente, que sigue evaluando únicamente el mínimo de 90 % de líneas.

Baseline conocido tras añadir la instrumentación Python:

| App | Funciones cubiertas/total | Porcentaje |
|---|---:|---:|
| backend | 402/461 | 87.20 % |
| literaria | 754/924 | 81.60 % |
| filosofica | 746/913 | 81.71 % |
| segundazo | 719/884 | 81.33 % |
| catalogo | 115/125 | 92.00 % |
| mercadopago | 27/30 | 90.00 % |
| n8n | 1/1 | 100.00 % |
| monitoring | 8/8 | 100.00 % |
| inventario | 86/93 | 92.47 % |
| enriquecimiento | 109/125 | 87.20 % |
| gate | 121/134 | 90.30 % |
| pim | 3/3 métodos en Clover | 100.00 % |

Los valores no Python provienen de la medición global del PR de observabilidad.
La medición focalizada reproducible de las tres aplicaciones Python terminó con
código 0 y conservó su aprobación de líneas: inventario 90.13 %,
enriquecimiento 90.12 % y gate 90.03 %. La medición global sobre el HEAD limpio
sigue siendo obligatoria antes del PR. Este baseline es informativo; aún no
existe un gate de funciones.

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

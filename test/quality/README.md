# Calidad local y de PR

Entrada única desde `libreria-onix`. Requisitos: Docker con Compose v2.24 o posterior, Python 3.9+ y Make en el host; los navegadores, las dependencias Python y las aplicaciones se instalan en Docker. Para crear PR también se necesita GitHub CLI autenticado. La suite usa un proyecto Compose independiente, `literaria-quality`, puertos ligados a `127.0.0.1` (tienda HTTP 18000 y HTTPS 18443) y datos ficticios. No lee `.env` de producción ni modifica los volúmenes de los entornos heredados.

## Ensayo local con los repositorios de las tiendas

El ensayo ejecuta el mismo gate sobre un checkout reproducible de las fuentes de cada tienda y de los servicios compartidos. El recibo del conjunto acredita ese árbol.

Usar seis checkouts locales limpios. Guardar en `.local-quality/fuentes.json` un objeto JSON con las seis entradas de la tabla. Cada entrada tiene los campos `path` (ruta absoluta real del checkout), `repository` (identidad de la tabla), `base` y `sha` (identificadores completos de Git de 40 caracteres en minúsculas). La base debe ser antecesora de la revisión seleccionada. Un componente sin cambios usa el mismo SHA en ambos campos. La identidad se compara con el remoto local `origin`. La utilidad no necesita conectarse a GitHub ni acredita que una rama remota tenga esa revisión.

| Entrada | Repositorio | Procedencia de las fuentes en el ensamblaje |
| --- | --- | --- |
| central | AsurasDev/libreria-onix | Raíz del sistema y política de impacto de la base. Se excluyen las copias sustituidas. |
| frontends | AsurasDev/libreria-frontends | Las pasarelas `edge/`, los manifiestos npm de QA y `test/e2e/` van bajo `apps/libreria/`. Su Makefile se conserva como `apps/libreria/frontends.mk`. |
| literaria | AsurasDev/libreria-frontend-literaria | `frontends/literaria/` va bajo `apps/libreria/`. |
| filosofica | AsurasDev/libreria-frontend-filosofica | `frontends/filosofica/` va bajo `apps/libreria/`. |
| segundazo | AsurasDev/libreria-frontend-segundazo | `frontends/segundazo/` va bajo `apps/libreria/`. |
| backend | AsurasDev/libreria-backend | `backend/` y `mercadopago/` van bajo `apps/libreria/`. |

Desde la raíz, elegir un destino nuevo dentro de `.local-quality`. Revisar primero el plan seleccionado e instalar en ese ensamblaje las dependencias de sus componentes, incluidas las de cobertura. Para el workspace npm, instalar las dependencias de Medusa con pnpm al final. Ejecutar la segunda y tercera orden desde la raíz original tras preparar el destino.

```sh
python3 test/quality/pr_gate.py joint-prepare --manifest .local-quality/fuentes.json --assembly .local-quality/ensayo
python3 test/quality/pr_gate.py joint-check --manifest .local-quality/fuentes.json --assembly .local-quality/ensayo
python3 test/quality/pr_gate.py joint-verify --manifest .local-quality/fuentes.json --assembly .local-quality/ensayo
```

`joint-prepare` crea dos commits reproducibles en un único Git local sin remotos. No copia archivos de entorno, credenciales conocidas ni artefactos generados. El plan incluye las altas y bajas efectivas de los repositorios. Se rechazan cambios ocultos por otra fuente, rutas sin clasificar, entradas de compilación ausentes y copias de telemetría incompatibles.

`joint-check` ejecuta `make qa-pr-check` sobre el ensamblaje y comprueba las fuentes antes y después. El resultado se guarda en `.local-quality/joint-receipt.json` dentro del destino. `joint-verify` vuelve a comprobar los SHA, árboles, huellas, el plan, la vigencia del recibo y las evidencias correspondientes de cobertura y JUnit. Un cambio de revisión requiere otro ensamblaje. Para un PR del monorepo se sigue usando el recibo de ese PR y el wrapper habitual.

## Comandos

```sh
make qa-up                        # Construye y prepara Directus + Medusa + tienda
make qa-test                      # Todas las suites sobre ese entorno, sin reconstruir
make qa-contracts                 # Contratos Python de APIs reales
make contract-coverage            # Cobertura contractual 90 %; críticos 100 %
make qa-integration               # Flujo Directus → Medusa
make integration-coverage         # Escenarios aplicables 90 %; críticos 100 %
make qa-e2e                       # Tienda real: Playwright Python + Chromium
make e2e-coverage                 # Journeys E2E 90 %; críticos 100 %
make qa-visual                    # Comparación con las referencias guardadas
make visual-coverage              # Estados visuales 90 %; críticos 100 %
make performance-coverage         # Requisitos de rendimiento 90 %; críticos 100 %
make qa-performance               # Presupuestos HTTP y navegador
make qa-ci                        # Preparación limpia y conjunto rápido obligatorio
make qa                           # Todas las pruebas del recorrido core
make qa-full                      # Todas las aplicaciones, también ERPNext/Akeneo/n8n
make qa-down                      # Borra únicamente servicios/volúmenes de literaria-quality
```

Para revisar la bolsa manualmente, usar `https://localhost:18443` (certificado local de pruebas).

Después de cambiar código de aplicación, ejecutar `qa-up` para reconstruirlo antes de `qa-test`. Docker reutiliza las capas de dependencias. `qa`, `qa-full`, `qa-ci` y `qa-baselines` vacían solamente las bases de datos de esta suite para obtener el mismo catálogo inicial. `qa-test` no reconstruye ni reinicia bases de datos, para facilitar iteraciones.

La primera construcción descarga imágenes grandes y tarda más que las siguientes; reservar al menos **15 GB libres de disco** y **8 GB de memoria para Docker** para core. La cadena ampliada necesita más memoria/disco; se recomienda un motor con 12 GB y 25 GB libres. No ejecutar a la vez otro stack completo de ERP/PIM en un motor pequeño. Los informes conservan la duración real de cada prueba.

`test/quality/scripts/prepare-ci.sh` libera SDKs en runners hospedados de GitHub y exige 25 GiB libres antes de construir. Entre grupos de imágenes descarta únicamente la caché de Buildx ya exportada y conserva las imágenes que usan las pruebas. `make qa-ci` local se ejecuta de forma independiente.

## Elegir dos o varias aplicaciones

```sh
make qa QA_PATH=directus-medusa
make qa QA_PATH=medusa-storefront
make qa QA_PATH=directus-akeneo
make qa QA_PATH=catalog
make qa QA_PATH=erp-medusa
make qa QA_PATH=full

# Iterar solo sobre una familia de pruebas del recorrido ya preparado:
make qa-test QA_PATH=catalog QA_SUITE=integration
```

`test/quality/paths.json` declara los recorridos; cada prueba declara los servicios que necesita. Preparar un recorrido detiene los servicios de esta suite que no necesita, conservando sus volúmenes; la selección excluye explícitamente las pruebas de otras aplicaciones. Una dependencia seleccionada que no arranca, un error HTTP, una suite sin pruebas o una propagación que no ocurre produce código de salida distinto de cero; no se convierte en un `skip` verde. Al terminar cada suite Python, el gate exige un JUnit con pruebas ejecutadas y cero errores, fallos u omisiones.

| Recorrido | Aplicaciones y evidencia |
| --- | --- |
| `core` | Directus, Medusa, tienda; contratos, contenido/citas/video, E2E, visual y rendimiento |
| `directus-medusa` | Editar contenido/citas en Directus, recuperarlo por API Medusa, verificar actualización y privacidad |
| `medusa-storefront` | Contratos y consumo real de Medusa en búsqueda, ficha y bolsa; Directus se incluye como fuente de recursos |
| `directus-akeneo` | Título/ISBN de Directus llegan al PIM mediante el sincronizador real y la API OAuth de Akeneo |
| `catalog` | Un ISBN nuevo pasa de Directus a Akeneo; el evento nativo de inventario crea el producto Medusa y la tienda lo muestra |
| `erp-medusa` | Crear un artículo real en ERPNext; el worker crea el borrador Directus y el apps/inventario/producto Medusa sin inventar bibliografía |
| `full` | Incluye el webhook autenticado Directus → n8n → Akeneo, edición bibliográfica, precio/stock ERP, compra Medusa, reserva, despacho ERP y ausencia de duplicados tras ciclos reales |

Los libros de prueba incluyen los cuatro archivos distintos que exige actualmente el catálogo manual nativo: portada, foto de autor, logo editorial y muestra PDF. Las dos imágenes de entidades se enlazan también como recursos ONIX del libro; no se relaja esa validación para que pase la suite. Los triggers/eventos que se prueban son reales. El recorrido `catalog` dispara la API normal del sincronizador y el evento nativo de inventario; la prueba de n8n verifica por separado la propagación automática sin llamar al destino desde el test. El ciclo completo ERP usa el worker real. Los tiempos de espera son acotados y una ausencia de propagación falla.

El adaptador ERPNext y su aplicación se construyen directamente desde `apps/inventario/`, el proyecto real del monorepo. Ya no existe un snapshot duplicado bajo `test/quality/services/`. Los cambios en ERPNext o en el proveedor Mercado Pago amplían el gate a `full`. No se toma una copia de la base de datos productiva. `test/quality/docker/erpnext-entrypoint.sh` adapta únicamente los montajes `sites/logs` que Docker hereda de la imagen base. Las unitarias incluyen también el proveedor Mercado Pago y las reglas puras de ERPNext local.

El backend de pruebas conserva un adaptador del migrador Medusa 2.15.3 para la emulación AMD64 en equipos ARM: ejecuta las mismas migraciones SQL sin el bloqueo asesor adicional entre procesos. Solo actúa cuando `QUALITY_QEMU_MIGRATION=1` (valor local por defecto); `QUALITY_QEMU_MIGRATION=0 make qa-ci` mantiene el bloqueo normal. Estas pruebas locales no certifican concurrencia entre migradores y el adaptador no se incorpora a la imagen productiva.

## E2E y contratos

Se usa **Playwright Python**, con Chromium de la imagen oficial y `pytest-playwright`. Se navega contra el Next y Medusa reales del Compose. El navegador usa `https://storefront-tls:8443` con un certificado local de pruebas, para conservar el comportamiento de las cookies `Secure` de producción; Playwright confía en ese certificado solo en su contexto de pruebas. El certificado y su clave se generan dentro de Docker en `.local-quality/tls/`, fuera de Git y de los artefactos de CI. Se verifica catálogo, filtros de publicación/precio, búsqueda ISBN, ficha, portadas, menú móvil, carrusel, bolsa y la exigencia de autenticación al continuar al pago. Las trazas y capturas de fallo son artefactos del test.

Los contratos Python usan `requests` y JSON Schema: estructura, tipos, COP, precio calculado, vínculo Directus, permisos, errores 400/401/403/404/422, cantidades enteras y respuestas acotadas del contenido. No se aprueba una integración entre aplicaciones propias usando respuestas HTTP simuladas.

### Cobertura de requisitos contractuales

`contract-requirements.json` es el denominador versionado: diez contratos pytest y cuatro relaciones consumidor/proveedor Pact. No se interpreta el porcentaje de pruebas aprobadas como cobertura. Un requisito pytest está cubierto únicamente si su caso aparece aprobado (sin `failure`, `error` ni `skipped`) en el JUnit sellado; una relación Pact exige tanto el contrato generado por el consumidor como la verificación del proveedor sobre los mismos bytes.

Los runners guardan el SHA-256 de cada artefacto junto con el `HEAD` y el hash de todas las fuentes versionadas o no ignoradas. `make contract-coverage` rechaza evidencia ausente, alterada o procedente de otras fuentes. La fórmula usa enteros: `cubiertos * 100 >= 90 * total`, con denominador no vacío, y además todos los requisitos marcados `critical` deben estar cubiertos. El resultado queda en `.local-quality/contract-coverage/summary.json`. Regenerar un Pact invalida su verificación previa hasta volver a ejecutar el proveedor.

### Cobertura de escenarios de integración

`integration-scenarios.json` versiona 36 escenarios concretos y sus variantes parametrizadas. Cada entrada declara el recorrido donde aplica y una dimensión (`success`, `auth`, `validation`, `idempotency`, `concurrency` o `rollback`). El denominador de un PR es el conjunto aplicable al `QA_PATH` seleccionado, no el número de pruebas que casualmente se ejecutó. `qa-ci` ejecuta todos los escenarios de integración de `core`; los recorridos ampliados generan su propia evidencia.

Un escenario solo está cubierto si su caso JUnit aprobado aparece en un artefacto ligado al mismo recorrido, `HEAD`, hash de fuentes y SHA-256. Un caso nuevo ejecutado pero no inventariado, un caso omitido, un artefacto obsoleto o evidencia de otro recorrido falla cerrado. `make integration-coverage QA_PATH=<recorrido>` exige `cubiertos * 100 >= 90 * total` y el 100 % de los escenarios críticos. El resumen se guarda en `.local-quality/integration-coverage/summary.json`.

### Cobertura de journeys E2E

`e2e-journeys.json` versiona 23 journeys o estados observables y sus 30 variantes obligatorias de Chromium, viewport y preferencia de movimiento. El denominador son los journeys declarados, no el pass-rate: un journey solo queda cubierto cuando todas sus variantes aparecen aprobadas en el JUnit sellado. La unión de variantes debe coincidir exactamente con los casos ejecutados bajo `tests.e2e.*`; una prueba nueva no inventariada o una variante omitida falla cerrado. Por esta razón `qa-ci` ejecuta el universo E2E completo, no solo sus marcadores smoke.

`make e2e-coverage` exige `cubiertos * 100 >= 90 * total` con aritmética entera y el 100 % de los journeys críticos. La evidencia se vincula a `HEAD`, hash de fuentes y SHA-256, y el resumen queda en `.local-quality/e2e-coverage/summary.json`. El alcance es Chromium y las variantes versionadas; no afirma cobertura de Firefox/Safari, login externo con Google, cobros reales ni equivalencia visual por píxeles.

La suite usa un entorno aislado para evitar cobros externos de Mercado Pago e inicios de sesión reales en Google OAuth. Tanto el recorrido core como el completo verifican la creación y lectura de un pedido. La compra integrada utiliza un cliente ficticio registrado y `pp_system_default`, el proveedor de prueba local de Medusa. La autenticación del comprador de pruebas se limita al entorno aislado. No se afirma que esta prueba valide la autorización de Google ni el procesamiento real de Mercado Pago. El video se verifica como recurso y carga diferida; no se reproduce un proveedor remoto en el gate.

## Referencias visuales

Se comparan píxeles en Linux/Chromium fijado, escritorio 1280×900 y móvil 390×844: principal, catálogo, búsqueda, ficha y bolsa. Se esperan fuentes e imágenes, se reduce movimiento, se fija el reloj de los SVG animados y se oculta el cursor decorativo. La tolerancia técnica está en `test/quality/visual.py`; se guarda imagen actual y diff cuando falla.

`visual-requirements.json` versiona la matriz superficie × estado × viewport:
los estados sembrados de principal y catálogo, búsqueda con resultados y
sugerencias, bolsa anónima vacía y ficha disponible, cada uno en escritorio y
móvil. El denominador son esas diez celdas, no el número de capturas encontradas.
Cada celda exige su caso JUnit de comparación aprobado, una captura actual y
una baseline PNG inventariadas exactamente, dimensiones declaradas y hashes
iguales a la evidencia generada por esa ejecución. `make visual-coverage` aplica
`cubiertos * 100 >= 90 * total` y exige el 100 % de los estados críticos.

La evidencia y los SHA-256 de JUnit, captura y baseline quedan ligados a `HEAD`
y al hash de fuentes. El checker rechaza capturas, pruebas o baselines nuevas no
inventariadas y compara el manifiesto con la rama base para impedir reducir o
redefinir el denominador. `make qa-baselines` elimina la evidencia visual y no
puede acreditarla: después de inspeccionar y guardar referencias es obligatorio
ejecutar `make qa-visual` antes de medir cobertura.

```sh
make qa-baselines
# Inspeccionar test/quality/baselines/*.png y guardar los cambios aprobados en el commit.
make qa-visual
```

Una referencia inexistente falla. CI **no puede generar ni aprobar referencias**: `--update-visuals` se rechaza cuando `CI` está definido. Actualizar una captura por un fallo sin revisar la diferencia no cuenta como validación.

Cada tienda tiene sus propias referencias: las de Literaria están en la raíz de
`test/quality/baselines/` y las de otra tienda en una carpeta con su nombre
(`baselines/filosofica/`). `.agent-workflow/test_scope.py` asigna cada PNG a su
tienda con `baseline_store` y solo admite las inventariadas en `VISUAL_REFERENCES`.

Un PR que cambia el código del frontend de una tienda puede reemplazar en el
mismo PR las referencias de **esa** tienda sin aprobación de la persona
propietaria: el cambio visual es el efecto buscado y se revisa contra el diseño
oficial (en Filosófica, [docs/design/filosofica/README.md](../../docs/design/filosofica/README.md)).
Un cambio solo de documentación dentro del frontend no cuenta. Las primeras
referencias de una tienda que aún no tiene ninguna se crean en el mismo PR que
declara sus filas en `visual-requirements.json`, sin aprobación, porque no hay
referencia previa con la que comparar.

Cualquier otro cambio de referencias es inesperado: las de una tienda cuyo
frontend no cambia en el PR (por ejemplo, por un cambio del backend o de otra
tienda) o una referencia nueva de una tienda que ya tiene referencias. Para
sustituirlas, abrir un PR que solo cambie las PNG existentes y, si hace falta,
documentación. El gate ejecuta las vistas visuales.
Tras revisar las capturas, la persona propietaria del repositorio añade la
etiqueta `referencias-aprobadas` y comenta exactamente
`/referencias-aprobadas <SHA completo del PR>` en la conversación de GitHub.
Mantener el PR en borrador hasta que ambas señales estén presentes para el SHA
validado localmente. Un commit nuevo exige un comentario nuevo, aunque la
etiqueta siga presente.

## Rendimiento

`test/quality/budgets.json` fija límites explícitos de tamaño de catálogo/búsqueda, tiempos de respuesta tras warm-up, navegación concurrente con máximo de tres clientes, LCP/CLS observados en Chromium y respuesta al escribir un ISBN. Hay un libro con descripción extensa para detectar regresiones de serialización en los listados. La búsqueda del contenido debe seguir devolviendo fragmentos pequeños.

`performance-requirements.json` versiona doce requisitos observables que cubren
exactamente las claves numéricas de esos presupuestos y los cuatro casos JUnit
que los comprueban en los recorridos `core`, `catalog` y `full`. Un caso puede
acreditar varias métricas únicamente cuando sus aserciones viven en ese mismo
caso; el resumen informa por separado requisitos y casos. Un caso nuevo no
inventariado, omitido, duplicado, fallido o skipped falla cerrado. `qa-ci`
ejecuta todo el universo de rendimiento, no una selección `smoke` parcial.

`make performance-coverage QA_PATH=<recorrido>` exige
`cubiertos * 100 >= 90 * total` con aritmética entera y el 100 % de los
requisitos críticos. La evidencia queda ligada al recorrido, `HEAD`, hash de
fuentes y SHA-256 del JUnit; la protección contra reducción impide bajar el
mínimo, eliminar o redefinir requisitos, retirar claves de presupuesto o
recorridos y degradar criticidad. El resumen queda en
`.local-quality/performance-coverage/summary.json`.

Se guardan muestras y métricas en `.local-quality/reports/performance`. Estas pruebas detectan regresiones en Docker/CI; no son estadísticas de usuarios reales ni sustituyen métricas de producción. La ventana móvil comprueba esa presentación y su tiempo de carga; no emula una red celular.

## Selección por impacto y Pact

La política de la rama base distingue revisión documental, componentes aislados e integración. Las tiendas, Medusa y n8n disponen de contratos Pact junto a sus componentes. El alcance inicial, los comandos y el soporte de worktrees se describen en [Selección de pruebas por impacto y contratos Pact](../../docs/testing-impact-pact.md).

## PR: validación local y fusión en GitHub


### Cambios documentales sin pruebas de aplicación

La política `.agent-workflow/test_scope.py` distingue los cambios exclusivamente escritos de los cambios que requieren pruebas. Se aplica a `verify-quick`, `verify-pr`, `qa-pr-check` y al hook. Los comandos explícitos `make qa` y `make qa-ci` siguen ejecutando las suites solicitadas.

| Material escrito | Rutas admitidas |
|---|---|
| Runbooks, ADR, guías e informes | Archivos Markdown, RST y AsciiDoc en `docs/` |
| Documentos de raíz | `README.md`, `PROGRESS.md`, `AGENTS.md`, `CLAUDE.md`, `REVIEW.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE`, `LICENSE.md` |
| Documentación de componentes | Nombres explícitos como `README.md`, `AGENTS.md`, `CLAUDE.md`, `DEPLOYMENT.md`, `VALIDATION.md` e `INTEGRACION.md` bajo `apps/` y `test/` |
| Especificaciones escritas | Markdown, RST y AsciiDoc bajo `apps/**/specs/` |
| Instrucciones de agentes | Markdown bajo `.claude/agents/`, `.claude/skills/`, `.agents/agents/` y `.agents/skills/` |

En un PR documental, el gate local verifica el alcance y los archivos. Las pruebas de aplicación se ejecutan según el plan de impacto.

Una extensión de texto por sí sola no concede la excepción. Datos de ejecución, dependencias (`requirements.txt`, `modules.txt`), scripts, configuración, recursos publicados, fixtures, plantillas y formatos desconocidos requieren pruebas. Las rutas con `src`, `public`, `static`, `fixtures`, `__fixtures__` o `templates` tampoco entran en la excepción. Un cambio mixto, un renombrado de código a documento, un enlace simbólico o permisos ejecutables requiere pruebas.

La selección usa la política del ancestro común con la base. Una política anterior a v2, una ruta desconocida o un diff vacío requieren clasificación antes de aprobar el gate.

El recibo documental conserva la huella y la caducidad habituales, con `path: review-only`, `passed: []` y `review_required: false`. No acredita pruebas de aplicación ni cubre cambios ejecutables. El gate y el hook recalculan la selección ante cada cambio.


```sh
make qa-hooks
# Ejemplo para un PR a develop con los cambios guardados en commits
make qa-pr-check BASE=origin/develop
make pr BASE=origin/develop PR_ARGS="--draft --fill --base develop"
```

El comando `pr` ejecuta las validaciones antes de llamar a `gh pr create`. El hook `pre-push` aplica el mismo gate al único repositorio, desde la raíz. Como un push no dice a qué rama irá su PR, el hook valida contra `git config qa.base` si está definido y, si no, contra la rama de integración de la que sale la rama: de `origin/develop` y `origin/main`, la que tenga menos commits por delante (si empatan, `develop`). El plan sigue saliendo de la política de confianza de esa base, e `make pr` usa siempre su `BASE` explícito. `AGENTS.md` exige este flujo al pedir un PR al agente.

El recibo de impacto registra el plan de la base, la revisión, la huella de las fuentes y el resumen de cobertura. Caduca en 24 horas.

La excepción documental del recibo cubre `AGENTS.md` de la raíz, `PROGRESS.md`, `docs/validaciones/*.md` y `docs/plantillas/akeneo-railway-template/ESTADO.md`. Todo recibo guarda también su HEAD y una huella de las fuentes sin esos documentos. Sigue vigente hasta su caducidad si ese HEAD es antecesor del actual, la huella coincide y el plan solo difiere en esas rutas. Cualquier otro cambio, una historia reescrita o un archivo nuevo fuera de la lista obligan a validar otra vez en local. Los casos seleccionados de Docker deben coincidir con el informe JUnit. Consulta los recorridos en [la política de impacto](../../docs/testing-impact-pact.md).

El hook no reemplaza otros hooks existentes: el instalador se detiene si encuentra un `core.hooksPath` diferente para poder integrarlos. La creación del PR exige un árbol de trabajo limpio en el monorepo.

### Fusión en GitHub

1. Abre el PR en borrador usando la rama destino como base tanto del gate como del PR.
2. Verifica que la cabecera del PR coincide con el SHA validado localmente. Para cambios de referencias visuales, comprueba además la aprobación humana sobre ese mismo SHA.
3. Marca el PR como listo cuando se pueda entregar. La automatización local fusiona los PR de ramas del mismo repositorio hacia `main` o `develop`, con coincidencia de SHA y bajo las protecciones de GitHub. Ninguna de esas ramas exige checks remotos para fusionar. Los PR de forks siguen el proceso de revisión manual.
4. Verifica en GitHub el estado y el commit de fusión. Si necesitas publicar cambios en un PR todavía abierto, devuélvelo a borrador y verifica el nuevo SHA antes de marcarlo listo.

Para una ejecución global, usa `make verify-full` en local con las dependencias instaladas y PostgreSQL de QA disponible. Recalcula la cobertura global y ejecuta la suite Docker completa.

La instalación local configura el hook. El ruleset de GitHub mantiene la protección remota y el wrapper verifica el recibo antes de crear el PR.

[Playwright Python en Docker](https://playwright.dev/python/docs/docker) · [Plugin pytest y trazas](https://playwright.dev/python/docs/test-runners).

## Mutación local del harness

`make harness-mutation` comprueba que las pruebas de cada app detectan fallos reales. Para cada app elegida:

1. Ejecuta su `make verify-quick` sin cambios. Si no pasa, la app queda como no verificada (`VERIFY_ENV`) y no se cuenta.
2. Reúne sus mutaciones:
   - **de dominio:** todas las declaradas en `.agent-workflow/mutation/catalog/<app>.json`, que siempre se ejecutan;
   - **genéricas:** `MUTANTS` elegidas con la semilla `SEED`, cada una con un operador cambiado en el código de la app (comparaciones, `&&`/`||`, `and`/`or`, `true`/`false`, `not` y `± 1`).
3. Ejecuta de nuevo los checks de la app con cada mutación. Un mutante queda **detectado** si los checks fallan o agotan el tiempo; si siguen pasando, **sobrevive** y señala un hueco en las pruebas.

```bash
make harness-mutation-list                               # apps disponibles
make harness-mutation APPS="erp medusa"                  # catálogo + 5 genéricas por app
make harness-mutation APPS=erp MUTANTS=10 SEED=7 MIN_SCORE=80
make harness-mutation                                    # todas las apps (lento)
```

| Variable | Por defecto | Uso |
|---|---|---|
| `APPS` | todas | nombres de `harness-mutation-list`, separados por espacio o coma |
| `MUTANTS` | `5` | mutaciones genéricas por app; `0` deja solo las del catálogo |
| `SEED` | `1` | cambia la selección de mutantes; con la misma semilla y el mismo HEAD el resultado es reproducible |
| `MIN_SCORE` | `100` | porcentaje mínimo de mutantes detectados por app |
| `MUTATION_TIMEOUT` | `900` | segundos por ejecución de checks |

Salida: código 0 si todas las apps alcanzan `MIN_SCORE`, `VERIFY_FAIL: harness-mutation: <apps>` si alguna queda por debajo y `VERIFY_ENV` si alguna no pudo medirse. El informe con cada superviviente (archivo, línea, antes y después) queda en `.local-quality/mutation/report.json`, y los logs de cada ejecución en `.local-quality/mutation/logs/`.

- **Qué se muta:** solo los commits de `HEAD`; los cambios sin guardar no se incluyen.
- **Dónde:** en un worktree desechable, `.local-quality/mutation/worktree`, con las dependencias instaladas (`node_modules`, `.venv`) enlazadas, y se borra al terminar. El árbol de trabajo no se modifica.
- **Qué no se muta:** pruebas, fixtures, migraciones, configuración y el propio ejecutor (`.agent-workflow/mutation/`).
- **Mutantes equivalentes:** un superviviente puede no cambiar el comportamiento, así que conviene revisarlo antes de escribir una prueba.
- **Alcance:** es una herramienta manual y local; no forma parte de `verify-*`, del gate ni del CI. `pim` queda fuera porque no sigue el contrato `verify-*`.
- **Enlaces de workspace:** los paquetes enlazados apuntan al árbol real, así que una app que importe otra a través de `node_modules` prueba la versión sin mutar de esa otra.

### Catálogo de mutaciones de dominio

Cada entrada describe un fallo de negocio concreto. `path` es relativo al directorio del adaptador de la app (para `erp`, `apps/inventario/bookstore_imports`):

```json
{"id": "reservas-ignoradas", "path": "bookstore_imports/local_inventory.py",
 "find": "elif row['quantity'] < reserved:", "replace": "elif row['quantity'] < 0:",
 "why": "Una conciliación dejaría el stock por debajo de las reservas comprometidas."}
```

`find` tiene que aparecer exactamente una vez, en una sola línea. Si el código cambia y el texto deja de aparecer, la app queda en `VERIFY_ENV` con el motivo `Mutación de catálogo obsoleta`, nunca se omite en silencio; una prueba unitaria del gate comprueba que los catálogos versionados siguen coincidiendo con el código.

### Dónde vive y qué evalúa el gate

El ejecutor está en `.agent-workflow/mutation/` y sus pruebas en `test/quality/tests/unit/harness_mutation/`. La política de impacto ya clasifica ambas rutas como código del gate, así que un cambio allí solo ejecuta las pruebas unitarias del gate, su cobertura y la protección de la base. El gate revisa el código del ejecutor, pero nunca lanza la campaña de mutación.

## Artefactos y limpieza

Los JUnit XML, capturas, diferencias, trazas y métricas quedan en `.local-quality/reports/`. Los tokens del comprador ficticio y credenciales OAuth locales se guardan fuera de Git en `.local-quality/fixture.json` y `runtime.json`; no se incluyen como artefactos de CI. `make qa-down` elimina únicamente contenedores, redes y volúmenes del proyecto `literaria-quality`, conservando referencias e informes.

Validación inicial y mediciones locales: [VALIDATION.md](VALIDATION.md).

## Colima en Apple Silicon

`make setup-local` reinicia Colima conservando datos y aplica Docker, Virtualization.Framework y Rosetta, con 4 CPU, 12 GiB de RAM y 100 GiB de disco. Requiere Colima, Docker CLI y Rosetta disponibles. El reinicio detiene temporalmente otros contenedores de Colima. Los recursos se ajustan con `COLIMA_CPU`, `COLIMA_MEMORY` y `COLIMA_DISK`.

`make qa-local-full` prepara ese entorno y ejecuta el mismo gate de PR con alcance `full`, forzando una validación nueva.

## Actualización visual sobre QA existente

`make qa-baselines` utiliza el entorno ya preparado y requiere sus fixtures; no destruye volúmenes ni vuelve a sembrar datos. Preparar QA, si fuera necesario, es un paso separado. Para conservar informes por ejecución, usar `QUALITY_REPORT_DIR=.local-quality/<ejecucion>/generated make qa-baselines` y después otra carpeta con `make qa-visual`. Revisar las diez capturas antes de guardar referencias en Git.

## JSON privados al preparar n8n

Los JSON de credenciales y del workflow 03 permanecen con permisos `0600` en `.local-quality/`. El contenedor tools los genera como root; n8n se ejecuta como node. En Linux, ese usuario no puede abrir directamente el archivo del bindmount. Reabrir `/dev/stdin` después de cambiar de usuario tampoco es una alternativa portable.

La preparación entrega los bytes por una tubería sin incluirlos en argumentos o logs. Un proceso node no privilegiado lee el descriptor 0, crea un directorio privado `0700` en el volumen de n8n ya inicializado, escribe un archivo `0600`, ejecuta el importador real y elimina el temporal al terminar. Los errores de lectura/importación se propagan; no se publica el flujo si falla un paso. No se cambian los permisos de los archivos originales ni el entrypoint de producción.

La prueba de esta preparación forma parte de `make qa-full`; el gate mantiene también las pruebas unitarias del traspaso y los recorridos HTTP reales de n8n y Segundazo. No se considera aprobado únicamente por una simulación de subprocess.

### Verificación del repositorio central tras el traslado

El archivo `test/quality/multirepo.json` fija para cada repositorio comercial el
commit (`sha`) y el árbol Git (`tree`). El origen solo puede ser el repositorio
correspondiente de AsurasDev. El primer uso requiere acceso de lectura de GitHub.
Guarda los cambios en un commit antes de reunir las revisiones fijadas.

Ejecuta desde la raíz, con la misma base en todos los comandos.

```sh
make clone BASE=origin/develop
make coverage-app-deps coverage-deps pact-deps BASE=origin/develop
make verify-quick BASE=origin/develop
make qa-pr-check BASE=origin/develop
make pr BASE=origin/develop PR_ARGS="--draft --fill --base develop"
```

El checkout de pruebas se crea bajo `.local-quality/revisiones/` para cada par
base y cabecera. Allí se ejecutan las herramientas que necesitan los contextos
de compilación y se comprueban las copias de telemetría. El recibo central
incluye la identidad de los seis orígenes, la cobertura y el informe de casos
del ensamblaje. Las comprobaciones previas al push y al PR verifican de nuevo
los árboles, la vigencia y la cobertura del plan central. Si cambia un pin,
el plan incluye también el diff del componente desde el pin de la base.

El ensamblaje valida las versiones y los overrides de npm de cada tienda
contra el lockfile del workspace de QA. Cuando cambien las dependencias de una
tienda, actualiza también el lockfile conjunto en `libreria-frontends` con npm
11 a partir del workspace ensamblado y fija ambas revisiones en el mismo PR
central. Los checkouts históricos de tres repositorios siguen siendo reproducibles.

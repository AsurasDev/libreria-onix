# Calidad local y de PR

Entrada única desde `libreria-onix`. Requisitos: Docker con Compose v2.24 o posterior, Python 3.9+ y Make en el host; los navegadores, las dependencias Python y las aplicaciones se instalan en Docker. Para crear PR también se necesita GitHub CLI autenticado. La suite usa un proyecto Compose independiente, `literaria-quality`, puertos ligados a `127.0.0.1` (tienda HTTP 18000 y HTTPS 18443) y datos ficticios. No lee `.env` de producción ni modifica los volúmenes de los entornos heredados.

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

La primera construcción descarga imágenes grandes y tarda más que las siguientes; reservar al menos **15 GB libres de disco** y **8 GB de memoria para Docker** para core. La cadena ampliada necesita más memoria/disco; se recomienda un motor con 12 GB y 25 GB libres. No ejecutar a la vez otro stack completo de ERP/PIM en un motor pequeño. Los informes conservan la duración real de cada prueba; no se promete un tiempo de CI que no haya sido medido en el runner.

En GitHub se usa el runner hospedado estándar. `test/quality/scripts/prepare-ci.sh` libera SDKs preinstalados que no usa esta suite y exige 25 GiB libres antes de construir. Entre grupos de imágenes descarta únicamente la caché del builder Buildx ya exportada a GitHub; conserva las imágenes cargadas que ejecutan las pruebas. El script rechaza máquinas locales y runners propios: no forma parte de `make qa-ci` local.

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

El backend de pruebas conserva un adaptador del migrador Medusa 2.15.3 para la emulación AMD64 en equipos ARM: ejecuta las mismas migraciones SQL sin el bloqueo asesor adicional entre procesos. Solo actúa cuando `QUALITY_QEMU_MIGRATION=1` (valor local por defecto); `QUALITY_QEMU_MIGRATION=0 make qa-ci` mantiene el bloqueo normal. La workflow de GitHub fija `0` en su runner AMD64. Estas pruebas locales no certifican concurrencia entre migradores y el adaptador no se incorpora a la imagen productiva.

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

Google OAuth y Mercado Pago son proveedores externos: **no se realiza un cobro externo ni un login real en CI**. Tanto el recorrido core como el completo verifican la creación y lectura de un pedido. La compra integrada utiliza un cliente ficticio registrado y `pp_system_default`, el proveedor de prueba local de Medusa. La autenticación del comprador de pruebas se limita al entorno aislado. No se afirma que esta prueba valide la autorización de Google ni el procesamiento real de Mercado Pago. El video se verifica como recurso y carga diferida; no se reproduce un proveedor remoto en el gate.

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

## PR: comando, hook y CI


### Cambios que requieren revisión humana

La política `.agent-workflow/test_scope.py` distingue los cambios exclusivamente escritos de los cambios que requieren pruebas. Se aplica a `verify-quick`, `verify-pr`, `verify-full`, `qa-pr-check`, el hook y los tres checks de CI. Los comandos explícitos `make qa` y `make qa-ci` siguen ejecutando las suites solicitadas.

| Material escrito | Rutas admitidas |
|---|---|
| Runbooks, ADR, guías e informes | Archivos Markdown, RST y AsciiDoc en `docs/` |
| Documentos de raíz | `README.md`, `PROGRESS.md`, `AGENTS.md`, `CLAUDE.md`, `REVIEW.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE`, `LICENSE.md` |
| Documentación de componentes | Nombres explícitos como `README.md`, `AGENTS.md`, `CLAUDE.md`, `DEPLOYMENT.md`, `VALIDATION.md` e `INTEGRACION.md` bajo `apps/` y `test/` |
| Especificaciones escritas | Markdown, RST y AsciiDoc bajo `apps/**/specs/` |
| Instrucciones de agentes | Markdown bajo `.claude/agents/`, `.claude/skills/`, `.agents/agents/` y `.agents/skills/` |

La revisión humana comprueba el significado y la coherencia de lo escrito. Un PR documental conserva los checks obligatorios y el requisito humano `ready-to-merge` en `verify-full`; los pasos de instalación, build y pruebas no se ejecutan. El resumen de CI explica la selección. No se cambia el nombre de ningún check obligatorio.

Una extensión de texto por sí sola no concede la excepción. Datos de ejecución, dependencias (`requirements.txt`, `modules.txt`), scripts, configuración, recursos publicados, fixtures, plantillas y formatos desconocidos requieren pruebas. Las rutas con `src`, `public`, `static`, `fixtures`, `__fixtures__` o `templates` tampoco entran en la excepción. Un cambio mixto, un renombrado de código a documento, un enlace simbólico o permisos ejecutables requiere pruebas.

CI y la selección local leen la política desde la referencia base. Si falta esa política, la historia es desconocida o el diff está vacío, se ejecutan las pruebas habituales. Por eso el PR que introduce esta selección conserva su validación completa; la excepción estará disponible cuando la política esté en la rama base.

El recibo documental conserva la huella y la caducidad habituales, con `path: review-only`, `passed: []` y `review_required: true`. No certifica aprobación humana ni cubre cambios ejecutables. El gate y el hook recalculan la selección ante cada cambio.


```sh
make qa-hooks
# Con las fuentes y referencias aprobadas ya guardadas en commits:
make qa-pr-check
make pr PR_ARGS="--draft --fill"
```

El comando `pr` ejecuta las validaciones antes de llamar a `gh pr create`. El hook `pre-push` aplica el mismo gate al único repositorio, desde la raíz. `AGENTS.md` exige este flujo al pedir un PR al agente. Git no tiene un evento nativo `pre-pr`: un usuario puede crear un PR desde la web o saltarse hooks locales, por lo que el control remoto es necesario para impedir una fusión sin pruebas.

Para cambios ejecutables, el recibo local registra todas las suites, alcance, hora y una huella de HEAD y de todos los archivos del monorepo, incluidos los cambios no ignorados. Caduca a las 24 horas y se invalida al cambiar las fuentes; un fallo no emite recibo. Las imágenes precargadas en CI deben llevar la misma huella de las fuentes. Un conjunto verde de otro commit o una imagen obsoleta no sirven para crear el PR mediante este comando. Los cambios de fronteras amplían la cobertura a `catalog` o `full`; no reducen el core obligatorio cuando las pruebas son aplicables. En esos alcances el gate ejecuta directamente `run.py all --path <alcance>`, que repite las unitarias y selecciona todas las pruebas `smoke` de core (sus marcadores y servicios son un superconjunto), en vez de preparar dos veces el stack con `ci` y `all`. Las unitarias corren en paralelo con el arranque de servicios y cada fase imprime su duración (`Quality phase <nombre>: Ns`).

El hook no reemplaza otros hooks existentes: el instalador se detiene si encuentra un `core.hooksPath` diferente para poder integrarlos. La creación del PR exige un árbol de trabajo limpio en el monorepo.

### Activar en GitHub

1. Publicar la rama del monorepo en `libreria-onix`. Todos los proyectos son directorios normales: no se inicializan submódulos ni se clonan otros repositorios.
2. `.github/workflows/quality.yml` ejecuta el único `quality-gate`, usando el token automático de GitHub Actions con `contents: read`. No se configura `SUBMODULES_READ_TOKEN` ni se heredan secretos desde repositorios de componentes. Las suites locales no necesitan credenciales productivas.
3. En las reglas de la rama de destino exigir los checks **`quality-gate`**, **`unit-coverage-90`**, **`verify-pr`** y **`verify-full`**, la revisión de CODEOWNERS y una rama actualizada. La configuración de una workflow no activa por sí sola esta protección remota.
   - El gate Docker corre una sola vez por commit, en `quality-gate`. `verify-pr` (`verify.yml`) y `verify-full` (`verify-full.yml`) ejecutan `make verify-*` con `QUALITY_GATE_WAIT=1`: el adaptador de `test/quality` espera a que `quality-gate` termine en el mismo SHA (`.agent-workflow/wait_check.py`, permiso `checks: read`) en vez de reconstruir las imágenes.
   - `unit-coverage-90` mide en un runner limpio las doce aplicaciones y falla si una sola queda por debajo de 90 % de líneas, ramas o funciones propias. Publica los reportes como artefacto; no reutiliza resultados anteriores.
   - `verify-full` vive en su propio workflow: las etiquetas (`ready-to-merge`) lo disparan sin cancelar `verify-pr`.
4. El workflow se ejecuta en cada PR, sin filtros de rutas que puedan dejar el check obligatorio pendiente. Usa caché de imágenes/dependencias, ejecuta el core rápido y añade recorridos afectados. Sube informes siempre y limpia únicamente su proyecto Compose.

Los repositorios privados necesitan un plan GitHub compatible con protección de ramas; una respuesta 403 que solicita GitHub Pro impide activar el requisito y no se considera protección habilitada. No se cambia la visibilidad para evitar esa limitación.

No se cambia la protección de las ramas ni se crea un PR durante la instalación local. Una vez publicados los archivos y activada la regla anterior, una fusión queda condicionada al check remoto; el wrapper/hook ofrece el bloqueo temprano local.

Referencias: [Playwright Python en Docker](https://playwright.dev/python/docs/docker), [plugin pytest y trazas](https://playwright.dev/python/docs/test-runners), [checks obligatorios de GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

## Artefactos y limpieza

Los JUnit XML, capturas, diferencias, trazas y métricas quedan en `.local-quality/reports/`. Los tokens del comprador ficticio y credenciales OAuth locales se guardan fuera de Git en `.local-quality/fixture.json` y `runtime.json`; no se incluyen como artefactos de CI. `make qa-down` elimina únicamente contenedores, redes y volúmenes del proyecto `literaria-quality`, conservando referencias e informes.

Validación inicial y mediciones locales: [VALIDATION.md](VALIDATION.md).

## Colima en Apple Silicon

`make setup-local` reinicia Colima conservando datos y aplica Docker, Virtualization.Framework y Rosetta, con 4 CPU, 12 GiB de RAM y 100 GiB de disco. Requiere Colima, Docker CLI y Rosetta disponibles. El reinicio detiene temporalmente otros contenedores de Colima. Los recursos se ajustan con `COLIMA_CPU`, `COLIMA_MEMORY` y `COLIMA_DISK`.

`make qa-local-full` prepara ese entorno y ejecuta el mismo gate de PR con alcance `full`, forzando una validación nueva. CI conserva `make qa-ci` sin depender de Colima.

## Actualización visual sobre QA existente

`make qa-baselines` utiliza el entorno ya preparado y requiere sus fixtures; no destruye volúmenes ni vuelve a sembrar datos. Preparar QA, si fuera necesario, es un paso separado. Para conservar informes por ejecución, usar `QUALITY_REPORT_DIR=.local-quality/<ejecucion>/generated make qa-baselines` y después otra carpeta con `make qa-visual`. Revisar las diez capturas antes de guardar referencias en Git.

## JSON privados al preparar n8n

Los JSON de credenciales y del workflow 03 permanecen con permisos `0600` en `.local-quality/`. El contenedor tools los genera como root; n8n se ejecuta como node. En Linux, ese usuario no puede abrir directamente el archivo del bindmount. Reabrir `/dev/stdin` después de cambiar de usuario tampoco es una alternativa portable.

La preparación entrega los bytes por una tubería sin incluirlos en argumentos o logs. Un proceso node no privilegiado lee el descriptor 0, crea un directorio privado `0700` en el volumen de n8n ya inicializado, escribe un archivo `0600`, ejecuta el importador real y elimina el temporal al terminar. Los errores de lectura/importación se propagan; no se publica el flujo si falla un paso. No se cambian los permisos de los archivos originales ni el entrypoint de producción.

La prueba de esta preparación forma parte de `make qa-full`; el gate mantiene también las pruebas unitarias del traspaso y los recorridos HTTP reales de n8n y Segundazo. No se considera aprobado únicamente por una simulación de subprocess.

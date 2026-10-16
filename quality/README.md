# Calidad local y de PR

Entrada única desde `libreria-onix`. Requisitos: Docker con Compose v2.24 o posterior, Python 3.9+ y Make en el host; los navegadores, las dependencias Python y las aplicaciones se instalan en Docker. Para crear PR también se necesita GitHub CLI autenticado. La suite usa un proyecto Compose independiente, `literaria-quality`, puertos ligados a `127.0.0.1` (tienda HTTP 18000 y HTTPS 18443) y datos ficticios. No lee `.env` de producción ni modifica los volúmenes de los entornos heredados.

## Comandos

```sh
make qa-up                        # Construye y prepara Directus + Medusa + tienda
make qa-test                      # Todas las suites sobre ese entorno, sin reconstruir
make qa-contracts                 # Contratos Python de APIs reales
make qa-integration               # Flujo Directus → Medusa
make qa-e2e                       # Tienda real: Playwright Python + Chromium
make qa-visual                    # Comparación con las referencias guardadas
make qa-performance               # Presupuestos HTTP y navegador
make qa-ci                        # Preparación limpia y conjunto rápido obligatorio
make qa                           # Todas las pruebas del recorrido core
make qa-full                      # Todas las aplicaciones, también ERPNext/Akeneo/n8n
make qa-down                      # Borra únicamente servicios/volúmenes de literaria-quality
```

Para revisar la bolsa manualmente, usar `https://localhost:18443` (certificado local de pruebas).

Después de cambiar código de aplicación, ejecutar `qa-up` para reconstruirlo antes de `qa-test`. Docker reutiliza las capas de dependencias. `qa`, `qa-full`, `qa-ci` y `qa-baselines` vacían solamente las bases de datos de esta suite para obtener el mismo catálogo inicial. `qa-test` no reconstruye ni reinicia bases de datos, para facilitar iteraciones.

La primera construcción descarga imágenes grandes y tarda más que las siguientes; reservar al menos **15 GB libres de disco** y **8 GB de memoria para Docker** para core. La cadena ampliada necesita más memoria/disco; se recomienda un motor con 12 GB y 25 GB libres. No ejecutar a la vez otro stack completo de ERP/PIM en un motor pequeño. Los informes conservan la duración real de cada prueba; no se promete un tiempo de CI que no haya sido medido en el runner.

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

`quality/paths.json` declara los recorridos; cada prueba declara los servicios que necesita. Preparar un recorrido detiene los servicios de esta suite que no necesita, conservando sus volúmenes; la selección excluye explícitamente las pruebas de otras aplicaciones. Una dependencia seleccionada que no arranca, un error HTTP, una suite sin pruebas o una propagación que no ocurre produce código de salida distinto de cero; no se convierte en un `skip` verde. Al terminar cada suite Python, el gate exige un JUnit con pruebas ejecutadas y cero errores, fallos u omisiones.

| Recorrido | Aplicaciones y evidencia |
| --- | --- |
| `core` | Directus, Medusa, tienda; contratos, contenido/citas/video, E2E, visual y rendimiento |
| `directus-medusa` | Editar contenido/citas en Directus, recuperarlo por API Medusa, verificar actualización y privacidad |
| `medusa-storefront` | Contratos y consumo real de Medusa en búsqueda, ficha y bolsa; Directus se incluye como fuente de recursos |
| `directus-akeneo` | Título/ISBN de Directus llegan al PIM mediante el sincronizador real y la API OAuth de Akeneo |
| `catalog` | Un ISBN nuevo pasa de Directus a Akeneo; el evento nativo de inventario crea el producto Medusa y la tienda lo muestra |
| `erp-medusa` | Crear un artículo real en ERPNext; el worker crea el borrador Directus y el inventario/producto Medusa sin inventar bibliografía |
| `full` | Incluye el webhook autenticado Directus → n8n → Akeneo, edición bibliográfica, precio/stock ERP, compra Medusa, reserva, despacho ERP y ausencia de duplicados tras ciclos reales |

Los libros de prueba incluyen los cuatro archivos distintos que exige actualmente el catálogo manual nativo: portada, foto de autor, logo editorial y muestra PDF. Las dos imágenes de entidades se enlazan también como recursos ONIX del libro; no se relaja esa validación para que pase la suite. Los triggers/eventos que se prueban son reales. El recorrido `catalog` dispara la API normal del sincronizador y el evento nativo de inventario; la prueba de n8n verifica por separado la propagación automática sin llamar al destino desde el test. El ciclo completo ERP usa el worker real. Los tiempos de espera son acotados y una ausencia de propagación falla.

El adaptador ERPNext y su aplicación están versionados en `quality/services/erpnext/` como snapshot del código existente en `erpnext-production`; `quality/erpnext-source.json` registra los hashes de origen. Este snapshot evita depender de carpetas externas al repositorio en CI. Cuando cambie ese adaptador, actualizar el snapshot con su revisión y validar `full`; los cambios de ese directorio activan ese recorrido en el gate. No se toma una copia de la base de datos productiva. `quality/docker/erpnext-entrypoint.sh` adapta únicamente los montajes `sites/logs` que Docker hereda de la imagen base; ejecuta los mismos scripts y el mismo worker del snapshot.

El backend de pruebas conserva un adaptador del migrador Medusa 2.15.3 para la emulación AMD64 en equipos ARM: ejecuta las mismas migraciones SQL sin el bloqueo asesor adicional entre procesos. Solo actúa cuando `QUALITY_QEMU_MIGRATION=1` (valor local por defecto); `QUALITY_QEMU_MIGRATION=0 make qa-ci` mantiene el bloqueo normal. La workflow de GitHub fija `0` en su runner AMD64. Estas pruebas locales no certifican concurrencia entre migradores y el adaptador no se incorpora a la imagen productiva.

## E2E y contratos

Se usa **Playwright Python**, con Chromium de la imagen oficial y `pytest-playwright`. Se navega contra el Next y Medusa reales del Compose. El navegador usa `https://storefront-tls:8443` con un certificado local de pruebas, para conservar el comportamiento de las cookies `Secure` de producción; Playwright confía en ese certificado solo en su contexto de pruebas. El certificado y su clave se generan dentro de Docker en `.local-quality/tls/`, fuera de Git y de los artefactos de CI. Se verifica catálogo, filtros de publicación/precio, búsqueda ISBN, ficha, portadas, menú móvil, carrusel, bolsa y la exigencia de autenticación al continuar al pago. Las trazas y capturas de fallo son artefactos del test.

Los contratos Python usan `requests` y JSON Schema: estructura, tipos, COP, precio calculado, vínculo Directus, permisos, errores 400/401/403/404/422, cantidades enteras y respuestas acotadas del contenido. No se aprueba una integración entre aplicaciones propias usando respuestas HTTP simuladas.

Google OAuth y Mercado Pago son proveedores externos: **no se realiza un cobro externo ni un login real en CI**. Tanto el recorrido core como el completo verifican la creación y lectura de un pedido. La compra integrada utiliza un cliente ficticio registrado y `pp_system_default`, el proveedor de prueba local de Medusa. La autenticación del comprador de pruebas se limita al entorno aislado. No se afirma que esta prueba valide la autorización de Google ni el procesamiento real de Mercado Pago. El video se verifica como recurso y carga diferida; no se reproduce un proveedor remoto en el gate.

## Referencias visuales

Se comparan píxeles en Linux/Chromium fijado, escritorio 1280×900 y móvil 390×844: principal, catálogo, búsqueda, ficha y bolsa. Se esperan fuentes e imágenes, se reduce movimiento, se fija el reloj de los SVG animados y se oculta el cursor decorativo. La tolerancia técnica está en `quality/visual.py`; se guarda imagen actual y diff cuando falla.

```sh
make qa-baselines
# Inspeccionar quality/baselines/*.png y guardar los cambios aprobados en el commit.
make qa-visual
```

Una referencia inexistente falla. CI **no puede generar ni aprobar referencias**: `--update-visuals` se rechaza cuando `CI` está definido. Actualizar una captura por un fallo sin revisar la diferencia no cuenta como validación.

## Rendimiento

`quality/budgets.json` fija límites explícitos de tamaño de catálogo/búsqueda, tiempos de respuesta tras warm-up, navegación concurrente con máximo de tres clientes, LCP/CLS observados en Chromium y respuesta al escribir un ISBN. Hay un libro con descripción extensa para detectar regresiones de serialización en los listados. La búsqueda del contenido debe seguir devolviendo fragmentos pequeños.

Se guardan muestras y métricas en `.local-quality/reports/performance`. Estas pruebas detectan regresiones en Docker/CI; no son estadísticas de usuarios reales ni sustituyen métricas de producción. La ventana móvil comprueba esa presentación y su tiempo de carga; no emula una red celular.

## PR: comando, hook y CI

```sh
make qa-hooks
# Con las fuentes y referencias aprobadas ya guardadas en commits:
make qa-pr-check
make pr PR_ARGS="--draft --fill"
make pr PR_REPO=libreria-medusa PR_ARGS="--draft --fill"
```

El comando `pr` ejecuta las validaciones antes de llamar a `gh pr create`. El hook `pre-push` aplica el mismo gate al repositorio raíz y a sus submódulos. `AGENTS.md` exige este flujo al pedir un PR al agente. Git no tiene un evento nativo `pre-pr`: un usuario puede crear un PR desde la web o saltarse hooks locales, por lo que el control remoto es necesario para impedir una fusión sin pruebas.

El recibo local registra todas las suites, alcance, hora y una huella de HEAD y de los archivos de cada repositorio, incluidos los cambios no ignorados. Caduca a las 24 horas y se invalida al cambiar las fuentes; un fallo no emite recibo. Las imágenes precargadas en CI deben llevar la misma huella de las fuentes. Un conjunto verde de otro commit o una imagen obsoleta no sirven para crear el PR mediante este comando. Los cambios de fronteras amplían la cobertura a `catalog` o `full`; no reducen el core obligatorio.

El hook no reemplaza otros hooks existentes: el instalador se detiene si encuentra un `core.hooksPath` diferente para poder integrarlos. La creación del PR exige un árbol de trabajo limpio en el repositorio destino.

### Activar en GitHub

1. Publicar primero los archivos de calidad de `libreria-onix` en `main`; después, los wrappers de cada aplicación. Las workflows de los componentes privados reutilizan esa revisión del padre y sustituyen únicamente el componente bajo revisión. Akeneo es público: su workflow descarga la infraestructura privada mediante un secreto de lectura y ejecuta los mismos comandos, porque GitHub no permite llamar desde un repositorio público a una workflow reutilizable privada.
2. Si los submódulos son privados, configurar `SUBMODULES_READ_TOKEN` con lectura de esos repositorios en el contexto que ejecuta el workflow (padre y cada componente; los secretos de repositorio no se heredan entre repositorios). Habilitar el acceso a la workflow reutilizable del padre desde los repositorios privados del mismo propietario. Akeneo necesita además lectura del padre. No se necesitan secretos productivos.
3. En las reglas de la rama de destino exigir el check **`quality-gate`** (en un workflow reutilizado, seleccionar el nombre que presenta GitHub después de la primera ejecución) y una rama actualizada. **La configuración local de una workflow no activa por sí sola esta protección remota.**
4. El workflow se ejecuta en cada PR, sin filtros de rutas que puedan dejar el check obligatorio pendiente. Usa caché de imágenes/dependencias, ejecuta el core rápido y añade recorridos afectados. Sube informes siempre y limpia únicamente su proyecto Compose.

Los repositorios privados necesitan un plan GitHub compatible con protección de ramas; una respuesta 403 que solicita GitHub Pro impide activar el requisito y no se considera protección habilitada. No se cambia la visibilidad para evitar esa limitación.

No se cambia la protección de las ramas ni se crea un PR durante la instalación local. Una vez publicados los archivos y activada la regla anterior, una fusión queda condicionada al check remoto; el wrapper/hook ofrece el bloqueo temprano local.

Referencias: [Playwright Python en Docker](https://playwright.dev/python/docs/docker), [plugin pytest y trazas](https://playwright.dev/python/docs/test-runners), [checks obligatorios de GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

## Artefactos y limpieza

Los JUnit XML, capturas, diferencias, trazas y métricas quedan en `.local-quality/reports/`. Los tokens del comprador ficticio y credenciales OAuth locales se guardan fuera de Git en `.local-quality/fixture.json` y `runtime.json`; no se incluyen como artefactos de CI. `make qa-down` elimina únicamente contenedores, redes y volúmenes del proyecto `literaria-quality`, conservando referencias e informes.

Validación inicial y mediciones locales: [VALIDATION.md](VALIDATION.md).

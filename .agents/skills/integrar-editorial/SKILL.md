---
name: integrar-editorial
description: Incorpora una editorial al catálogo de BooksStores, construye su extractor por ISBN, configura sus librerías de destino en ERPNext y valida la primera carga CSV hasta las tiendas. Úsala para altas o ampliaciones de destino de editoriales.
---

# Integrar una editorial

Trabaja desde la raíz del monorepo y lee primero `PROGRESS.md`, `AGENTS.md` y la documentación vigente de `apps/enriquecimiento-editorial/README.md`. La creación de esta skill no autoriza escrituras directas de producción. Respeta las autorizaciones actuales de la sesión y las fusiones a `develop`; prepara la configuración versionada y deja las operaciones reservadas a la persona operadora como pasos concretos verificables.

## Definir el alta

Obtén el nombre editorial del CSV, sus alias verificables, el sitio oficial y las librerías solicitadas. Consulta lo que ya existe antes de preguntar. Para cada destino distingue catálogo nuevo (Literaria/Filosófica) de ejemplares usados (Segundazo): un CSV de proveedor no representa ejemplares usados ni acredita su estado o fotos.

ERPNext es la fuente de verdad de la relación editorial → librerías. n8n identifica las editoriales del archivo y envía esa identificación a ERPNext; no decidas ni dupliques destinos en n8n. Cada recepción produce un lote nativo por editorial y librería. La ficha bibliográfica es compartida; ofertas, costos, disponibilidad y canal comercial respetan sus identidades por librería.

La descarga de Celesa es manual porque requiere autenticación. Solicita el CSV o espera la recepción correspondiente; no implementes la descarga ni automatices el botón Excel. Conserva la URL fijada de fondo/descarga en el registro editorial si está verificada, sin inventar el código de la editorial ni confundir una URL de listado con una descarga directa.

## Implementar y configurar

Lee [el mapa de integración](references/integracion.md) para localizar las fronteras reales. Reutiliza el extractor existente si cubre esa editorial y formato; de lo contrario implementa uno por ISBN exacto sobre el sitio oficial. Respeta robots, pausas y una única extracción activa. Verifica la edición impresa; no sustituyas un ISBN por otro formato ni completes datos ausentes por inferencia. Conserva fuentes, precisión de fechas y metadatos curados.

Registra explícitamente el scraper en CLI, worker, ONIX y validación de medios. Evita que un nombre desconocido caiga en el extractor predeterminado de otra editorial. Provisiona asociaciones de Directus por alias de forma idempotente: acepta la equivalente y reporta duplicadas o incompatibles; no las sobrescribas silenciosamente. Separa asociación activa de publicación real.

Configura en Celesa Publisher de ERPNext los nombres/alias y cada librería de destino. No uses una librería predeterminada si falta asociación. Concilia la exclusividad existente con los destinos solicitados. Costos, precio, disponibilidad y activación comercial requieren política operativa explícita; el CSV no declara stock propio, disponibilidad confirmada, plazo ni costos. No inventes valores. La recepción automática trata cada archivo como catálogo disponible por editorial y librería: no uses un fragmento como si fuera el fondo completo. Procesa filas válidas y registra rechazadas; consulta la matriz de primera carga para la retirada de ausentes y sus salvaguardas.

## Gate y entrega técnica

Antes de agregar un archivo ejecutable nuevo, consulta la política de impacto de la rama base. Si su ruta está bloqueada, abre y completa primero el PR de clasificación con sus pruebas; luego actualiza la rama funcional y valida de nuevo. No clasifiques scripts como documentación ni copies una regla amplia para eludir recorridos afectados.

Para scrapers, prueba HTML controlado de edición correcta, ISBN distinto, ebook, HTTP fallido, datos ausentes y fuentes externas no permitidas. Para asociaciones, prueba primer alta, repetición y conflicto. Para recepción CSV usa n8n y ERPNext reales en QA: identificación, alias, múltiples editoriales/destinos, ausencia de configuración, errores por fila, duplicados concurrentes y reanudación tras aplicar sin repetir efectos. El disparo debe entrar por el webhook real, no sustituirse por una llamada directa a ERPNext. La ruta `celesa-intake` del gate incluye la tienda real y el Pact de Literaria; comprueba que el plan seleccione también los contratos y recorridos de las demás librerías que modifiques. Una muestra automática confirmada no sustituye la validación de primera carga por cada destino solicitado.

Ejecuta `make verify-quick`; guarda los cambios en commits y ejecuta `make qa-pr-check` sobre la base correcta antes de `make pr`. Sigue los checks y la política de fusión del AGENTS vigente sobre el SHA exacto. No confundas el gate aprobado con una carga productiva aplicada.

## Primera carga y cierre

Usa [la matriz de primera carga](references/primera-carga.md). Reanuda un lote existente por ID y huella antes de crear otro. La primera carga debe comprobar el flujo ERPNext → Directus → Akeneo → Medusa → cada tienda elegida, con datos controlados en QA y evidencia operativa real únicamente dentro del permiso disponible.

Distingue implementación lista, configuración pendiente, carga aplicada, enriquecimiento completo y publicación comprobada. Si no hay autorización o CSV real, entrega la ubicación de recepción y el procedimiento exacto; no afirmes que la primera carga productiva pasó. Mantén los pendientes explícitos. Registra resultados en `docs/validaciones/` y el siguiente paso en `PROGRESS.md`.

# Un único repositorio para la librería

`AsurasDev/libreria-onix` contiene el código de cada proyecto en un directorio normal. Un clone incluye Directus, n8n, Akeneo, Medusa, el proveedor Mercado Pago, ERPNext, Odoo y los auxiliares. No hay submódulos ni repositorios Git anidados.

## Mecanismos transversales

- `.github/workflows/quality.yml`: único CI, un checkout, token automático de GitHub Actions.
- `Makefile`, `.githooks/`, `AGENTS.md`: comandos y política compartida de cambios y PR.
- `test/quality/`: Docker aislado, contratos Python, integración entre aplicaciones, Playwright Python, referencias visuales y presupuestos.
- `test/integracion/`: recorridos auxiliares y herramientas de integración.
- `docs/` y `projects.json`: documentación y procedencia de cada proyecto importado.

Los antiguos wrappers de CI de cada componente fueron retirados de este árbol. El gate calcula una huella de HEAD y de los archivos del único repositorio; rechaza gitlinks y exige reconstruir/validar cuando las fuentes cambian. `make clone` verifica que todos los proyectos estén presentes, sin descargar nada. Las pruebas ERP usan directamente `integraciones/erpnext/`, evitando mantener una segunda copia de la aplicación en QA.

## Historial y recuperación

El historial del repositorio principal se conserva. `projects.json` registra la URL y revisión exactas de los proyectos importados; sus repositorios históricos siguen disponibles. En esta estación de trabajo los metadatos Git anteriores se conservaron bajo `.local-quality/monorepo-migration/` y `.git/modules/`, fuera del código publicado. La migración incorpora sus fuentes normales, sin reescribir ramas remotas históricas. Se excluyen dependencias generadas que estaban versionadas antiguamente (`node_modules`) y sesiones históricas de auditoría (`libreria/qa/`); sus archivos locales se conservan.

## Entornos y publicación

Cada aplicación conserva sus scripts y Dockerfile. Unificar el código no modifica las bases de datos ni obliga a combinar los servicios en ejecución. Las carpetas ERP/Odoo externas a este checkout, sus credenciales y volúmenes locales se conservan para no romper los entornos existentes; las fuentes versionadas pasan a ser las del monorepo.

Para un cambio futuro en la fuente de un servicio desplegado, seleccionar este repositorio y la carpeta del proyecto correspondiente, conservando sus variables y datos. Esta migración no cambia por sí sola la conexión de los servicios existentes a sus repositorios históricos ni realiza un despliegue productivo.

Los secretos de servicios externos se configuran únicamente cuando esa integración los requiere. El token adicional entre repositorios desaparece del CI. La obligación de aprobar `quality-gate` en un repositorio privado sigue dependiendo de un plan de GitHub compatible: el monorepo elimina la necesidad de lectura cruzada, no esa restricción del proveedor.

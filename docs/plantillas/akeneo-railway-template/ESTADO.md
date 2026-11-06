# Akeneo PIM Community Edition en Railway

Plantilla creada y verificada el 28 de septiembre de 2026.

- Editor: https://railway.com/workspace/templates/10a06a4e-a6a8-4186-9819-9ed50a2703fa
- Código: CVy6ml
- Estado: UNPUBLISHED (borrador).
- Proyecto base: https://railway.com/project/d42f1e0e-ad41-4a7c-9054-5a723e071a8e
- Referencia original: libreria-medusa, sin modificaciones.

## Contenido

Akeneo CE 2026.3, MySQL 8.0.34 y Elasticsearch 8.17.0; tres volúmenes persistentes; conexiones privadas; dominio público para Akeneo; secretos nuevos por instalación. La rama es agent/railway-deployment. El correo inicial es admin@example.com y debe cambiarse al desplegar.

## Verificación

La configuración guardada se volvió a consultar y coincide con template.config.json. Se comprobaron los tres servicios y sus volúmenes, todas las variables predeterminadas, las referencias entre servicios y la rama del código. railway-template.json contiene la exportación final del borrador y README.md su documentación.

No se realizó una prueba completa de instalación y primer inicio de sesión. Railway lanzó automáticamente dos despliegues del proyecto base durante la preparación: Akeneo falló y MySQL arrancó; se solicitó detener MySQL. La plantilla sigue sin publicarse en el catálogo.

El generador de Railway eliminó inicialmente los valores constantes y la rama. Esos campos se restauraron en el borrador y se verificaron después de guardar. Volver a generar una plantilla desde el proyecto base requiere repetir esa revisión.

Los archivos environment.patch.json y template.patch.json son registros de configuración de esta preparación, no comandos que deban ejecutarse para desplegar la plantilla.

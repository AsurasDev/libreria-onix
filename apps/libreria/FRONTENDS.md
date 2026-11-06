# Frontends independientes

| Librería | Carpeta | Paquete | Servicio Railway |
| --- | --- | --- | --- |
| Literaria | frontends/literaria | @dtc/storefront | storefront |
| Segundazo Libros | frontends/segundazo | @dtc/storefront-segundazo | segundazo-libros |
| Filosófica | frontends/filosofica | @dtc/storefront-filosofica | filosofica |

Cada aplicación dispone de sus propias rutas, componentes, estilos, recursos y pruebas. Pueden evolucionar de manera independiente. La copia inicial conserva el funcionamiento comercial probado; no hay enlaces simbólicos ni importaciones de interfaz entre tiendas. El backend sigue compartido, con un canal y clave publicable exclusivos por librería.

Literaria conserva frontends/literaria para mantener compatibilidad con el entorno quality y las integraciones existentes. Segundazo conserva su experiencia de ejemplares usados, condición y fotografías. Filosófica dispone de sus propios textos de filosofía, pensamiento y ensayo, sin obtener la portada de la tienda de la configuración compartida de Literaria.

Cada Dockerfile usa el contexto libreria y construye únicamente su paquete. Configurar NEXT_PUBLIC_MEDUSA_BACKEND_URL, NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY, NEXT_PUBLIC_SALES_CHANNEL_ID, NEXT_PUBLIC_SITE_URL y NEXT_PUBLIC_BASE_URL por servicio. Las variables públicas se aplican durante la construcción. La identidad de marca queda fijada en cada aplicación.

Los cambios en una tienda no se propagan automáticamente a las otras. Las correcciones comerciales o de seguridad que sean comunes se deben revisar y aplicar en cada aplicación. Una futura extracción de utilidades compartidas debe mantener independientes las rutas y la presentación.

## Desarrollo local

- npm run literaria:dev (8000)
- npm run segundazo:dev (8001)
- npm run filosofica:dev (8002)

## Validación

Las pruebas existentes de Literaria permanecen en frontends/literaria/tests. Cada nueva aplicación tiene su propia copia de las pruebas comerciales y puede ampliarla para su experiencia. La suite completa y el gate del monorepo continúan siendo los documentados en test/quality/README.md y AGENTS.md.


## Estado de publicación · 21 de octubre de 2026

El código independiente está preparado. Se actualizaron las rutas Dockerfile de los servicios Segundazo y Filosófica en Railway. Los intentos de publicar los tres frontends fueron rechazados por Railway con `Deploys have been paused temporarily`. El estado oficial confirma una incidencia general con compilaciones y despliegues pausados: https://status.railway.com/. No se crearon nuevos despliegues; siguen activas las versiones anteriores que comparten la fuente original.

Al restablecerse Railway, publicar cada servicio desde el contexto libreria con `railway up . --path-as-root --project 6b86d28f-e338-4b4a-bb62-ee8489f183a8 --environment production --service <servicio> --detach -m "Separate storefront application"`. Usar `storefront`, `segundazo-libros` o `filosofica` según la tabla y prefijar RAILWAY_CALLER y RAILWAY_AGENT_SESSION según la skill Railway. Verificar estado SUCCESS y la marca de cada URL antes de declarar publicado el cambio.


## Comprobaciones de esta separación

Pasaron 87 pruebas por aplicación (261 en total), las comprobaciones TypeScript de las tres aplicaciones y las construcciones Next.js de los nuevos frontends Segundazo y Filosófica. El lockfile conserva las versiones existentes y registra ambos paquetes; npm ci en modo dry-run valida la selección de los workspaces.

Las construcciones locales utilizaron valores de prueba, sin credenciales de producción. Las fuentes de catálogo locales no estaban disponibles: estas compilaciones validan el frontend y no equivalen a pruebas de integración de los servicios. La suite completa make qa-full no se ejecutó en esta separación. El Dockerfile de calidad ahora comprueba TypeScript y las pruebas de las tres aplicaciones antes de construir Literaria para los E2E existentes.

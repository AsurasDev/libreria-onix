# Auditoría de reorganización — 31 oct 2026

Estructura y manifiesto verificados; rutas relativas de producción reparadas; Docker Compose usa la raíz correcta. Los nombres de repositorios históricos, dominios y rutas internas de contenedores se conservan porque no son rutas del workspace.

Railway: nueve servicios de aplicación tienen cambios preparados, sin aplicar. El mapa esperado está en ../railway-componentes.json. Directus y los servicios de datos usan imágenes y no requieren mover sus raíces. Las versiones actualmente desplegadas no equivalen todavía a este árbol reorganizado.

Validación rápida: 17 guardrails y 5 contratos Node pasan. Se exige make qa-pr-check sobre el commit antes de publicar.

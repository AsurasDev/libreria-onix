# Organización del proyecto

Los componentes viven en `apps/`:

- `apps/catalogo-libros/`: catálogo ONIX en Directus.
- `apps/pim/`: Akeneo PIM.
- `apps/inventario/`: ERPNext, scripts y configuración.
- `apps/libreria/`: backend, frontends y proveedor Mercado Pago.
- `apps/enriquecimiento-editorial/`: worker y extractores.
- `apps/monitoring/`: observabilidad.
- `apps/integraciones/n8n/`: orquestación.

Pruebas en `test/`, documentación en `docs/` y configuración compartida en la raíz. El mapa de rutas esperado de Railway está en `docs/railway-componentes.json`; los cambios remotos siguen pendientes de validación integral.

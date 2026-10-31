# Organización por componentes

- `pim/`: Akeneo PIM.
- `catalogo-onix/`: catálogo Directus y modelo ONIX.
- `libreria/backend/`: backend Medusa.
- `libreria/frontends/{literaria,filosofica,segundazo}/`: tiendas.
- `integraciones/`: ERPNext, Odoo, n8n, pagos, enriquecimiento y monitorización. ERPNext tiene una sola copia de código, junto con Compose y configuración de despliegue.
- `test/quality/`: suite y gate compartidos.
- `test/integracion/`: pruebas de integración.
- `docs/`: documentación y evidencias.

`archive/` conserva copias históricas locales ignoradas. Los entornos no son componentes separados. No se han modificado servicios remotos.

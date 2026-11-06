> La entrada reproducible de calidad local/CI es ahora [test/quality/README.md](../test/quality/README.md), con `make qa`, Playwright Python, contratos Python, visuales y rendimiento. Los scripts de este directorio se conservan como recorridos históricos y herramientas auxiliares; no sustituyen al gate de PR.

# E2E local Directus → n8n → Akeneo → inventario Medusa

El runner levanta servicios reales con `docker run` individuales; no usa Docker
Compose. Crea cinco ISBN fijos desde `fixtures/catalog.mjs`, con título, subtítulo,
autor, editorial, dos subjects, descripción, PVP EUR/ES, stock, portada, foto de
autor, logo editorial y PDF de muestra.

La prueba comprueba:

1. MinIO conserva los objetos privados y Directus sirve únicamente los assets
   etiquetados `LIBRERIA-ONIX` por `/assets/:id` con MIME correcto.
2. n8n rechaza una llamada sin firma. Directus dispara dos veces el webhook del
   flujo 01 y Akeneo conserva `marketing_copy` y recibe `onix_cover_url`, pero no
   binarios, fotos, logos ni biografía. No existe ningún disparador periódico.
3. La API Admin nativa crea inventario en `warehouse-co`. El subscriber de Medusa
   crea un único producto por ISBN, consulta la equivalencia EUR/COP persistida,
   convierte el PVP EUR y lo publica con `catalog_sync_status=ready`.
4. Reconciliar dos veces preserva IDs, actualizar stock no recrea inventario, un
   ISBN inválido termina en error sin producto y un ISBN válido sin fuentes queda
   `awaiting_sources`.
5. La Store API y Playwright confirman los cinco precios COP exactos, el stock real
   y todos los metadatos visibles; portada, foto y logo cargan desde Directus sin
   placeholders.
6. La ruta heredada `/co/products/:isbn` redirige a la ficha canónica
   `/co/producto/:isbn` y una segunda ejecución no crea duplicados.

El flujo `02-akeneo-a-medusa.json` está retirado y no se importa: la autoridad de
entrada es el inventario nativo de Medusa.

## Ejecución

```bash
make test-local
```

El entorno usa nombres `libreria-onix-e2e-*` y se elimina al terminar. Para
conservarlo durante una inspección:

```bash
KEEP_CONTAINERS=1 make test-local
make clean-local
```

El resultado estructurado queda en `.local-integration/report.json`; Playwright
guarda trazas, capturas y su informe HTML en ese mismo directorio.

Las imágenes principales están fijadas: Directus 12.1.1, PostgreSQL 17, MySQL
8.0.34, Elasticsearch 8.17, n8n 2.35.3, MinIO, Medusa local y Playwright 1.62.1.
Akeneo usa su API real bajo AMD64.

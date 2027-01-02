# librería ONIX

Cadena de catálogo editorial: los libros se describen en **ONIX for Books** dentro de
Directus, se proyectan a **Akeneo PIM** como productos, y de ahí llegan a una tienda
**Medusa**. **n8n** orquesta. Todo corre en Railway.

Este repositorio contiene los servicios compartidos de catálogo, inventario e integración. La calidad conjunta ensambla las revisiones exactas de Medusa y de las tiendas declaradas en [test/quality/multirepo.json](test/quality/multirepo.json).

La estructura detallada está en [docs/organizacion-proyecto.md](docs/organizacion-proyecto.md).

```bash
git clone https://github.com/AsurasDev/libreria-onix.git
cd libreria-onix
git fetch origin develop
make clone BASE=origin/develop
make qa-pr-check BASE=origin/develop
```

## Los proyectos

| Carpeta | Proyecto |
| --- | --- |
| [onix-directus](apps/catalogo-libros/) | Modelo ONIX, migraciones y sincronizador hacia Akeneo |
| [onix-n8n](apps/integraciones/n8n/) | Orquestación del webhook Directus → Akeneo |
| [akeneo-pim](apps/pim/) | Aplicación Akeneo PIM y extensiones ONIX |
| [libreria-backend](https://github.com/AsurasDev/libreria-backend) | Medusa y proveedor MercadoPago Checkout Pro |
| [libreria-frontend-literaria](https://github.com/AsurasDev/libreria-frontend-literaria) | Aplicación de Literaria |
| [libreria-frontend-filosofica](https://github.com/AsurasDev/libreria-frontend-filosofica) | Aplicación de Filosófica |
| [libreria-frontend-segundazo](https://github.com/AsurasDev/libreria-frontend-segundazo) | Aplicación de Segundazo |
| [libreria-frontends](https://github.com/AsurasDev/libreria-frontends) | Pasarelas e insumos de QA conjunto |
| [erpnext-production](apps/inventario/) | Aplicación ERPNext, imagen y puente comercial usados también en QA |
| [erpnext-local](apps/inventario/) | Configuración local, scripts y pruebas puras de ERPNext |
| [publisher-enrichment](apps/enriquecimiento-editorial/) | Enriquecimiento editorial y extracción de recursos |

[projects.json](projects.json) conserva las revisiones de origen de los proyectos importados. [docs/monorepo.md](docs/monorepo.md) documenta la migración y los límites con los entornos existentes.

El gate local obtiene las revisiones fijadas con el acceso autenticado de GitHub. Cada repositorio conserva sus PR y la suite conjunta verifica los contratos de los tres.

## El flujo

```
┌─────────────┐  Event Hook firmado  ┌─────────────┐ /sync/products/async ┌─────────────┐
│  Directus   │ ───────────────────▶ │    n8n      │ ───────────────▶ │   Akeneo    │
│ ONIX/MinIO  │      webhook         │  flujo 01   │    onix-sync     │     PIM     │
└─────────────┘                      └─────────────┘                  └──────┬──────┘
       ▲                                                                    │
       └──────── consultas por ISBN ───── Medusa/inventario ────────────────┘
```

Cada alta o cambio de catálogo dispara el webhook inmediatamente. El flujo no tiene
cron: valida su secreto, confirma la recepción con `202` y encola la sincronización.
`onix-sync` fusiona las ráfagas y las procesa en segundo plano, sin ocupar una
ejecución de n8n durante cada reconciliación de Akeneo.

## Quién manda sobre cada dato

La regla que sostiene el diseño: **flujo en un solo sentido y ningún atributo con dos
dueños**.

- **Directus** es la autoridad bibliográfica: identificadores, colaboradores, materias,
  idiomas, formato, fechas, medidas.
- **Akeneo** es la autoridad comercial: copy de marketing, categorías de tienda,
  atributos por canal, activación.
- **Medusa** no autora nada del catálogo; lo recibe.

Si alguien edita en Akeneo un campo que Directus posee, la siguiente pasada lo
sobreescribe sin avisar. Akeneo Community no tiene permisos por atributo, así que esto
es una convención de equipo: los campos de origen ONIX llevan prefijo `onix_`.

## Documentación

- [`docs/arquitectura.md`](docs/arquitectura.md) — las decisiones que costaron trabajo y
  que no conviene deshacer sin leer primero.
- [`docs/operacion.md`](docs/operacion.md) — puesta en marcha desde cero, verificación
  end-to-end y qué hacer cuando algo falla.

## Comandos

```bash
make clone BASE=origin/develop # prepara las revisiones de comercio fijadas
make test      # pruebas del modelo ONIX
make status    # estado del proyecto Railway enlazado (solo lectura)
make test-local # E2E local con Docker, sin Docker Compose
```

Los targets que tocan producción (`make prod-onix-verify`, `make prod-sync`) son solo
para personas: exigen `CONFIRM_PRODUCTION=yes` y una terminal interactiva.

## Prueba local repetible

`make test-local` levanta contenedores individuales en una red Docker dedicada. Usa
Directus y Akeneo reales, dispara el flujo 01 mediante un Event Hook real, completa un campo comercial
directamente en Akeneo y repite la sincronización para comprobar que ese campo se
conserva. El flujo 02 permanece retirado; Medusa se reconcilia desde el inventario
nativo y comprueba todos los campos del producto.

La prueba no usa Docker Compose. Sus nombres empiezan por `libreria-onix-e2e-` y se
limpian automáticamente. Para conservar el entorno al fallar:

```bash
KEEP_CONTAINERS=1 make test-local
make clean-local
```

La primera ejecución construye una imagen de Akeneo orientada solo a API y puede tardar
varios minutos. Los detalles y el alcance están en
[`test/integracion/README.md`](test/integracion/README.md).

## Prueba de producción con Playwright (retirada)

El E2E que escribía en Railway producción (`make test-production`,
`make test-erp-production`) se retiró el 2026-11-07: dejaba datos y usuarios en
producción y exigía cero pedidos. Su sustituto será el E2E contra el entorno staging
(plan en [`docs/harness-agentes.md`](docs/harness-agentes.md)). El código sigue en el
historial de Git. La suite Playwright local se conserva en `test/integracion/browser/`.

## Calidad reproducible para cambios locales y PR

Para un PR, ejecuta `make qa-pr-check BASE=<rama-base>` desde este repositorio. Para recorrer QA manualmente, ejecuta `make clone BASE=<rama-base>` y entra en el ensamblaje de ese HEAD bajo `.local-quality/revisiones/`. Allí puedes ejecutar `make qa-up` y `make qa-test`, o `make qa-ci` para la validación rápida. La suite Docker incluye E2E con **Playwright Python**, contratos Python, comparación visual, rendimiento e integración real entre aplicaciones. `make qa-full` amplía el recorrido a ERPNext, n8n y Akeneo.

Consulta [test/quality/README.md](test/quality/README.md) para elegir dos o varias aplicaciones, actualizar referencias visuales, instalar el hook `pre-push` y crear PR mediante `make pr`. El gate conserva recibos ligados a las fuentes; GitHub requiere activar el check obligatorio para bloquear una fusión desde la web.

## Aplicaciones de tienda

Literaria, Filosófica y Segundazo tienen proyectos independientes en Railway. Cada proyecto ejecuta su frontend, Medusa, PostgreSQL y Redis. El mapa describe los dominios y las ramas que publican por tienda. [Mapa de servicios](docs/system-map.md#proyectos-independientes)

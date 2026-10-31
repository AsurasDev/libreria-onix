# librería ONIX

Cadena de catálogo editorial: los libros se describen en **ONIX for Books** dentro de
Directus, se proyectan a **Akeneo PIM** como productos, y de ahí llegan a una tienda
**Medusa**. **n8n** orquesta. Todo corre en Railway.

Este **monorepo contiene el código de todos los proyectos**. Los componentes se agrupan en `pim/`, `catalogo-onix/`, `libreria/`, `integraciones/` y `test/`. CI, Make, hooks y documentación compartida viven en la raíz.

La estructura detallada está en [docs/organizacion-proyecto.md](docs/organizacion-proyecto.md).

```bash
git clone https://github.com/AsurasDev/libreria-onix.git
cd libreria-onix
make clone     # comprueba los proyectos incluidos; no descarga otros repositorios
make qa-ci
```

## Los proyectos

| Carpeta | Proyecto |
| --- | --- |
| [onix-directus](catalogo-onix/) | Modelo ONIX, migraciones y sincronizador hacia Akeneo |
| [onix-n8n](integraciones/n8n/) | Orquestación del webhook Directus → Akeneo |
| [akeneo-pim](pim/) | Aplicación Akeneo PIM y extensiones ONIX |
| [libreria-medusa](libreria/) | Backend Medusa y tienda Next.js |
| [medusa-payment-mercadopago](integraciones/mercadopago/) | Proveedor de pagos Checkout Pro |
| [erpnext-production](integraciones/erpnext/) | Aplicación ERPNext, imagen y puente comercial usados también en QA |
| [erpnext-local](integraciones/erpnext/) | Configuración local, scripts y pruebas puras de ERPNext |
| [odoo-local](integraciones/odoo/) | Proyecto local de evaluación Odoo |
| [publisher-enrichment](integraciones/enriquecimiento-editorial/) | Enriquecimiento editorial y extracción de recursos |
| [mercadopago-railway-sandbox](integraciones/sandbox-pagos/) | Aplicaciones del entorno de pruebas de pagos |

[projects.json](projects.json) conserva las revisiones de origen de los proyectos importados. [docs/monorepo.md](docs/monorepo.md) documenta la migración y los límites con los entornos existentes.

GitHub Actions hace un único checkout con su credencial automática. No necesita un token para leer otros repositorios. Los cambios entre aplicaciones se revisan en un solo PR.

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
make clone     # comprueba que el checkout incluye todos los proyectos
make test      # pruebas del modelo ONIX
make verify    # verificación contra los servicios desplegados
make sync      # dispara una sincronización Directus → Akeneo a mano
make status    # estado de los tres proyectos de Railway
make test-local # E2E local con Docker, sin Docker Compose
make test-production # E2E Playwright de 5 libros contra Railway production
```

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

## Prueba de producción con Playwright

`make test-production` crea cinco libros activos por la interfaz de Directus con
título, subtítulo, precio, autor, editorial, materias y descripción; espera y verifica
el Event Hook de Directus y el webhook publicado de n8n, completa `marketing_copy` en Akeneo y comprueba en
Medusa los cinco productos publicados, sus descripciones finales y el precio real de
sus variantes.
Cada ejecución guarda un manifiesto bajo `.production-integration/` y limpia por
ISBN, por lo que no depende de datos anteriores ni borra registros ajenos.

La preparación, las variables requeridas y el modo de conservar o limpiar los datos
están documentados en
[`test/integracion/production/README.md`](test/integracion/production/README.md).
La última ejecución se conserva para inspección y se limpia automáticamente justo al
iniciar la siguiente; use `RETAIN_LAST_RUN=0` para limpieza inmediata.

## Calidad reproducible para cambios locales y PR

La entrada actual es `make qa-up` + `make qa-test`, o `make qa-ci` para la validación rápida. La suite Docker incluye E2E con **Playwright Python**, contratos Python, comparación visual, rendimiento e integración real entre aplicaciones. `make qa-full` amplía el recorrido a ERPNext, n8n y Akeneo.

Consulta [test/quality/README.md](test/quality/README.md) para elegir dos o varias aplicaciones, actualizar referencias visuales, instalar el hook `pre-push` y crear PR mediante `make pr`. El gate conserva recibos ligados a las fuentes; GitHub requiere activar el check obligatorio para bloquear una fusión desde la web.

## Segundazo Libros

[Segundazo Libros](libreria/frontends/segundazo/configuracion/README.md) comparte inventario y bibliografía, con ejemplares usados identificados por SKU propio, condición y fotografías en ERPNext, integración n8n y tienda/canal independientes.

[Filosófica y cargas por librería](libreria/frontends/filosofica/configuracion/README.md) añade otra tienda de libros nuevos con la estrategia de Literaria, artículos y ofertas independientes y selección explícita del destino de las cargas de catálogo y existencias.


## Aplicaciones de tienda

Los tres frontends tienen código fuente independiente dentro del mismo repositorio: `libreria/frontends/literaria` (Literaria), `libreria/frontends/segundazo` y `libreria/frontends/filosofica`. Cada uno tiene sus propias rutas, componentes, estilos y Dockerfile. Ver [mapa y desarrollo de los frontends](libreria/FRONTENDS.md).

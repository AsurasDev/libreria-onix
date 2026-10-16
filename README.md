# librería ONIX

Cadena de catálogo editorial: los libros se describen en **ONIX for Books** dentro de
Directus, se proyectan a **Akeneo PIM** como productos, y de ahí llegan a una tienda
**Medusa**. **n8n** orquesta. Todo corre en Railway.

Este repositorio no contiene código: es el mapa. Los cuatro componentes son submódulos.

```bash
git clone --recurse-submodules https://github.com/AsurasDev/libreria-onix.git
```

Si ya lo clonaste sin submódulos: `make clone`.

## Los componentes

| Submódulo | Qué es | Proyecto Railway |
| --- | --- | --- |
| [`onix-directus`](https://github.com/AsurasDev/onix-directus) | Modelo ONIX (18 colecciones), migraciones y el servicio `onix-sync` que proyecta hacia Akeneo | `libreria-medusa` |
| [`onix-n8n`](https://github.com/AsurasDev/onix-n8n) | Dockerfile y el webhook activo Directus → Akeneo; el flujo hacia Medusa está retirado | `libreria-medusa` |
| [`akeneo-pim`](https://github.com/AsurasDev/pim-community-standard) | Fork de Akeneo PIM Community 2026.3 | `libreria-medusa` |
| [`libreria-medusa`](https://github.com/AsurasDev/libreria-medusa) | Backend Medusa v2 + storefront Next.js, con el conector que recibe los webhooks | `libreria-medusa` |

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
make clone     # trae o actualiza los cuatro submódulos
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
[`integration-tests/README.md`](integration-tests/README.md).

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
[`integration-tests/production/README.md`](integration-tests/production/README.md).
La última ejecución se conserva para inspección y se limpia automáticamente justo al
iniciar la siguiente; use `RETAIN_LAST_RUN=0` para limpieza inmediata.

## Calidad reproducible para cambios locales y PR

La entrada actual es `make qa-up` + `make qa-test`, o `make qa-ci` para la validación rápida. La suite Docker incluye E2E con **Playwright Python**, contratos Python, comparación visual, rendimiento e integración real entre aplicaciones. `make qa-full` amplía el recorrido a ERPNext, n8n y Akeneo.

Consulta [quality/README.md](quality/README.md) para elegir dos o varias aplicaciones, actualizar referencias visuales, instalar el hook `pre-push` y crear PR mediante `make pr`. El gate conserva recibos ligados a las fuentes; GitHub requiere activar el check obligatorio para bloquear una fusión desde la web.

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
| [`onix-directus`](https://github.com/AsurasDev/onix-directus) | Modelo ONIX (18 colecciones), migraciones y el servicio `onix-sync` que proyecta hacia Akeneo | `directus-onix-books` |
| [`onix-n8n`](https://github.com/AsurasDev/onix-n8n) | Dockerfile y los dos flujos que mueven la cadena | `directus-onix-books` |
| [`akeneo-pim`](https://github.com/AsurasDev/pim-community-standard) | Fork de Akeneo PIM Community 2026.3 | `akeneo-pim-community` |
| [`libreria-medusa`](https://github.com/AsurasDev/libreria-medusa) | Backend Medusa v2 + storefront Next.js, con el conector que recibe los webhooks | `libreria-medusa` |

## El flujo

```
┌─────────────┐   cron 15 min    ┌─────────────┐   cron 10 min    ┌─────────────┐
│  Directus   │ ───────────────▶ │   Akeneo    │ ───────────────▶ │   Medusa    │
│    ONIX     │   onix-sync      │     PIM     │  webhook + HMAC  │   tienda    │
└─────────────┘                  └─────────────┘                  └─────────────┘
   autoría          n8n · flujo 01      catálogo      n8n · flujo 02    comercio
 bibliográfica                        comercial
```

Un cambio en Directus llega al storefront en **25 minutos como máximo**. Las dos
ventanas se solapan unos minutos a propósito: es preferible reprocesar que perder un
cambio. Ninguna etapa borra en la siguiente — un libro inactivo viaja como
`enabled: false`.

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
```

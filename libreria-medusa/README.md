<p align="center">
  <a href="https://www.medusajs.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://user-images.githubusercontent.com/59018053/229103275-b5e482bb-4601-46e6-8142-244f531cebdb.svg">
    <source media="(prefers-color-scheme: light)" srcset="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    <img alt="Medusa logo" src="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    </picture>
  </a>
</p>
<h1 align="center">
  Medusa DTC Starter
</h1>

<h4 align="center">
  <a href="https://docs.medusajs.com">Documentation</a> |
  <a href="https://www.medusajs.com">Website</a>
</h4>

<p align="center">
  Building blocks for digital commerce
</p>
<p align="center">
  <a href="https://github.com/medusajs/medusa/blob/develop/LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Medusa is released under the MIT license." />
  </a>
  <a href="https://circleci.com/gh/medusajs/medusa">
    <img src="https://circleci.com/gh/medusajs/medusa.svg?style=shield" alt="Current CircleCI build status." />
  </a>
  <a href="https://github.com/medusajs/medusa/blob/develop/CONTRIBUTING.md">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat" alt="PRs welcome!" />
  </a>
    <a href="https://www.producthunt.com/posts/medusa"><img src="https://img.shields.io/badge/Product%20Hunt-%231%20Product%20of%20the%20Day-%23DA552E" alt="Product Hunt"></a>
  <a href="https://discord.gg/xpCwq3Kfn8">
    <img src="https://img.shields.io/badge/chat-on%20discord-7289DA.svg" alt="Discord Chat" />
  </a>
  <a href="https://twitter.com/intent/follow?screen_name=medusajs">
    <img src="https://img.shields.io/twitter/follow/medusajs.svg?label=Follow%20@medusajs" alt="Follow @medusajs" />
  </a>
</p>

# Medusa DTC Starter

A production-ready monorepo starter for direct-to-consumer ecommerce stores powered by Medusa and Next.js. Includes a fully featured storefront with product browsing, cart, checkout, customer accounts, and order management.

## Features

- All of [Medusa's commerce features](https://docs.medusajs.com/resources/commerce-modules)
- Región comercial única Colombia (COP)
- Product catalog with variant selection
- Cart with promotion codes
- Multi-step checkout with shipping and payment
- Customer accounts with order history and address management
- Order transfer between accounts

## Desarrollo local

### Pre-requisitos

- Node.js ≥ 20 y npm ≥ 11
- Docker CLI (para PostgreSQL — no se usa docker-compose)

### Setup inicial

```bash
make install          # instala dependencias del workspace
make services         # inicia PostgreSQL (5432) y Redis (6379) en Docker
```

Copia el `.env.template` del backend y ajusta la `DATABASE_URL`:

```bash
cp apps/backend/.env.template apps/backend/.env
# Editar: DATABASE_URL=postgresql://postgres:postgres@localhost:5432/libreria-medusa
# REDIS_URL ya apunta a localhost:6379 por defecto
```

### Lanzar los servicios

```bash
make dev              # backend (puerto 9000) + storefront (puerto 8000) en paralelo
# o por separado:
make backend          # solo Medusa (migra la DB al iniciar)
make storefront       # solo Next.js
```

### Detener PostgreSQL

```bash
make stop             # detiene y elimina el contenedor libreria-postgres
```

### Puerto ya en uso

Si `make postgres` o `make redis` devuelven `ERROR: el puerto X ya está en uso`:

```bash
# Ver qué ocupa el puerto (5432 o 6379)
lsof -i :5432 -sTCP:LISTEN
lsof -i :6379 -sTCP:LISTEN

# Opción A — detener postgres/redis local (Homebrew)
brew services stop postgresql@16   # o la versión instalada
brew services stop redis

# Opción B — detener otro contenedor Docker en ese puerto
docker stop <nombre-del-contenedor>

# Luego volver a intentar
make services
```

> **Nota**: `docker-compose` no se usa en este proyecto. PostgreSQL corre como contenedor
> Docker independiente vía `make postgres` (Constitución §VIII).

### Otros comandos

```bash
make help             # lista todos los targets disponibles
make build            # compila ambas apps con Turborepo
make seed             # ejecuta seeds de la base de datos
```

### Migrar una base existente a Colombia

La migración es idempotente y se niega a retirar regiones si ya existe alguna orden:

```bash
cd apps/backend
npx medusa exec src/migration-scripts/colombia-only-commerce.js
```

Deja una única región, zona fiscal, zona de servicio, opción de envío y bodega
Colombia/COP. Consolida las existencias históricas en `warehouse-co` (Bogotá) y
elimina precios de variante EUR/USD antes de retirar las entidades legacy. La
operación exige `orders=0`, puede reanudarse sin duplicar stock y valida sus
postcondiciones al finalizar.

El catálogo nace desde la API nativa de inventario: cada inventory item usa el
ISBN-13 como SKU y su existencia se carga en esa ubicación. Medusa crea un
producto en borrador, lo enriquece desde Akeneo y Directus y lo mantiene en
`awaiting_price` hasta que exista un precio comercial en COP; el PVP español en
EUR nunca se copia.

## Getting Started

### Deploy with Medusa Cloud

The fastest way to get started is deploying with [Medusa Cloud](https://cloud.medusajs.com):

1. [Create a Medusa Cloud account](https://cloud.medusajs.com)
2. Deploy this starter directly from your dashboard

### Local Installation

> **Prerequisites:
>
> - [Node.js](https://nodejs.org/) v20+
> - [PostgreSQL](https://www.postgresql.org/) v15+
> - [pnpm](https://pnpm.io/) v10+

1. Clone the repository and install dependencies:

```bash
git clone https://github.com/medusajs/dtc-starter.git
cd dtc-starter
pnpm install
```

2. Set up environment variables for the backend:

```bash
cp apps/backend/.env.template apps/backend/.env
```

3. Set the database URL in `apps/backend.env`:

```bash
# Replace with actual database URL, make sure the database exists.
DATABASE_URL=postgres://postgres:@localhost:5432/medusa-dtc-starter
```

4. Run migrations:

```bash
cd apps/backend
pnpm medusa db:migrate
```

5. Add admin user:

```bash
cd apps/backend
pnpm medusa user -e admin@test.com -p supersecret
```

6. Start Medusa backend:

```bash
cd apps/backend
pnpm dev
```

7. Open the admin dashboard at `localhost:9000/app` and log in. Retrieve your publishable API key at Settings > Publishable API key.

8. Set up environment variables for the storefront:

```bash
cp apps/storefront/.env.template apps/storefront/.env.local
```

9. Update `apps/storefront/.env.local` with your Medusa publishable API key:

```bash
NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_6c3...
```

10.  Start storefront:

```bash
cd apps/storefront
pnpm dev
```

The storefront runs on `http://localhost:8000`.

You can slo run the following command from the root to start both backend and storefront:

```bash
pnpm dev
```

## Configuration

The storefront is configured via environment variables in `apps/storefront/.env.local`:

| Variable | Description | Default |
|----------|-------------|---------|
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | Publishable API key from your Medusa backend | — |
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | URL of your Medusa backend | `http://localhost:9000` |
| `NEXT_PUBLIC_DEFAULT_REGION` | Región única de la tienda | `co` |
| `NEXT_PUBLIC_BASE_URL` | Base URL of the storefront | `https://localhost:8000` |
| `NEXT_PUBLIC_STRIPE_KEY` | Stripe publishable key (optional) | — |

## Resources

- [Medusa Documentation](https://docs.medusajs.com)
- [Medusa Cloud](https://cloud.medusajs.com)

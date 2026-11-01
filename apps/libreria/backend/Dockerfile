FROM node:22.22.2-alpine AS telemetry
WORKDIR /telemetry
COPY telemetry/ ./
RUN npm ci --ignore-scripts && npm run build

# Railway mantiene `backend` como rootDirectory y resuelve este archivo
# mediante `/backend/Dockerfile` desde el snapshot del monorepo.
# Stage 1: prod deps — cached by Docker layer cache on Railway.
# Only re-runs when medusa-server-package.json changes (Medusa version bumps).
FROM node:22-alpine AS deps
RUN npm install -g pnpm@9
WORKDIR /deps
COPY medusa-server-package.json package.json
COPY vendor ./vendor
COPY scripts/patch-inventory-release.cjs ./scripts/patch-inventory-release.cjs
RUN pnpm install --prod --ignore-scripts && node scripts/patch-inventory-release.cjs

# Stage 2: build — pnpm installs everything and compiles Medusa.
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /server
COPY package.json pnpm-lock.yaml ./
COPY vendor ./vendor
COPY scripts/patch-inventory-release.cjs ./scripts/patch-inventory-release.cjs
RUN pnpm install --frozen-lockfile --ignore-scripts && \
    pnpm rebuild @swc/core esbuild msgpackr-extract protobufjs && node scripts/patch-inventory-release.cjs
COPY . .
RUN pnpm run build

# Stage 3: runner — pre-installed node_modules + compiled output.
FROM node:22-alpine AS runner
WORKDIR /server
COPY --from=deps /deps/node_modules ./node_modules
COPY --from=builder /server/.medusa/server .
COPY --from=telemetry /telemetry/dist /opt/literaria-telemetry
ENV NODE_OPTIONS="--require=/opt/literaria-telemetry/preload.cjs"
EXPOSE 9000
# Bootstrap is an explicit one-time operation. Never rerun the Colombia
# migration during ordinary restarts of a store that already has orders.
CMD ["sh", "-c", "npx medusa db:migrate --skip-scripts && npx medusa start"]

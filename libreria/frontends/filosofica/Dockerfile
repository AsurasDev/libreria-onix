FROM node:22.22.2-alpine AS telemetry
WORKDIR /telemetry
COPY frontends/filosofica/telemetry/ ./
RUN npm ci --ignore-scripts && npm run build

FROM node:22.22.2-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontends/filosofica/package.json ./frontends/filosofica/package.json
RUN npm ci --workspace=@dtc/storefront-filosofica --include-workspace-root

FROM dependencies AS build
COPY frontends/filosofica/ ./frontends/filosofica/
ARG NEXT_PUBLIC_MEDUSA_BACKEND_URL
ARG NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_BASE_URL
ARG NEXT_PUBLIC_SALES_CHANNEL_ID
ENV NEXT_PUBLIC_SALES_CHANNEL_ID=$NEXT_PUBLIC_SALES_CHANNEL_ID
ARG NEXT_PUBLIC_BOOKSTORE_ID=filosofica
ENV NEXT_PUBLIC_BOOKSTORE_ID=$NEXT_PUBLIC_BOOKSTORE_ID
ARG NEXT_PUBLIC_DEFAULT_REGION=co
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=$NEXT_PUBLIC_MEDUSA_BACKEND_URL
ENV NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=$NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL
ENV NEXT_PUBLIC_DEFAULT_REGION=$NEXT_PUBLIC_DEFAULT_REGION
RUN npm run build --workspace=@dtc/storefront-filosofica

FROM node:22.22.2-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
COPY --from=telemetry /telemetry/dist /opt/literaria-telemetry
ENV NODE_OPTIONS="--require=/opt/literaria-telemetry/preload.cjs"
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace=@dtc/storefront-filosofica"]

FROM node:22.22.2-alpine AS dependencies
WORKDIR /app
COPY libreria/package.json libreria/package-lock.json ./
COPY libreria/frontends/literaria/package.json ./frontends/literaria/package.json
COPY libreria/frontends/segundazo/package.json ./frontends/segundazo/package.json
COPY libreria/frontends/filosofica/package.json ./frontends/filosofica/package.json
RUN npm ci --workspace=@dtc/storefront --workspace=@dtc/storefront-segundazo --workspace=@dtc/storefront-filosofica --include-workspace-root
FROM dependencies AS build
COPY libreria/frontends/literaria/ ./frontends/literaria/
COPY libreria/frontends/segundazo/ ./frontends/segundazo/
COPY libreria/frontends/filosofica/ ./frontends/filosofica/
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_0000000000000000000000000000000000000000000000000000000000000000 \
    NEXT_PUBLIC_BASE_URL=http://storefront:8000 NEXT_PUBLIC_DEFAULT_REGION=co \
    NEXT_TELEMETRY_DISABLED=1
RUN for app in literaria segundazo filosofica; do \
      (cd frontends/$app && ../../node_modules/.bin/tsc --noEmit && node --test tests/*.test.mjs) || exit 1; \
    done
RUN npm run build --workspace=@dtc/storefront
FROM node:22.22.2-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
EXPOSE 8000
CMD ["npm", "run", "start", "--workspace=@dtc/storefront"]

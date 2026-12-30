FROM node:22.22.2-alpine AS dependencies
WORKDIR /app
COPY apps/libreria/package.json apps/libreria/package-lock.json ./
COPY apps/libreria/frontends/literaria/package.json ./frontends/literaria/package.json
COPY apps/libreria/frontends/segundazo/package.json ./frontends/segundazo/package.json
COPY apps/libreria/frontends/filosofica/package.json ./frontends/filosofica/package.json
RUN npm ci --workspace=@dtc/storefront --workspace=@dtc/storefront-segundazo --workspace=@dtc/storefront-filosofica --include-workspace-root
FROM dependencies AS build
COPY apps/libreria/frontends/literaria/ ./frontends/literaria/
COPY apps/libreria/frontends/segundazo/ ./frontends/segundazo/
COPY apps/libreria/frontends/filosofica/ ./frontends/filosofica/
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_0000000000000000000000000000000000000000000000000000000000000000 \
    NEXT_PUBLIC_BASE_URL=http://storefront:8000 NEXT_PUBLIC_DEFAULT_REGION=co \
    NEXT_TELEMETRY_DISABLED=1
ARG STOREFRONT_CHECKS=all
RUN case "$STOREFRONT_CHECKS" in \
      all) set -- literaria segundazo filosofica ;; \
      literaria) set -- literaria ;; \
      *) exit 2 ;; \
    esac && for app in "$@"; do \
      (cd frontends/$app && ../../node_modules/.bin/tsc --noEmit && node --test tests/unit/*.test.mjs) || exit 1; \
    done
RUN npm run build --workspace=@dtc/storefront
# Filosófica is served on 8001 for its visual references (tests/visual/test_pages.py).
RUN NEXT_PUBLIC_BASE_URL=http://storefront:8001 npm run build --workspace=@dtc/storefront-filosofica
FROM node:22.22.2-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
EXPOSE 8000 8001
CMD ["sh", "-c", "PORT=8001 npm run start --workspace=@dtc/storefront-filosofica & exec npm run start --workspace=@dtc/storefront"]

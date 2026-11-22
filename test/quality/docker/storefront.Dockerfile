FROM node:22.22.2-alpine AS dependencies
WORKDIR /app
COPY apps/libreria/package.json apps/libreria/package-lock.json ./
COPY apps/libreria/frontends/literaria/package.json ./frontends/literaria/package.json
COPY apps/libreria/frontends/segundazo/package.json ./frontends/segundazo/package.json
COPY apps/libreria/frontends/filosofica/package.json ./frontends/filosofica/package.json
RUN npm ci --workspace=@dtc/storefront --workspace=@dtc/storefront-segundazo --workspace=@dtc/storefront-filosofica --include-workspace-root
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_0000000000000000000000000000000000000000000000000000000000000000 \
    NEXT_PUBLIC_BASE_URL=http://storefront:8000 NEXT_PUBLIC_DEFAULT_REGION=co \
    NEXT_TELEMETRY_DISABLED=1
FROM dependencies AS segundazo
COPY apps/libreria/frontends/segundazo/ ./frontends/segundazo/
RUN cd frontends/segundazo && ../../node_modules/.bin/tsc --noEmit && node --test tests/*.test.mjs

FROM dependencies AS filosofica
COPY apps/libreria/frontends/filosofica/ ./frontends/filosofica/
RUN cd frontends/filosofica && ../../node_modules/.bin/tsc --noEmit && node --test tests/*.test.mjs

FROM dependencies AS literaria
COPY apps/libreria/frontends/literaria/ ./frontends/literaria/
RUN cd frontends/literaria && ../../node_modules/.bin/tsc --noEmit && node --test tests/*.test.mjs

FROM literaria AS build
RUN npm run build --workspace=@dtc/storefront
FROM node:22.22.2-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
COPY --from=filosofica /app/frontends/filosofica ./frontends/filosofica
COPY --from=segundazo /app/frontends/segundazo ./frontends/segundazo
EXPOSE 8000
CMD ["npm", "run", "start", "--workspace=@dtc/storefront"]

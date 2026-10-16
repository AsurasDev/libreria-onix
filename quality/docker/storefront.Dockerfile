FROM node:22.22.2-alpine AS dependencies
WORKDIR /app
COPY libreria-medusa/package.json libreria-medusa/package-lock.json ./
COPY libreria-medusa/apps/storefront/package.json ./apps/storefront/package.json
RUN npm ci --workspace=@dtc/storefront --include-workspace-root
FROM dependencies AS build
COPY libreria-medusa/apps/storefront/ ./apps/storefront/
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_0000000000000000000000000000000000000000000000000000000000000000 \
    NEXT_PUBLIC_BASE_URL=http://storefront:8000 NEXT_PUBLIC_DEFAULT_REGION=co \
    NEXT_TELEMETRY_DISABLED=1
RUN cd apps/storefront && ../../node_modules/.bin/tsc --noEmit && node --test tests/*.test.mjs
RUN npm run build --workspace=@dtc/storefront
FROM node:22.22.2-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
EXPOSE 8000
CMD ["npm", "run", "start", "--workspace=@dtc/storefront"]

FROM node:22.22.2-alpine AS dependencies
WORKDIR /app
COPY apps/libreria/package.json apps/libreria/package-lock.json ./
COPY apps/libreria/frontends/literaria/package.json ./frontends/literaria/package.json
RUN npm ci --workspace=@dtc/storefront --include-workspace-root

FROM dependencies AS build
COPY apps/libreria/frontends/literaria/ ./frontends/literaria/
ARG NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000
ARG NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_BASE_URL=http://storefront:8000
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=$NEXT_PUBLIC_MEDUSA_BACKEND_URL
ENV NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=$NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL
ENV NEXT_PUBLIC_DEFAULT_REGION=co
RUN npm run build --workspace=@dtc/storefront

FROM node:22.22.2-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 8000
CMD ["npm", "run", "start", "--workspace=@dtc/storefront"]

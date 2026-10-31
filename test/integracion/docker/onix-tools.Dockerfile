FROM node:22.22.2-alpine

WORKDIR /app

COPY apps/catalogo-libros/package.json apps/catalogo-libros/package-lock.json ./
RUN npm ci --omit=dev

COPY apps/catalogo-libros/ ./
COPY apps/integraciones/n8n/ ./integraciones/n8n/
COPY test/integracion/scripts/ ./test/integracion/scripts/
COPY test/integracion/fixtures/ ./fixtures/
COPY test/integracion/fixtures/catalog-assets/ ./fixtures/catalog-assets/

RUN mkdir -p /app/apps/catalogo-libros /app/test/integracion && ln -s /app/src /app/apps/catalogo-libros/src && ln -s /app/fixtures /app/test/integracion/fixtures

CMD ["node", "server.mjs"]

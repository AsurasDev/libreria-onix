FROM node:22.22.2-alpine

WORKDIR /app

COPY catalogo-onix/package.json catalogo-onix/package-lock.json ./
RUN npm ci --omit=dev

COPY catalogo-onix/ ./
COPY integraciones/n8n/ ./integraciones/n8n/
COPY test/integracion/scripts/ ./test/integracion/scripts/
COPY test/integracion/fixtures/ ./fixtures/
COPY test/integracion/fixtures/catalog-assets/ ./fixtures/catalog-assets/

RUN mkdir -p /app/catalogo-onix /app/test/integracion && ln -s /app/src /app/catalogo-onix/src && ln -s /app/fixtures /app/test/integracion/fixtures

CMD ["node", "server.mjs"]

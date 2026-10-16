FROM node:22.22.2-alpine

WORKDIR /app

COPY onix-directus/package.json onix-directus/package-lock.json ./
RUN npm ci --omit=dev

COPY onix-directus/ ./
COPY onix-n8n/ ./onix-n8n/
COPY integration-tests/scripts/ ./integration-tests/
COPY integration-tests/fixtures/ ./fixtures/
COPY integration-tests/fixtures/catalog-assets/ ./fixtures/catalog-assets/

CMD ["node", "server.mjs"]

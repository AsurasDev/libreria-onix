FROM mcr.microsoft.com/playwright:v1.62.1-noble
WORKDIR /app/test/integracion/production
COPY test/integracion/production/package.json test/integracion/production/package-lock.json ./
RUN npm ci
WORKDIR /app
COPY test/integracion/fixtures/ ./test/integracion/fixtures/
COPY test/integracion/production/local-playwright/ ./test/integracion/production/local-playwright/
WORKDIR /app/test/integracion/production
CMD ["npx", "playwright", "test", "--config=local-playwright/playwright.config.mjs"]

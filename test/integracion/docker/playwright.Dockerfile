FROM mcr.microsoft.com/playwright:v1.62.1-noble
WORKDIR /app/test/integracion/browser
COPY test/integracion/browser/package.json test/integracion/browser/package-lock.json ./
RUN npm ci
WORKDIR /app
COPY test/integracion/fixtures/ ./test/integracion/fixtures/
COPY test/integracion/browser/local-playwright/ ./test/integracion/browser/local-playwright/
WORKDIR /app/test/integracion/browser
CMD ["npx", "playwright", "test", "--config=local-playwright/playwright.config.mjs"]

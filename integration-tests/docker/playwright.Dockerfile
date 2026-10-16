FROM mcr.microsoft.com/playwright:v1.62.1-noble
WORKDIR /app/integration-tests/production
COPY integration-tests/production/package.json integration-tests/production/package-lock.json ./
RUN npm ci
WORKDIR /app
COPY integration-tests/fixtures/ ./integration-tests/fixtures/
COPY integration-tests/production/local-playwright/ ./integration-tests/production/local-playwright/
WORKDIR /app/integration-tests/production
CMD ["npx", "playwright", "test", "--config=local-playwright/playwright.config.mjs"]

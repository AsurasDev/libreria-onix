import { defineConfig } from '@playwright/test';

const artifactRoot = process.env.PRODUCTION_ARTIFACT_ROOT
  ?? '../../.production-integration/playwright';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 45 * 60 * 1000,
  expect: { timeout: 30_000 },
  outputDir: `${artifactRoot}/results`,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${artifactRoot}/html`, open: 'never' }]
  ],
  use: {
    browserName: 'chromium',
    headless: process.env.HEADED !== '1',
    locale: 'es-CO',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure'
  }
});

import { defineConfig } from '@playwright/test';

const artifactRoot = process.env.PLAYWRIGHT_ARTIFACT_DIR ?? '../../.local-integration';

export default defineConfig({
  testDir: '.',
  workers: 1,
  fullyParallel: false,
  timeout: 5 * 60 * 1000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { outputFolder: `${artifactRoot}/playwright-html`, open: 'never' }]],
  outputDir: `${artifactRoot}/playwright-results`,
  use: {
    browserName: 'chromium', headless: true, locale: 'es-CO',
    trace: 'retain-on-failure', screenshot: 'only-on-failure'
  }
});

import test from 'node:test';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pactDirectory, root, Verifier } from '../../../../../../test/pact/runtime.mjs';

test('Medusa satisfies the catalog contracts of the selected storefronts', async () => {
  if (process.env.QUALITY_TEST_ENV !== 'docker-local-only') {
    throw new Error('Provider verification requires the disposable QA environment');
  }
  const url = new URL(process.env.PACT_MEDUSA_URL ?? 'http://127.0.0.1:19000');
  if (!['127.0.0.1', 'localhost', 'medusa'].includes(url.hostname)) {
    throw new Error('Refusing a provider outside the local QA environment');
  }
  // Linux QA fixtures are mode 0600 and owned by the container user. Export
  // only the public catalog fields through that container, preserving permissions.
  const fixture = JSON.parse(execFileSync('docker', [
    'compose', '--project-name', 'literaria-quality', '-f',
    resolve(root, 'test/quality/compose.yaml'), 'exec', '-T', 'medusa',
    'node', '/quality/export-pact-state.cjs',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
  const stores = ['literaria', 'filosofica', 'segundazo'];
  const names = process.env.PACT_STOREFRONTS?.split(',') ?? stores;
  if (names.some(name => !stores.includes(name))) throw new Error('Invalid storefront contract selection');
  const files = await readdir(pactDirectory);
  const contracts = names.map((name) => {
    const filename = name + '-medusa-store.json';
    if (!files.includes(filename)) throw new Error('Missing generated contract: ' + filename);
    return resolve(pactDirectory, filename);
  });
  await new Verifier({
    provider: 'medusa-store',
    providerBaseUrl: url.href,
    pactUrls: contracts,
    logLevel: 'warn',
    stateHandlers: {
      'a public catalog book': async ({ store }) => ({
        regionId: fixture.region_id,
        handle: store === 'segundazo' ? fixture.import_book.isbn13 : fixture.books[0].isbn13,
        publishableKey: store === 'segundazo'
          ? fixture.segundazo_publishable_key : fixture.publishable_key,
      }),
    },
  }).verifyProvider();
});

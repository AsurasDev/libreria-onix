import { Pact, Matchers, Verifier } from '@pact-foundation/pact';
import Medusa from '@medusajs/js-sdk';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile } from 'node:fs/promises';

export { Pact, Matchers, Verifier, Medusa };
export const root = fileURLToPath(new URL('../../', import.meta.url));
export const pactDirectory = fileURLToPath(new URL('../../.local-quality/pacts/', import.meta.url));

export async function consumerPact(consumer, provider, options = {}) {
  if (['literaria', 'filosofica', 'segundazo'].includes(consumer)) {
    const store = JSON.parse(await readFile(new URL(
      `../../apps/libreria/frontends/${consumer}/package.json`, import.meta.url), 'utf8'));
    const tools = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
    if (store.dependencies['@medusajs/js-sdk'] !== tools.devDependencies['@medusajs/js-sdk']) {
      throw new Error('The Pact client must use the storefront SDK version');
    }
  }
  await mkdir(pactDirectory, { recursive: true });
  return new Pact({
    consumer,
    provider,
    dir: pactDirectory,
    logLevel: 'warn',
    ...options,
  });
}

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { rm } from 'node:fs/promises';
import { root, pactDirectory } from './runtime.mjs';

const mode = process.argv[2] ?? 'all';
const selected = process.argv.slice(3);
const stores = ['literaria', 'filosofica', 'segundazo'];
if (!['consumer', 'provider', 'all'].includes(mode)) throw new Error('Unknown Pact mode: ' + mode);
if (selected.some((name) => ![...stores, 'n8n'].includes(name))) {
  throw new Error('Unknown Pact participant');
}
const participants = selected.length ? selected : [...stores, 'n8n'];
const files = ['test/pact/qa-state.test.mjs', 'test/pact/n8n-readiness.test.mjs'];
if (mode !== 'provider') {
  for (const participant of participants) {
    const contract = participant === 'n8n' ? 'n8n-onix-onix-sync.json'
      : participant + '-medusa-store.json';
    await rm(resolve(pactDirectory, contract), { force: true });
    files.push(participant === 'n8n'
      ? 'apps/integraciones/n8n/tests/pact/consumer/onix.test.mjs'
      : `apps/libreria/frontends/${participant}/tests/pact/consumer/catalog.test.mjs`);
  }
}
if (mode !== 'consumer') {
  if (participants.some((name) => stores.includes(name))) {
    files.push('apps/libreria/backend/tests/pact/provider/catalog.test.mjs');
  }
  if (participants.includes('n8n')) {
    files.push('apps/catalogo-libros/tests/pact/provider/onix.test.mjs');
  }
}
for (const file of files) {
  const result = spawnSync(process.execPath, ['--test', resolve(root, file)], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, PACT_STOREFRONTS: participants.filter(name => stores.includes(name)).join(',') },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

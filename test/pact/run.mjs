import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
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
    cwd: root, env: { ...process.env, PACT_STORES: participants.filter(name => stores.includes(name)).join(',') }, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const python = process.env.PYTHON ?? 'python3';
function output(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `${command} failed`);
  return result.stdout.trim();
}
const sourceHash = output(python, ['test/quality/pr_gate.py', 'source-hash']);
const head = output('git', ['rev-parse', 'HEAD']);
const evidencePath = resolve(pactDirectory, 'evidence.json');
let evidence = { version: 1, source_hash: sourceHash, head, relationships: [] };
try {
  const previous = JSON.parse(await readFile(evidencePath, 'utf8'));
  if (previous.version === 1 && previous.source_hash === sourceHash && previous.head === head
      && Array.isArray(previous.relationships)) evidence = previous;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const relationFor = (participant) => participant === 'n8n'
  ? { consumer: 'n8n-onix', provider: 'onix-sync', contract: 'n8n-onix-onix-sync.json' }
  : { consumer: participant, provider: 'medusa-store', contract: `${participant}-medusa-store.json` };
for (const participant of participants) {
  const relation = relationFor(participant);
  const artifactPath = resolve(pactDirectory, relation.contract);
  const bytes = await readFile(artifactPath);
  const artifactSha256 = createHash('sha256').update(bytes).digest('hex');
  const index = evidence.relationships.findIndex((row) =>
    row.consumer === relation.consumer && row.provider === relation.provider);
  const previous = index >= 0 ? evidence.relationships[index] : {};
  const generated = mode !== 'provider';
  const row = {
    consumer: relation.consumer,
    provider: relation.provider,
    artifact: `./.local-quality/pacts/${relation.contract}`,
    artifact_sha256: artifactSha256,
    consumer_generated: generated || (previous.consumer_generated === true
      && previous.artifact_sha256 === artifactSha256),
    provider_verified: mode !== 'consumer' || (previous.provider_verified === true
      && previous.artifact_sha256 === artifactSha256),
  };
  if (generated && mode === 'consumer') row.provider_verified = false;
  if (index >= 0) evidence.relationships[index] = row;
  else evidence.relationships.push(row);
}
evidence.relationships.sort((a, b) => `${a.consumer}:${a.provider}`.localeCompare(`${b.consumer}:${b.provider}`));
await mkdir(pactDirectory, { recursive: true });
const temporary = `${evidencePath}.tmp`;
await writeFile(temporary, JSON.stringify(evidence, null, 2) + '\n');
await rename(temporary, evidencePath);

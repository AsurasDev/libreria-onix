import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const [command, statePath, runId] = process.argv.slice(2);
const validRunId = /^PW-RWY-[A-Za-z0-9-]+$/;

if (!command || !statePath) {
  throw new Error('Uso: retention-state.mjs <read|set|clear> <state-file> [run-id]');
}

if (command === 'read') {
  try {
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    if (!validRunId.test(state.runId ?? '')) throw new Error('RUN_ID retenido no válido.');
    process.stdout.write(`${state.runId}\n`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
} else if (command === 'set') {
  if (!validRunId.test(runId ?? '')) throw new Error(`RUN_ID no válido: ${runId ?? ''}`);
  await mkdir(dirname(statePath), { recursive: true });
  await writeFile(statePath, `${JSON.stringify({
    runId,
    retainedAt: new Date().toISOString()
  }, null, 2)}\n`, { mode: 0o600 });
} else if (command === 'clear') {
  await rm(statePath, { force: true });
} else {
  throw new Error(`Operación de retención desconocida: ${command}`);
}

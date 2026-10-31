import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';

const run = promisify(execFile);
const script = new URL('./retention-state.mjs', import.meta.url);

test('guarda, recupera y elimina el RUN_ID retenido', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'onix-retention-'));
  const state = join(directory, 'last-run.json');
  const runId = 'PW-RWY-20260819203000';

  await run(process.execPath, [script.pathname, 'set', state, runId]);
  const saved = JSON.parse(await readFile(state, 'utf8'));
  assert.equal(saved.runId, runId);

  const read = await run(process.execPath, [script.pathname, 'read', state]);
  assert.equal(read.stdout.trim(), runId);

  await run(process.execPath, [script.pathname, 'clear', state]);
  const empty = await run(process.execPath, [script.pathname, 'read', state]);
  assert.equal(empty.stdout, '');
});

test('rechaza identificadores que podrían escapar del directorio de artefactos', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'onix-retention-'));
  const state = join(directory, 'last-run.json');

  await assert.rejects(
    run(process.execPath, [script.pathname, 'set', state, '../otro-manifest'])
  );
});

test('el runner limpia también al repetir RUN_ID y se detiene si falta el manifest', async () => {
  const runner = await readFile(new URL('../run-production.sh', import.meta.url), 'utf8');
  assert.doesNotMatch(runner, /previous_run_id"\s*\]\s*&&\s*\[\s*"\$previous_run_id"\s*!=\s*"\$RUN_ID"/);
  assert.match(runner, /El puntero retenido .* no tiene manifest/);
  assert.match(runner, /retention-state\.mjs clear/);
});

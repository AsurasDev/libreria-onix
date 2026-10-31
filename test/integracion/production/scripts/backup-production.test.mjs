import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('el runner respalda bases, n8n y MinIO antes de cualquier ajuste de catálogo', async () => {
  const runner = await readFile(new URL('../run-production.sh', import.meta.url), 'utf8');
  const backup = await readFile(new URL('./backup-production.mjs', import.meta.url), 'utf8');
  assert.ok(
    runner.indexOf('scripts/backup-production.mjs')
      < runner.indexOf('scripts/ensure-akeneo-commercial-field.mjs')
  );
  for (const marker of ['pg_dump', 'mysqldump', 'database.sqlite', 'local/onix-backups']) {
    assert.match(backup, new RegExp(marker.replace('.', '\\.')));
  }
  assert.match(backup, /printenv N8N_USER_FOLDER/);
  assert.doesNotMatch(backup, /source="\\\$\{/);
  assert.match(backup, /RAILWAY_MINIO_BUCKET/);
  assert.doesNotMatch(backup, /local\/\$MINIO_BUCKET/);
  assert.match(backup, /mc mirror --overwrite/);
});

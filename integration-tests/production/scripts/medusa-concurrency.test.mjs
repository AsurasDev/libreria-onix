import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('la reconciliación del inventario serializa ejecuciones por inventory item', async () => {
  const workflow = await readFile(new URL(
    '../../../libreria-medusa/apps/backend/src/workflows/inventory-book/reconcile-inventory-book.ts',
    import.meta.url
  ), 'utf8');
  const config = await readFile(new URL(
    '../../../libreria-medusa/apps/backend/medusa-config.ts',
    import.meta.url
  ), 'utf8');

  assert.match(workflow, /acquireLockStep\(\{[\s\S]*key: input\.inventoryItemId/);
  assert.match(workflow, /timeout: 60/);
  assert.match(workflow, /ttl: 180/);
  assert.match(workflow, /releaseLockStep\(\{ key: input\.inventoryItemId \}\)/);
  assert.match(config, /@medusajs\/medusa\/locking-redis/);
  assert.match(config, /redisUrl: process\.env\.REDIS_URL/);
  assert.match(config, /is_default: true/);
});

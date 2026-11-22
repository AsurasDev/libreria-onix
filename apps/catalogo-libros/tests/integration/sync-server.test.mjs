import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createSyncServer } from '../../server.mjs';

async function withServer(sync, callback) {
  const server = createSyncServer({ sync, secret: 'local-unit-secret' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('the async HTTP boundary authenticates before enqueueing work', async () => {
  let calls = 0;
  await withServer(async () => { calls++; }, async (url) => {
    const response = await fetch(url + '/sync/products/async', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isbns: ['9780000000002'] }),
    });
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  });
});

test('the real HTTP handler accepts and forwards the absolute sync request', async () => {
  let options;
  await withServer(async (input) => {
    options = input;
    return { products: { ok: 1, failed: 0 }, associations: { ok: 0, failed: 0 } };
  }, async (url) => {
    const response = await fetch(url + '/sync/products/async', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer local-unit-secret' },
      body: JSON.stringify({ since: null, isbns: ['9780000000002'] }),
    });
    assert.equal(response.status, 202);
    const body = await response.json();
    assert.equal(body.accepted, true);
    assert.equal(typeof body.queue.pending, 'number');
    assert.equal(typeof body.queue.pendingFullScan, 'boolean');
    assert.deepEqual(options, { since: null, isbns: ['9780000000002'] });
  });
});

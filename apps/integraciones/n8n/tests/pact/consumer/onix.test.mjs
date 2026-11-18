import assert from 'node:assert/strict';
import test from 'node:test';
import { consumerPact, Matchers } from '../../../../../../test/pact/runtime.mjs';
import { withOnixWorkflow } from '../../../../../../test/pact/n8n.mjs';

test('the deployed n8n workflow produces the onix-sync contract', { timeout: 180000 }, async () => {
  const pact = await consumerPact('n8n-onix', 'onix-sync', { host: '0.0.0.0' });
  await pact.addInteraction()
    .uponReceiving('an authenticated ISBN synchronization request')
    .withRequest('POST', '/sync/products/async', (builder) => {
      builder.headers({ Authorization: 'Bearer quality-pact-sync' });
      builder.jsonBody({ since: null, isbns: ['9780000000002'] });
    })
    .willRespondWith(202, (builder) => {
      builder.jsonBody({
        accepted: true,
        queue: { pending: Matchers.integer(1), pendingFullScan: Matchers.boolean(false) },
      });
    })
    .executeTest(async (mock) => {
      await withOnixWorkflow(mock.url, async (webhook) => {
        const response = await fetch(webhook, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-onix-webhook-secret': 'quality-pact-webhook',
          },
          body: JSON.stringify({
            event: 'books.items.update',
            collection: 'books',
            payload: { isbn13: '9780000000002' },
          }),
          signal: AbortSignal.timeout(20000),
        });
        assert.equal(response.status, 200);
        const body = await response.json();
        if (Array.isArray(body)) assert.equal(body.length, 1);
        const result = Array.isArray(body) ? body[0] : body;
        assert.equal(result.ok, true);
        assert.equal(result.aceptado, true);
        // Exercise the real authentication node, as well as the outgoing contract.
        const rejected = await fetch(webhook, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ collection: 'books', event: 'items.update' }),
        });
        assert.equal(rejected.ok, false);
      });
    });
});

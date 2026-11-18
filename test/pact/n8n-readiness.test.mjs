import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { waitForWebhook } from './n8n.mjs';

async function serverFor(handler, callback) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('n8n health does not imply that its webhook is already registered', async () => {
  let probes = 0;
  await serverFor((request, response) => {
    if (request.url === '/healthz/readiness') {
      response.writeHead(200).end();
      return;
    }
    probes++;
    assert.equal(request.method, 'POST');
    assert.equal(request.headers['x-onix-webhook-secret'], undefined);
    response.writeHead(probes < 3 ? 404 : 500).end();
  }, async (baseUrl) => {
    assert.equal(await waitForWebhook(baseUrl, 10000), baseUrl + '/webhook/onix-directus-akeneo-v1');
    assert.equal(probes, 3);
  });
});

test('an unprotected webhook fails the readiness check', async () => {
  await serverFor((_request, response) => response.writeHead(200).end(), async (baseUrl) => {
    await assert.rejects(waitForWebhook(baseUrl), /accepted an unsigned/);
  });
});

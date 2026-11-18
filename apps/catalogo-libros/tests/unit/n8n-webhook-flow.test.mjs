import assert from 'node:assert/strict';
import test from 'node:test';
import {
  n8nWebhookCollections,
  n8nWebhookFlow,
  n8nWebhookFlowId,
  n8nWebhookOperation,
  n8nWebhookOperationId,
  n8nWebhookPath,
  provisionN8nWebhookFlow
} from '../../src/n8n-webhook-flow.mjs';

class MemoryClient {
  constructor() {
    this.flows = new Map();
    this.operations = new Map();
  }

  async exists(path) {
    const [endpoint, id] = path.slice(1).split('/');
    return this[endpoint].get(id) ?? null;
  }

  async request(path, options = {}) {
    const [endpoint, id] = path.slice(1).split('/');
    const store = this[endpoint];
    if (options.method === 'POST') {
      store.set(options.body.id, structuredClone(options.body));
      return { data: options.body };
    }
    if (options.method === 'PATCH') {
      store.set(id, { ...(store.get(id) ?? {}), ...structuredClone(options.body) });
      return { data: store.get(id) };
    }
    throw new Error(`Petición no soportada: ${options.method} ${path}`);
  }
}

test('Directus emite create/update por webhook y no define ninguna programación', () => {
  assert.equal(n8nWebhookPath, 'onix-directus-akeneo-v1');
  assert.equal(n8nWebhookFlow.trigger, 'event');
  assert.deepEqual(n8nWebhookFlow.options.scope, ['items.create', 'items.update']);
  assert.equal(n8nWebhookFlow.options.type, 'action');
  assert.ok(n8nWebhookCollections.includes('books'));
  assert.ok(n8nWebhookCollections.includes('prices'));
  assert.ok(n8nWebhookCollections.includes('supporting_resources'));
  assert.equal(JSON.stringify(n8nWebhookFlow).includes('cron'), false);
});

test('la operación usa red privada/entorno y firma el evento sin persistir secretos', () => {
  assert.equal(n8nWebhookOperation.type, 'request');
  assert.equal(n8nWebhookOperation.options.method, 'POST');
  assert.equal(n8nWebhookOperation.options.url, '{{$env.N8N_DIRECTUS_WEBHOOK_URL}}');
  assert.equal(n8nWebhookOperation.options.body, '{{$trigger}}');
  assert.deepEqual(n8nWebhookOperation.options.headers.at(-1), {
    header: 'X-Onix-Webhook-Secret',
    value: '{{$env.DIRECTUS_WEBHOOK_SECRET}}'
  });
});

test('el provisioning es idempotente y deja una sola operación enlazada', async () => {
  const client = new MemoryClient();
  assert.deepEqual(await provisionN8nWebhookFlow(client), {
    flow: 'created',
    operation: 'created',
    flowId: n8nWebhookFlowId,
    operationId: n8nWebhookOperationId,
    collections: n8nWebhookCollections.length,
    scopes: ['items.create', 'items.update']
  });
  assert.deepEqual(await provisionN8nWebhookFlow(client), {
    flow: 'updated',
    operation: 'updated',
    flowId: n8nWebhookFlowId,
    operationId: n8nWebhookOperationId,
    collections: n8nWebhookCollections.length,
    scopes: ['items.create', 'items.update']
  });
  assert.equal(client.flows.size, 1);
  assert.equal(client.operations.size, 1);
  assert.equal(client.flows.get(n8nWebhookFlowId).operation, n8nWebhookOperationId);
});

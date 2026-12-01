import assert from 'node:assert/strict';
import test from 'node:test';
import { collections } from '../../src/schema.mjs';
import {
  ensureThemaFields,
  hasAdminAccess,
  provisionThema,
  startThemaProvision,
  themaSubjectFields
} from '../../src/thema-provision.mjs';
import { themaWebhookFlowId, themaWebhookOperationId } from '../../src/thema-webhook-flow.mjs';

const admin = { data: { role: { policies: [{ policy: { admin_access: true } }] }, policies: [] } };

class FakeDirectus {
  constructor({ fields = [], me = admin, flow = false } = {}) {
    this.fields = new Set(fields);
    this.me = me;
    this.flow = flow;
    this.calls = [];
  }

  async exists(path, options) {
    assert.deepEqual(options, { forbiddenAsMissing: true });
    this.calls.push(['GET', path]);
    if (path.startsWith('/fields/')) return this.fields.has(path.split('/').at(-1)) ? { data: {} } : null;
    return this.flow ? { data: {} } : null;
  }

  async request(path, options = {}) {
    this.calls.push([options.method ?? 'GET', path, options.body]);
    if (path.startsWith('/users/me')) return this.me;
    if (path === '/fields/book_subjects' && options.method === 'POST') this.fields.add(options.body.field);
    return { data: null };
  }

  writes() {
    return this.calls.filter(([method]) => method !== 'GET');
  }
}

const silent = () => {
  const lines = { log: [], error: [] };
  return { lines, log: { log: (value) => lines.log.push(value), error: (value) => lines.error.push(value) } };
};

test('las columnas IA se crean una sola vez, en orden y con la definición del esquema', async () => {
  const client = new FakeDirectus({ fields: ['rationale'] });
  const result = await ensureThemaFields(client);
  assert.deepEqual(result, {
    origin: 'created', confidence: 'created', rationale: 'existing',
    source_hash: 'created', classified_at: 'created'
  });
  const posted = client.writes().map(([, , body]) => body.field);
  assert.deepEqual(posted, ['origin', 'confidence', 'source_hash', 'classified_at']);
  const schema = collections.find(({ collection }) => collection === 'book_subjects').fields;
  assert.deepEqual(client.writes()[0][2], schema.find(({ field }) => field === 'origin'));

  const again = new FakeDirectus({ fields: themaSubjectFields });
  assert.ok(Object.values(await ensureThemaFields(again)).every((value) => value === 'existing'));
  assert.deepEqual(again.writes(), [], 'nunca hace PATCH sobre campos existentes');
});

test('solo un usuario con admin_access puede aprovisionar', async () => {
  assert.equal(await hasAdminAccess(new FakeDirectus()), true);
  const direct = { data: { role: null, policies: [{ policy: { admin_access: true } }] } };
  assert.equal(await hasAdminAccess(new FakeDirectus({ me: direct })), true);
  assert.equal(await hasAdminAccess(new FakeDirectus({ me: { data: {} } })), false);
  assert.equal(await hasAdminAccess(new FakeDirectus({ me: {} })), false);
});

test('el aprovisionamiento crea columnas y Flow y lo registra', async () => {
  const client = new FakeDirectus();
  const { lines, log } = silent();
  const result = await provisionThema({ connect: async () => client, log });
  assert.equal(result.ok, true);
  assert.equal(result.fields.origin, 'created');
  assert.equal(result.flow, 'created');
  assert.equal(result.operation, 'created');
  const paths = client.writes().map(([method, path]) => `${method} ${path}`);
  assert.ok(paths.includes('POST /flows'));
  assert.ok(paths.includes('POST /operations'));
  assert.ok(paths.includes(`PATCH /flows/${themaWebhookFlowId}`));
  assert.ok(client.calls.some(([, path]) => path === `/operations/${themaWebhookOperationId}`));
  assert.equal(JSON.parse(lines.log[0]).event, 'thema-provision');
  assert.deepEqual(lines.error, []);
});

test('sin admin_access no escribe nada y no lanza', async () => {
  const client = new FakeDirectus({ me: { data: { role: { policies: [] }, policies: [] } } });
  const { lines, log } = silent();
  const result = await provisionThema({ connect: async () => client, log });
  assert.equal(result.ok, false);
  assert.match(result.error, /admin_access/);
  assert.deepEqual(client.writes(), []);
  assert.equal(JSON.parse(lines.error[0]).ok, false);
});

test('un fallo de conexión se registra sin tumbar el arranque', async () => {
  const { lines, log } = silent();
  const result = await provisionThema({ connect: async () => { throw new Error('Directus caído'); }, log });
  assert.deepEqual(result, { ok: false, error: 'Directus caído' });
  assert.match(lines.error[0], /Directus caído/);
});

test('el estado expuesto pasa de pending a ok o failed, y disabled sin la variable', async () => {
  const disabled = startThemaProvision({ enabled: false, connect: async () => { throw new Error('no debe conectar'); } });
  assert.equal(disabled.status(), 'disabled');
  assert.deepEqual(await disabled.done, { skipped: true });

  const ok = startThemaProvision({ enabled: true, connect: async () => new FakeDirectus(), log: silent().log });
  assert.equal(ok.status(), 'pending');
  await ok.done;
  assert.equal(ok.status(), 'ok');

  const failed = startThemaProvision({ enabled: true, connect: async () => { throw new Error('x'); }, log: silent().log });
  await failed.done;
  assert.equal(failed.status(), 'failed');
});

test('el aprovisionamiento usa console por defecto', async () => {
  const original = { log: console.log, error: console.error };
  const seen = [];
  console.log = (value) => seen.push(value);
  console.error = (value) => seen.push(value);
  try {
    await provisionThema({ connect: async () => new FakeDirectus({ fields: themaSubjectFields, flow: true }) });
    await startThemaProvision({ enabled: true, connect: async () => { throw new Error('y'); } }).done;
  } finally {
    Object.assign(console, original);
  }
  assert.equal(seen.length, 2);
  assert.equal(JSON.parse(seen[0]).flow, 'updated');
});

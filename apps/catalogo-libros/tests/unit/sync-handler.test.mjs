import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createCoalescingSyncQueue } from '../../src/sync-queue.mjs';
import { executeModule } from '../support/module.mjs';

const themaCalls = [];
async function handleThemaRequest(input) {
  themaCalls.push(input);
  if (input.url.pathname === '/thema/explota') throw new Error('fixture thema failed');
  return { status: 200, body: { path: input.url.pathname, body: input.body ?? null } };
}

const provisionCalls = [];
function startThemaProvision(options) {
  provisionCalls.push(options);
  return { status: () => (options.enabled ? 'pending' : 'disabled') };
}

async function fixture({ cli = false, secret, env = {}, thema, resolveSubjects } = {}) {
  let handler, port;
  const server = Object.assign(new EventEmitter(), {
    listen(value, callback) { port = value; callback(); this.emit('listening'); }
  });
  const run = await executeModule(new URL('../../server.mjs', import.meta.url), {
    cli, env: { ...env, ...(secret ? { SYNC_SECRET: secret } : {}) }, imports: {
      'node:http': { createServer(callback) { handler = callback; return server; } },
      'node:path': { resolve }, 'node:url': { fileURLToPath },
      './src/sync-queue.mjs': { createCoalescingSyncQueue },
      './src/directus-read.mjs': { poolFromEnvironment() {}, resolveSubjectIsbns: resolveSubjects },
      './src/thema-sync-queue.mjs': { createThemaSyncQueue: () => thema },
      './src/thema-routes.mjs': { handleThemaRequest },
      './src/thema-provision.mjs': { startThemaProvision },
    },
  });
  const requests = [];
  let report = { products: { ok: 1, failed: 0 }, associations: { ok: 0, failed: 0 } };
  let failure;
  if (!cli) run.exports.createSyncServer({
    sync: async options => { requests.push(options); if (failure) throw failure; return report; },
    themaPool: thema ? {} : null
  });
  async function request(url, { method = 'POST', authorization, body } = {}) {
    const req = { url, method, headers: { host: 'sync.invalid', authorization }, async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(body);
    } };
    const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(text) { this.body = JSON.parse(text); } };
    await handler(req, res);
    await Promise.resolve();
    return res;
  }
  return { run, request, requests, port, partial: () => { report = { products: { ok: 0, failed: 1 }, associations: { ok: 0, failed: 0 } }; }, fail: () => { failure = new Error('fixture sync failed'); } };
}

test('sync handler reports health and validates route, method and authorization before queueing', async () => {
  const state = await fixture({ secret: 'qa-secret' });
  assert.equal((await state.request('/health', { method: 'GET' })).body.ok, true);
  assert.equal((await state.request('/missing')).status, 404);
  assert.equal((await state.request('/sync/products', { method: 'GET' })).status, 405);
  assert.equal((await state.request('/sync/products')).status, 401);
  assert.equal(state.requests.length, 0);
});

test('sync handler forwards body/query selections and distinguishes partial results and failures', async () => {
  const state = await fixture();
  const response = await state.request('/sync/products?since=2026-01-01&isbn=one,two');
  assert.equal(response.status, 200);
  assert.equal(response.body.options.since, '2026-01-01');
  assert.deepEqual(response.body.options.isbns, ['one', 'two']);
  assert.equal((await state.request('/sync/products', { body: 'invalid json' })).status, 200);
  const selected = await state.request('/sync/products?isbn=ignored', { body: JSON.stringify({ since: '2026-02-01', isbns: ['body'] }) });
  assert.deepEqual(selected.body.options.isbns, ['body']);
  state.partial();
  assert.equal((await state.request('/sync/products')).status, 207);
  state.fail();
  const failed = await state.request('/sync/products');
  assert.equal(failed.status, 500); assert.equal(failed.body.error, 'fixture sync failed');
});

test('async requests acknowledge acceptance and capture queue failures without unhandled rejections', async () => {
  const state = await fixture();
  assert.equal((await state.request('/sync/products/async')).status, 202);
  state.fail();
  assert.equal((await state.request('/sync/products/async')).status, 202);
  await new Promise(resolve => setImmediate(resolve));
  assert(state.run.errors.some(message => message.includes('asíncrona')));
});

test('thema acknowledges only after persistence and preserves the full-scan fallback', async () => {
  const pending = [];
  let committed, prepare;
  const waitingToCommit = new Promise(resolve => { committed = resolve; });
  const started = new Promise(resolve => { prepare = resolve; });
  let fail = false;
  const authorization = 'Bearer qa-secret';
  const isbn = '9788410171015';
  const state = await fixture({
    secret: 'qa-secret',
    resolveSubjects: async (_pool, ids) => ids.length ? [isbn] : null,
    thema: {
      async enqueue({ isbns }) {
        if (fail) throw Error('fixture write failed');
        prepare();
        await waitingToCommit;
        pending.push(isbns);
      },
      async state() { return { ready: true, pending: pending.length }; }
    }
  });
  const path = '/sync/products/async';
  const send = ids => state.request(path, { authorization, body: JSON.stringify({ book_subject_ids: ids }) });
  let responded = false;
  const accepted = send(['subject-1']).then(response => { responded = true; return response; });
  await started;
  assert.equal(responded, false);
  committed();
  assert.deepEqual((await accepted).body.options.isbns, [isbn]);
  assert.deepEqual((await send([])).body.options.isbns, null);
  assert.deepEqual(pending, [[isbn], null]);
  assert.equal((await send('invalid')).status, 400);
  fail = true;
  assert.equal((await send([])).status, 503);
  assert.equal(state.requests.length, 0);
});

test('a configured n8n cannot accidentally acknowledge a Thema job in memory', async () => {
  const state = await fixture({ secret: 'qa-secret' });
  const request = { body: JSON.stringify({ book_subject_ids: [] }) };
  assert.equal((await state.request('/sync/products/async', request)).status, 401);
  assert.equal((await state.request('/sync/products/async', {
    ...request, authorization: 'Bearer qa-secret'
  })).status, 503);
  assert.equal(state.requests.length, 0);
});

test('thema routes authenticate, pass POST bodies and map failures to 502', async () => {
  const state = await fixture({ secret: 'qa-secret' });
  const authorization = 'Bearer qa-secret';
  themaCalls.length = 0;
  assert.equal((await state.request('/thema/children', { method: 'GET' })).status, 401);
  assert.equal(themaCalls.length, 0);
  const read = await state.request('/thema/children?scheme=93', { method: 'GET', authorization });
  assert.equal(read.status, 200);
  assert.equal(read.body.body, null);
  const posted = await state.request('/thema/events', { authorization, body: JSON.stringify({ key: 't1' }) });
  assert.deepEqual(posted.body.body, { key: 't1' });
  const failed = await state.request('/thema/explota', { method: 'GET', authorization });
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error, 'fixture thema failed');
  assert.equal(state.requests.length, 0);
});

test('CLI starts the server on the configured default port', async () => {
  const state = await fixture({ cli: true });
  assert.equal(state.run.error, undefined); assert.equal(state.port, 3000);
  assert(state.run.errors.some(message => message.includes('SYNC_SECRET')));
  const health = await state.request('/health', { method: 'GET' });
  assert.equal(health.body.thema_provision, 'disabled');
  assert.equal(provisionCalls.at(-1).enabled, false);
  assert.equal(typeof provisionCalls.at(-1).connect, 'function');
});

test('CLI provisions Thema on start only with THEMA_PROVISION_ON_START=true', async () => {
  const state = await fixture({ cli: true, env: { THEMA_PROVISION_ON_START: 'true' } });
  assert.equal(state.run.error, undefined);
  assert.equal(provisionCalls.at(-1).enabled, true);
  assert.equal((await state.request('/health', { method: 'GET' })).body.thema_provision, 'pending');
  await fixture({ cli: true, env: { THEMA_PROVISION_ON_START: '1' } });
  assert.equal(provisionCalls.at(-1).enabled, false);
});

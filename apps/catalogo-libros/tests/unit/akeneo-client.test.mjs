import assert from 'node:assert/strict';
import test from 'node:test';
import { AkeneoClient, akeneoClientFromEnvironment } from '../../src/akeneo-client.mjs';

const options = { baseUrl: 'https://pim.invalid', clientId: 'qa-client', clientSecret: 'qa-secret', username: 'qa-user', password: 'qa-password' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('OAuth credentials are required and trailing slashes are normalized', t => {
  const env = { AKENEO_BASE_URL: options.baseUrl + '///', AKENEO_CLIENT_ID: options.clientId,
    AKENEO_CLIENT_SECRET: options.clientSecret, AKENEO_USERNAME: options.username, AKENEO_PASSWORD: options.password };
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, env);
  assert.equal(akeneoClientFromEnvironment().baseUrl, options.baseUrl);
  for (const key of Object.keys(env)) {
    const saved = process.env[key]; delete process.env[key];
    assert.throws(akeneoClientFromEnvironment, new RegExp(key)); process.env[key] = saved;
  }
});

test('authentication uses Basic authorization and refreshes before expiry', async t => {
  const client = new AkeneoClient(options);
  let count = 0;
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, options.baseUrl + '/api/oauth/v1/token');
    assert.equal(request.headers.Authorization, `Basic ${Buffer.from('qa-client:qa-secret').toString('base64')}`);
    assert.deepEqual(JSON.parse(request.body), { grant_type: 'password', username: 'qa-user', password: 'qa-password' });
    return json({ access_token: 'token-' + ++count, expires_in: 3600 });
  });
  assert.equal(await client.authenticate(), 'token-1');
  assert.equal(await client.authenticate(), 'token-1');
  client.tokenExpiresAt = Date.now() + 30_000;
  assert.equal(await client.authenticate(), 'token-2');
  t.mock.method(globalThis, 'fetch', async () => new Response('denied', { status: 401 }));
  client.token = null;
  await assert.rejects(client.authenticate(), /401 denied/);
});

test('requests encode JSON, preserve bulk payloads and propagate bounded errors', async t => {
  const client = new AkeneoClient(options);
  client.token = 'ready'; client.tokenExpiresAt = Date.now() + 3600_000;
  const calls = [];
  let response = json({ code: 'book' });
  t.mock.method(globalThis, 'fetch', async (url, request) => { calls.push({ url, ...request }); return response.clone(); });
  assert.deepEqual(await client.upsert('products', 'space / code', { enabled: true }), { code: 'book' });
  assert.equal(calls[0].url, options.baseUrl + '/api/rest/v1/products/space%20%2F%20code');
  assert.equal(calls[0].headers.Authorization, 'Bearer ready');
  assert.equal(calls[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].body), { enabled: true });
  for (const status of [201, 204]) {
    response = new Response(null, { status });
    assert.deepEqual(await client.request('/products'), { status });
  }
  response = new Response('', { status: 200 });
  assert.deepEqual(await client.request('/products'), { status: 200 });
  assert.equal(calls.at(-1).body, undefined);
  assert.equal(calls.at(-1).headers['Content-Type'], undefined);
  await client.request('/products', { raw: '{"code":"a"}\n' });
  assert.equal(calls.at(-1).headers['Content-Type'], 'application/vnd.akeneo.collection+json');
  await client.request('/products', { raw: 'raw', contentType: 'text/plain' });
  assert.equal(calls.at(-1).body, 'raw');
  assert.equal(calls.at(-1).headers['Content-Type'], 'text/plain');
  response = new Response('x'.repeat(1000), { status: 422 });
  await assert.rejects(client.request('/products'), error => error.message.includes('422') && error.message.length < 900);
});

test('bulk responses count each row, limit diagnostics and honor batch boundaries', async t => {
  const client = new AkeneoClient(options);
  const calls = [];
  t.mock.method(client, 'requestBulk', async (path, raw) => {
    const rows = raw.split('\n').map(JSON.parse); calls.push({ path, rows });
    return rows.map((row, index) => ({ code: row.code, status_code: index === 0 ? 201 : 422, message: 'invalid' }));
  });
  t.mock.method(process.stderr, 'write', () => true);
  const empty = await client.upsertMany('products', []);
  assert.deepEqual(empty, { ok: 0, failed: 0, errors: [] });
  const summary = await client.upsertMany('products', Array.from({ length: 25 }, (_, i) => ({ code: 'book-' + i })), { batchSize: 12, label: 'books' });
  assert.deepEqual(calls.map(call => call.rows.length), [12, 12, 1]);
  assert.equal(summary.ok, 3); assert.equal(summary.failed, 22);
  assert.equal(summary.errors.length, 10);
  assert.equal(summary.errors[0].identifier, 'book-1');
});

test('bulk HTTP handles multiline success, empty responses and transport failures', async t => {
  const client = new AkeneoClient(options);
  client.token = 'ready'; client.tokenExpiresAt = Date.now() + 3600_000;
  let response = new Response('{"identifier":"a","status_code":201}\n\n{"identifier":"b","status_code":422}\n');
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    assert.equal(request.method, 'PATCH');
    assert.equal(request.headers['Content-Type'], 'application/vnd.akeneo.collection+json');
    return response;
  });
  assert.equal((await client.requestBulk('/products', 'input')).length, 2);
  response = new Response('');
  assert.deepEqual(await client.requestBulk('/products', ''), []);
  response = new Response('backend failure', { status: 500 });
  await assert.rejects(client.requestBulk('/products', 'input'), /500/);
});

test('pagination follows server links and codes are unique', async t => {
  const client = new AkeneoClient(options);
  const paths = [];
  t.mock.method(client, 'request', async path => {
    paths.push(path);
    return paths.length % 2 === 1
      ? { _embedded: { items: [{ code: 'a' }] }, _links: { next: { href: options.baseUrl + '/api/rest/v1/products?page=2' } } }
      : { _embedded: { items: [{ code: 'a' }, { code: 'b' }] } };
  });
  assert.deepEqual(await client.codesOf('products'), new Set(['a', 'b']));
  assert.equal(paths[1], '/products?page=2');
  paths.length = 0;
  const rows = [];
  for await (const row of client.list('products', 'enabled=true')) rows.push(row);
  assert.equal(rows.length, 3);
  assert.equal(paths[0], '/products?limit=100&enabled=true');
  t.mock.method(client, 'request', async () => ({}));
  assert.deepEqual(await client.codesOf('products'), new Set());
});

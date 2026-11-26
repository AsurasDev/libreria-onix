const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const labels = require('../../agent/routes.cjs');
const file = path.resolve(__dirname, '../../agent/preload.cjs');

function fixture({ env = {}, argv = [], enabled = true, already = false, fileError = false } = {}) {
  class Server extends EventEmitter {}
  const measurements = [];
  const subscribers = new Map();
  const hooks = new Map();
  let clock = 1000;
  const shutdown = () => Promise.reject(new Error('fixture shutdown'));
  const meter = {
    createCounter(name) { return { add: (value, attrs) => measurements.push({ name, value, attrs }) }; },
    createHistogram(name) { return { record: (value, attrs) => measurements.push({ name, value, attrs }) }; },
    createUpDownCounter(name) { return { add: (value, attrs) => measurements.push({ name, value, attrs }) }; },
    createObservableGauge(name) { return { addCallback: callback => callback({ observe: (value, attrs) => measurements.push({ name, value, attrs }) }) }; },
  };
  const dependencies = {
    'node:http': { Server },
    'node:diagnostics_channel': { channel: name => ({ subscribe: fn => subscribers.set(name, fn) }) },
    'node:fs': { readFileSync: () => { if (fileError) throw new Error('missing file'); return 'browser code'; } },
    'node:path': path,
    './routes.cjs': labels,
    '@opentelemetry/sdk-metrics': {
      MeterProvider: class { getMeter() { return meter; } shutdown = shutdown; },
      PeriodicExportingMetricReader: class {},
    },
    '@opentelemetry/resources': { resourceFromAttributes: value => value },
    '@opentelemetry/exporter-metrics-otlp-http': { OTLPMetricExporter: class {} },
  };
  const context = vm.createContext({
    require: name => { assert(name in dependencies, name); return dependencies[name]; },
    __dirname: path.dirname(file), URL, Date: class extends Date { static now() { return clock; } },
    performance: { now: () => clock }, console: { info() {} },
    process: { env: { STORE_TELEMETRY_ENABLED: String(enabled), STORE_TELEMETRY_ORIGIN: 'https://store.invalid', ...env },
      argv, pid: 123, uptime: () => 10, memoryUsage: () => ({ rss: 4096 }), once: (event, fn) => hooks.set(event, fn) },
  });
  if (already) context.__literariaTelemetry = {};
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  function request(url, { method = 'POST', origin = 'https://store.invalid', body, error = false } = {}) {
    const req = new EventEmitter(); Object.assign(req, { url, method, headers: { origin } });
    const res = new EventEmitter(); Object.assign(res, { statusCode: 200, headers: {}, writableEnded: false,
      setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = value; this.writableEnded = true; } });
    new Server().emit('request', req, res);
    if (body !== undefined) { req.emit('data', body); req.emit('end'); }
    if (error) req.emit('error', new Error('invalid body stream'));
    return res;
  }
  return { Server, measurements, subscribers, hooks, request, advance: ms => { clock += ms; } };
}

test('disabled, duplicate, package-manager and migration processes do not install hooks', () => {
  for (const options of [{ enabled: false }, { already: true }, { argv: ['node', '/npm-cli.js'] }, { argv: ['node', '/npx-cli.js'] }, { argv: ['node', 'db:migrate'] }]) {
    const state = fixture(options);
    assert.equal(state.subscribers.size, 0);
    assert.equal(state.measurements.length, 0);
  }
});

test('RUM endpoint validates origin, payload bounds and value types before emitting metrics', () => {
  const state = fixture();
  assert.equal(state.request('/api/telemetry', { origin: 'https://evil.invalid' }).statusCode, 403);
  assert.equal(fixture({ env: { STORE_TELEMETRY_ORIGIN: '' } }).request('/api/telemetry').statusCode, 403);
  assert.equal(state.request('/api/telemetry/wrong').statusCode, 404);
  assert.equal(state.request('/api/telemetry', { method: 'GET' }).statusCode, 404);
  for (const payload of ['invalid', '{}', JSON.stringify(Array(21).fill({})), '[null]', '[{"name":"bad","value":1}]', '[{"name":"CLS","value":-1}]', '[{"name":"CLS","value":600001}]']) {
    assert.equal(state.request('/api/telemetry', { body: payload }).statusCode, 400);
  }
  assert.equal(state.request('/api/telemetry', { body: 'x'.repeat(4097) }).statusCode, 413);
  assert.equal(state.request('/api/telemetry', { error: true }).statusCode, 400);
  const response = state.request('/api/telemetry', { body: JSON.stringify([
    { name: 'LCP', value: 100, path: '/producto/private?token=secret' },
    { name: 'error', value: 1, path: '/' }, { name: 'rejection', value: 1, path: '/' },
  ]) });
  assert.equal(response.statusCode, 204);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert(state.measurements.some(row => row.name === 'store_browser_vital' && row.attrs.route === 'product'));
  assert.equal(state.measurements.filter(row => row.name === 'store_browser_errors').length, 2);
  assert(!JSON.stringify(state.measurements).includes('private'));
});

test('browser script handling fails closed and RUM traffic is rate limited', () => {
  const state = fixture();
  assert.equal(state.request('/api/telemetry/client.js', { method: 'GET' }).body, 'browser code');
  assert.equal(fixture({ fileError: true }).request('/api/telemetry/client.js', { method: 'GET' }).statusCode, 503);
  for (let i = 0; i < 100; i++) assert.equal(state.request('/api/telemetry', { body: '[]' }).statusCode, 204);
  assert.equal(state.request('/api/telemetry', { body: '[]' }).statusCode, 429);
  state.advance(100);
  assert.equal(state.request('/api/telemetry', { body: '[]' }).statusCode, 204);
});

test('request metrics ignore assets, finish once and account for aborted responses', async () => {
  const state = fixture({ env: { OTEL_SERVICE_NAME: 'medusa', RAILWAY_REPLICA_ID: 'qa', RAILWAY_ENVIRONMENT_NAME: 'qa' } });
  const server = new state.Server(); server.emit('connection', {});
  state.request('/health', { method: 'GET' });
  const completed = state.request('/store/products?private=1', { method: 'GET' });
  completed.statusCode = 201; completed.emit('finish'); completed.emit('close');
  const aborted = state.request('/store/carts/id', { method: 'PUT' }); aborted.emit('close');
  assert.equal(state.measurements.filter(row => row.name === 'store_http_requests').length, 1);
  assert.equal(state.measurements.filter(row => row.name === 'store_http_aborted').length, 1);
  assert.equal(state.measurements.filter(row => row.name === 'store_http_active').reduce((sum, row) => sum + row.value, 0), 0);
  await state.hooks.get('beforeExit')();
});

test('outbound metrics categorize only the configured Medusa host and record failures once', () => {
  const state = fixture({ env: { MEDUSA_BACKEND_URL: 'https://api.invalid', HOSTNAME: 'qa' } });
  const create = state.subscribers.get('undici:request:create');
  const headers = state.subscribers.get('undici:request:headers');
  const error = state.subscribers.get('undici:request:error');
  for (const origin of ['https://api.invalid', 'https://other.invalid', 'invalid URL']) {
    const request = { origin }; create({ request }); state.advance(5);
    headers({ request, response: { statusCode: 200 } });
    headers({ request, response: { statusCode: 200 } });
  }
  const request = { origin: 'https://api.invalid' }; create({ request }); error({ request });
  const rows = state.measurements.filter(row => row.name === 'store_dependency_requests');
  assert.equal(rows.length, 4);
  assert.equal(rows[0].attrs.destination, 'medusa');
  assert.equal(rows[1].attrs.destination, 'other');
  assert.equal(rows[3].attrs.status, 'error');
});

test('the service label follows OTEL_SERVICE_NAME and a per-bookstore backend keeps Medusa routes', () => {
  const backend = fixture({ env: { OTEL_SERVICE_NAME: 'medusa-filosofica', HOSTNAME: 'qa' } });
  const done = backend.request('/store/products/prod_1', { method: 'GET' });
  done.statusCode = 200; done.emit('finish');
  const row = backend.measurements.find(item => item.name === 'store_http_requests');
  assert.equal(row.attrs.service, 'medusa-filosofica');
  assert.equal(row.attrs.route, labels.route('/store/products/prod_1', 'medusa'));
  assert(backend.measurements.some(item => item.name === 'store_process_uptime_seconds' && item.attrs.service === 'medusa-filosofica'));
  // A backend never serves the browser telemetry endpoints.
  assert.notEqual(backend.request('/api/telemetry/client.js', { method: 'GET' }).body, 'browser code');
  const unnamed = fixture();
  assert(unnamed.measurements.some(item => item.name === 'store_process_uptime_seconds' && item.attrs.service === 'storefront'));
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const file = new URL('../../agent/browser.js', import.meta.url);
async function browser({ webdriver = false, initialized = false, beacon = true } = {}) {
  const events = new Map(), vitals = [], batches = [], intervals = [];
  const window = { __literariaRum: initialized };
  const document = { visibilityState: 'visible', addEventListener: (event, fn) => events.set(event, fn) };
  const context = vm.createContext({ window, document, Blob,
    navigator: { webdriver, sendBeacon: (url, body) => { batches.push({ url, body, transport: 'beacon' }); return beacon; } },
    location: { pathname: '/busqueda' },
    fetch: (url, options) => { batches.push({ url, body: options.body, transport: 'fetch', options }); return Promise.reject(new Error('offline')); },
    addEventListener: (event, fn) => events.set(event, fn),
    setInterval: (fn, delay) => intervals.push({ fn, delay }),
  });
  const module = new vm.SourceTextModule(readFileSync(file, 'utf8'), { context, identifier: file.href });
  await module.link(specifier => {
    assert.equal(specifier, 'web-vitals');
    return new vm.SyntheticModule(['onCLS', 'onINP', 'onLCP', 'onTTFB'], function () {
      for (const key of ['onCLS', 'onINP', 'onLCP', 'onTTFB']) this.setExport(key, callback => vitals.push(callback));
    }, { context });
  });
  await module.evaluate();
  return { window, document, events, vitals, batches, intervals };
}

test('browser telemetry does not initialize twice or collect synthetic browser traffic', async () => {
  for (const options of [{ webdriver: true }, { initialized: true }]) {
    const page = await browser(options);
    assert.equal(page.vitals.length, 0);
    assert.equal(page.events.size, 0);
  }
});

test('vitals and browser errors flush in bounded batches with only the pathname', async () => {
  const page = await browser();
  assert.equal(page.window.__literariaRum, true);
  assert.equal(page.vitals.length, 4);
  assert.equal(page.intervals[0].delay, 15000);
  page.events.get('pagehide')();
  assert.equal(page.batches.length, 0);
  for (let i = 0; i < 4; i++) page.vitals[i]({ name: ['CLS', 'INP', 'LCP', 'TTFB'][i], value: i });
  page.events.get('error')(); page.events.get('unhandledrejection')();
  page.events.get('visibilitychange')();
  assert.equal(page.batches.length, 0);
  page.document.visibilityState = 'hidden'; page.events.get('visibilitychange')();
  const payload = JSON.parse(await page.batches[0].body.text());
  assert.equal(payload.length, 6);
  assert(payload.every(row => row.path === '/busqueda'));
  assert.deepEqual(payload.slice(-2).map(row => row.name), ['error', 'rejection']);
  for (let i = 0; i < 60; i++) page.vitals[0]({ name: 'CLS', value: i });
  page.intervals[0].fn();
  const total = (await Promise.all(page.batches.map(async batch => JSON.parse(await batch.body.text()).length))).reduce((a, b) => a + b, 0);
  assert.equal(total, 50);
});

test('failed beacons fall back to keepalive fetch and network failure is absorbed', async () => {
  const page = await browser({ beacon: false });
  page.events.get('error')(); page.events.get('pagehide')();
  const request = page.batches.find(batch => batch.transport === 'fetch');
  assert.equal(request.url, '/api/telemetry');
  assert.equal(request.options.keepalive, true);
  assert.equal(JSON.parse(request.body)[0].name, 'error');
  await Promise.resolve();
});

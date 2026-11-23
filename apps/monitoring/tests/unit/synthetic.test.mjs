import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const file = new URL('../../synthetic/runner.mjs', import.meta.url);

function page({ label, enabled }) {
  const element = {
    first() { return this; }, filter() { return this; },
    waitFor: async () => {}, count: async () => 0, click: async () => {}, evaluate: async () => {},
  };
  const add = { ...element, innerText: async () => label, isEnabled: async () => enabled };
  return {
    setDefaultNavigationTimeout() {},
    goto: async () => ({ ok: () => true }),
    locator: selector => (selector === '.pdp__add' ? add : element),
    getByRole: () => element, getByText: () => element, getByLabel: () => element,
    screenshot: async () => {},
  };
}

// Runs the real runner once with a fake browser and returns its metrics and log.
async function run(product) {
  const launches = [], errors = [];
  let handler, finished;
  const done = new Promise(resolve => { finished = resolve; });
  const fakes = {
    'node:http': { default: { createServer: fn => { handler = fn; return { listen() {} }; } } },
    'node:fs/promises': { default: { mkdir: async () => {}, access: async () => { throw new Error('none'); }, chmod: async () => {} } },
    playwright: { chromium: { launch: async options => {
      launches.push(options);
      return { close: async () => {}, newContext: async () => ({
        setDefaultTimeout() {}, storageState: async () => {}, newPage: async () => page(product),
      }) };
    } } },
  };
  const context = vm.createContext({
    process: { env: { STORE_URL: 'https://tienda.invalid', SYNTHETIC_PRODUCT_PATH: '/producto/libro', SYNTHETIC_ISBN: '9780000000002', STATE_DIR: '/state' } },
    performance, setTimeout: () => {},
    console: { error: line => errors.push(JSON.parse(line)), info: line => { if (JSON.parse(line).event === 'synthetic_finished') finished(); } },
  });
  const module = new vm.SourceTextModule(readFileSync(file, 'utf8'), { context, identifier: file.href });
  await module.link(specifier => {
    const exports = fakes[specifier];
    assert.ok(exports, 'unexpected import ' + specifier);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  await done;
  let body = '';
  handler({ url: '/metrics' }, { setHeader() {}, end: text => { body = text; } });
  return { body, errors, launches };
}

test('the synthetic journey succeeds only when the product shows a price and can be added', async () => {
  const ok = await run({ label: 'Añadir · $ 41.000', enabled: true });
  assert.match(ok.body, /^store_synthetic_success 1$/m);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.launches[0].headless, true);
});

for (const [name, product] of [
  ['a disabled button', { label: 'Añadir · $ 41.000', enabled: false }],
  ['a button without a price', { label: 'Agotado', enabled: true }],
]) {
  test(`the synthetic journey fails at the product step with ${name}`, async () => {
    const result = await run(product);
    assert.match(result.body, /^store_synthetic_success 0$/m);
    assert.match(result.body, /^store_synthetic_failed_step\{step="product"\} 1$/m);
    assert.deepEqual(result.errors, [{ event: 'synthetic_failed', step: 'product', error: 'Error' }]);
  });
}

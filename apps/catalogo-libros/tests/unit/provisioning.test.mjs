import assert from 'node:assert/strict';
import test from 'node:test';
import * as schema from '../../src/schema.mjs';
import * as catalog from '../../src/akeneo-catalog.mjs';
import * as codelists from '../../src/codelists.mjs';
import * as fixtures from '../../src/catalog-fixtures.mjs';
import { findAkeneoOrphans } from '../../src/akeneo-orphans.mjs';
import { executeModule } from '../support/module.mjs';

const script = name => new URL('../../scripts/' + name + '.mjs', import.meta.url);
const serialize = value => JSON.parse(JSON.stringify(value));

test('bootstrap requires admin access and creates or updates schema without overwriting physical definitions', async () => {
  for (const existing of [false, true]) {
    const calls = [];
    const client = { login: async () => {}, exists: async (_path, options) => {
      assert.equal(options.forbiddenAsMissing, true); return existing;
    }, request: async (path, options) => {
      calls.push({ path, options });
      return { data: { role: { policies: [{ policy: { admin_access: true } }] } } };
    } };
    let seeded = 0;
    const imports = {
      '../src/schema.mjs': schema,
      '../src/directus-client.mjs': { clientFromEnvironment: () => client, DirectusError: Error },
      '../src/public-assets-policy.mjs': { provisionCatalogAssetPolicy: async () => ({ provisioned: true }) },
      '../src/sample-data.mjs': { seedSampleData: async () => { seeded++; return { books: [] }; } },
    };
    const run = await executeModule(script('bootstrap-directus'), { imports });
    assert.equal(run.error, undefined); assert.equal(seeded, 1);
    assert.equal(JSON.parse(run.logs[0]).collections, schema.collections.length);
    assert(calls.some(call => call.path === '/settings' && call.options.body.default_language === 'es-ES'));
    if (existing) {
      assert(!calls.some(call => call.options?.method === 'POST'));
      assert(!calls.some(call => call.path.endsWith('/id') && call.options?.method === 'PATCH'));
    } else {
      assert(calls.some(call => call.path === '/relations' && call.options.method === 'POST'));
    }
    const skipped = await executeModule(script('bootstrap-directus'), { imports, env: { SEED_SAMPLE_DATA: '0' } });
    assert.equal(skipped.error, undefined); assert.equal(seeded, 1);
    imports['../src/sample-data.mjs'].seedSampleData = async () => { throw new Error('seed failed'); };
    const failed = await executeModule(script('bootstrap-directus'), { imports });
    assert.match(failed.error?.message ?? '', /seed failed/); assert.equal(failed.errors.length, 1);
    client.request = async () => ({ data: {} });
    const forbidden = await executeModule(script('bootstrap-directus'), { imports });
    assert.match(forbidden.error?.message ?? '', /admin_access/);
  }
});

test('orphan audit defaults to dry run and blocks empty or unconfirmed destructive operations', async () => {
  const deletions = []; let closed = 0;
  let books = [{ isbn13: '9788433980830' }];
  const imports = {
    '../src/akeneo-orphans.mjs': { findAkeneoOrphans },
    '../src/directus-read.mjs': { poolFromEnvironment: () => ({ end: async () => { closed++; } }), readBooks: async () => books },
    '../src/akeneo-client.mjs': { akeneoClientFromEnvironment: () => ({
      async *list() { yield { identifier: 'orphan', values: {} }; },
      request: async (path, options) => deletions.push({ path, options }),
    }) },
  };
  const dry = await executeModule(script('audit-akeneo-orphans'), { imports });
  assert.equal(dry.error, undefined); assert.equal(deletions.length, 0);
  assert.equal(JSON.parse(dry.logs[0]).mode, 'dry-run');
  const unconfirmed = await executeModule(script('audit-akeneo-orphans'), { imports, args: ['--apply'] });
  assert.match(unconfirmed.error?.message ?? '', /CONFIRM/);
  const applied = await executeModule(script('audit-akeneo-orphans'), { imports, args: ['--apply'], env: { AKENEO_ORPHAN_PURGE_CONFIRM: 'DELETE_AKENEO_PRODUCTS_NOT_IN_DIRECTUS' } });
  assert.equal(applied.error, undefined);
  assert.equal(deletions[0].options.method, 'DELETE');
  books = [];
  const empty = await executeModule(script('audit-akeneo-orphans'), { imports, args: ['--apply'] });
  assert.match(empty.error?.message ?? '', /borrado total/); assert.equal(closed, 4);
});

test('targeted Akeneo CLI synchronizes available books and fails for ISBNs missing in Directus', async () => {
  const available = '9788413642574';
  const missing = '9791387521493';
  const selections = [];
  const writes = [];
  const imports = {
    '../src/directus-read.mjs': {
      poolFromEnvironment: () => ({ end: async () => {} }),
      readBooks: async (_pool, { isbns }) => {
        selections.push(serialize(isbns));
        return !isbns || isbns.includes(available) ? [{ isbn13: available }] : [];
      },
    },
    '../src/akeneo-client.mjs': { akeneoClientFromEnvironment: () => ({
      upsertMany: async (collection, rows) => {
        assert.equal(collection, 'products');
        writes.push(serialize(rows));
        return { ok: rows.length, failed: 0, errors: [] };
      },
    }) },
    '../src/akeneo-catalog.mjs': catalog,
    '../src/codelists.mjs': codelists,
    '../src/akeneo-mapping.mjs': { toAkeneoProduct: (book) => ({
      product: { identifier: book.isbn13 }, options: {},
    }) },
  };
  const run = await executeModule(script('sync-akeneo-products'), {
    imports, args: [`--isbn=${available},${missing},${missing}`],
  });
  assert.equal(run.exit, 1);
  assert.equal(run.output.find((line) => line.includes('ISBN no encontrados'))?.trim(),
    `ISBN no encontrados en Directus: ${missing}`);
  assert.deepEqual(selections, [[available, missing, missing]]);
  assert.deepEqual(writes, [[{ identifier: available }]]);

  const allMissing = await executeModule(script('sync-akeneo-products'), { imports, args: [`--isbn=${missing}`] });
  assert.equal(allMissing.exit, 1);
  assert.equal(writes.length, 1);

  const empty = await executeModule(script('sync-akeneo-products'), { imports, args: ['--isbn='] });
  assert.match(empty.error?.message ?? '', /requiere al menos un ISBN/);
  assert.equal(selections.length, 2);

  const all = await executeModule(script('sync-akeneo-products'), { imports, cli: false });
  const report = await all.exports.syncProducts();
  assert.deepEqual(serialize(report), {
    books: 1, options: 0, products: { ok: 1, failed: 0, errors: [] },
    associations: { ok: 0, failed: 0, errors: [] },
  });
});

test('product sync creates missing ONIX formats before sending the books', async () => {
  const books = [
    { isbn13: '9791387521165', product_form: 'BB' },
    { isbn13: '9791387521493', product_form: 'BC' },
    { isbn13: '9788413642574', product_form: 'BB' },
  ];
  const existing = new Set(['BC']);
  const writes = [];
  const imports = {
    '../src/directus-read.mjs': {
      poolFromEnvironment: () => ({ end: async () => {} }),
      readBooks: async () => books,
    },
    '../src/akeneo-client.mjs': { akeneoClientFromEnvironment: () => ({
      codesOf: async (collection) => {
        assert.equal(collection, 'attributes/onix_product_form/options');
        return existing;
      },
      upsertMany: async (collection, rows) => {
        writes.push([collection, serialize(rows)]);
        if (collection !== 'products') for (const row of rows) existing.add(row.code);
        return { ok: rows.length, failed: 0, errors: [] };
      },
    }) },
    '../src/akeneo-catalog.mjs': catalog,
    '../src/codelists.mjs': codelists,
    '../src/akeneo-mapping.mjs': {
      toAkeneoProduct: (book) => ({ product: { identifier: book.isbn13 }, options: {} }),
    },
  };
  const { exports } = await executeModule(script('sync-akeneo-products'), { imports, cli: false });
  assert.equal((await exports.syncProducts()).options, 1);
  assert.equal((await exports.syncProducts()).options, 0);
  assert.deepEqual(writes.map(([collection]) => collection), [
    'attributes/onix_product_form/options', 'products', 'products',
  ]);
  assert.deepEqual(writes[0][1].map(row => row.code), ['BB']);
  assert.deepEqual(writes[1][1], books.map(({ isbn13 }) => ({ identifier: isbn13 })));
});

test('Akeneo structure validates before writing and keeps EUR as the only catalog currency', async () => {
  const writes = [];
  const client = { request: async path => {
    if (path.startsWith('/channels')) return { locales: ['en_US'], category_tree: 'master' };
    if (path.startsWith('/families')) return { attributes: ['custom'], attribute_as_image: catalog.retiredAttributeCodes[0] };
    throw new Error('GET ' + path + ' → 404: missing');
  }, upsert: async (...args) => writes.push(args), upsertMany: async (_collection, rows) => ({ ok: rows.length, failed: 0, errors: [] }) };
  const imports = { '../src/akeneo-client.mjs': { akeneoClientFromEnvironment: () => client }, '../src/akeneo-catalog.mjs': catalog };
  const dry = await executeModule(script('sync-akeneo-structure'), { imports, args: ['--dry-run'] });
  assert.equal(dry.exit, 0); assert.equal(writes.length, 0);
  const run = await executeModule(script('sync-akeneo-structure'), { imports });
  assert.equal(run.error, undefined);
  assert.equal(writes[0][0], 'channels');
  assert.deepEqual(serialize(writes[0][2].currencies), ['EUR']);
  assert.equal(writes.at(-1)[2].attribute_as_image, null);
  assert(writes.at(-1)[2].attributes.includes('custom'));
  const invalid = { ...catalog, attributes: [{ code: 'invalid', choices: [{ value: 'not valid!', text: 'Invalid' }] }] };
  const failed = await executeModule(script('sync-akeneo-structure'), { imports: { ...imports, '../src/akeneo-catalog.mjs': invalid } });
  assert.match(failed.error?.message ?? '', /incompatibles/);
  client.upsertMany = async () => ({ ok: 0, failed: 1, errors: ['fixture error'] });
  const partial = await executeModule(script('sync-akeneo-structure'), { imports, args: ['--skip-options'] });
  assert.equal(partial.error, undefined);
  client.request = async () => { throw new Error('transport unavailable'); };
  const unavailable = await executeModule(script('sync-akeneo-structure'), { imports });
  assert.match(unavailable.error?.message ?? '', /transport unavailable/);
});

test('sample seed uses canonical ISBN identity and removes only duplicate/noncanonical prices', async () => {
  const calls = [];
  let sequence = 0;
  const client = { request: async (path, options = {}) => {
    calls.push({ path, ...options });
    if (!options.method && path.startsWith('/items/prices?')) return { data: [
      { id: 'canonical', currency_code: 'EUR', price_type: '02' },
      { id: 'duplicate', currency_code: 'EUR', price_type: '02' },
      { id: 'foreign', currency_code: 'COP', price_type: '02' },
    ] };
    if (!options.method && path.startsWith('/items/price_territories?')) return { data: [
      { id: 'es', territory_type: 'country', territory_code: 'ES', included: true },
      { id: 'duplicate-territory', territory_type: 'country', territory_code: 'ES', included: true },
      { id: 'co', territory_type: 'country', territory_code: 'CO', included: true },
    ] };
    if (!options.method) return { data: [] };
    return { data: { id: 'fixture-' + ++sequence, ...options.body } };
  } };
  const assets = Object.fromEntries(['author', 'publisher', 'cover', 'sample'].map(name => [name, { id: name, url: 'https://assets.invalid/' + name }]));
  const run = await executeModule(new URL('../../src/sample-data.mjs', import.meta.url), {
    cli: false, imports: { './catalog-assets.mjs': { ensureCanonicalAssets: async () => assets }, './catalog-fixtures.mjs': fixtures },
  });
  assert.equal(run.error, undefined);
  const result = await run.exports.seedSampleData(client);
  assert.equal(result.books.length, fixtures.canonicalBooks.length);
  assert.equal(result.priceContract.currency, 'EUR');
  assert(calls.some(call => call.path === '/items/prices/duplicate' && call.method === 'DELETE'));
  assert(calls.some(call => call.path === '/items/prices/foreign' && call.method === 'DELETE'));
  assert(!calls.some(call => call.path === '/items/prices/canonical' && call.method === 'DELETE'));
  assert(calls.some(call => call.path === '/items/price_territories/co' && call.method === 'DELETE'));
});

test('asset and webhook provisioning CLIs authenticate before calling their provisioner', async () => {
  for (const [name, dependency, method] of [
    ['provision-public-assets', '../src/public-assets-policy.mjs', 'provisionCatalogAssetPolicy'],
    ['rollback-public-assets', '../src/public-assets-policy.mjs', 'rollbackCatalogAssetPolicy'],
    ['provision-n8n-webhook-flow', '../src/n8n-webhook-flow.mjs', 'provisionN8nWebhookFlow'],
  ]) {
    let loggedIn = false;
    const client = { login: async () => { loggedIn = true; } };
    const run = await executeModule(script(name), { imports: {
      '../src/directus-client.mjs': { clientFromEnvironment: () => client },
      [dependency]: { [method]: async passed => { assert(loggedIn); assert.equal(passed, client); return { created: true }; } },
    } });
    assert.equal(run.error, undefined); assert.equal(JSON.parse(run.logs[0]).ok, true);
  }
});

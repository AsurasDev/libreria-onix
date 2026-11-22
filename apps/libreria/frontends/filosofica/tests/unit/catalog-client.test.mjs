import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchCatalogBatch } from '../../src/lib/data/catalog-client.mjs';

test('anonymous catalogs retain their shared cache and caller filters', async () => {
  let request;
  const result = await fetchCatalogBatch({
    fetch: async (path, options) => {
      request = { path, options };
      return { products: [], count: 0 };
    },
  }, {
    regionId: 'region-co', offset: 100, query: { order: '-created_at', q: 'literatura' },
    fields: 'id,title', headers: {},
  });
  assert.equal(result.count, 0);
  assert.equal(request.path, '/store/products');
  assert.equal(request.options.query.limit, 100);
  assert.equal(request.options.query.offset, 100);
  assert.equal(request.options.query.order, '-created_at');
  assert.equal(request.options.query.q, 'literatura');
  assert.equal(request.options.cache, 'force-cache');
  assert.deepEqual(request.options.next, { revalidate: 30, tags: ['public-catalog'] });
});

test('customer-specific catalog requests never enter the shared cache', async () => {
  let options;
  await fetchCatalogBatch({
    fetch: async (_path, init) => { options = init; return { products: [], count: 0 }; },
  }, {
    regionId: 'region-co', offset: 0, query: {}, fields: 'id',
    headers: { authorization: 'Bearer customer-example' },
  });
  assert.equal(options.cache, 'no-store');
  assert.equal(options.next, undefined);
  assert.equal(options.headers.authorization, 'Bearer customer-example');
});

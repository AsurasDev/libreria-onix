import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

// The other storefronts run this contract with their own SDK and catalog client.
const { createLoader } = await import(pathToFileURL(process.cwd() + '/tests/support/load.mjs'))
const { fetchCatalogBatch } = await import(pathToFileURL(process.cwd() + '/src/lib/data/catalog-client.mjs'))
const require = createRequire(pathToFileURL(process.cwd() + '/package.json'))

function application(fetch, locale = () => 'es', dependencies = {}) {
  class Medusa {
    client = { fetch }
  }
  return createLoader({
    '@medusajs/js-sdk': { __esModule: true, default: Medusa },
    '@lib/util/get-locale-header': { getLocaleHeader: async () => ({ 'x-medusa-locale': locale() }) },
    'next/cache': { unstable_cache: refresh => refresh },
    ...dependencies,
  })
}

function storefront(fetch, locale) {
  return application(fetch, locale)('lib/config.ts').sdk.client
}

function batch(client, options = {}) {
  return fetchCatalogBatch(client, {
    regionId: 'co', offset: 0, query: {}, fields: 'id,title', headers: {}, ...options,
  })
}

const publicRead = {
  method: 'GET', cache: 'force-cache', next: { revalidate: 30, tags: ['public-catalog'] },
}

test('overlapping full scans share each public page once and keep customer prices separate', async () => {
  const calls = []
  const customers = ['first', 'second', 'first']
  const items = Array.from({ length: 315 }, (_, id) => ({ id: String(id), created_at: id }))
  const load = application(async (_path, { query, headers }) => {
    const customer = headers.authorization ?? 'public'
    calls.push([customer, query.offset])
    await setImmediate()
    const price = { public: 10, first: 20, second: 30 }[customer]
    const products = items.slice(query.offset, query.offset + query.limit).map(p => ({ ...p, price }))
    return { products, count: items.length }
  }, () => null, {
    './catalog-client.mjs': { fetchCatalogBatch },
    './cookies': { getAuthHeaders: async () => ({ authorization: customers.shift() }) },
    './regions': { getRegion: async () => ({ id: 'co' }) },
    '@lib/util/sort-products': {},
    '@modules/literaria/lib/book-adapter': { isPublicCatalogProduct: () => true },
  })
  const { listProducts } = load('lib/data/products.ts')
  const results = await Promise.all([true, false, true, false, false, true].map(anonymous =>
    listProducts({ anonymous, countryCode: 'co', fetchAll: true })
  ))
  const prices = [10, 20, 10, 30, 20, 10]
  results.forEach(({ response }, i) => {
    assert.equal(response.count, 315)
    assert.deepEqual(response.products.map(p => p.id), items.map(p => p.id))
    assert.ok(response.products.every(p => p.price === prices[i]))
  })
  assert.deepEqual(calls.filter(([key]) => key === 'public').map(([, offset]) => offset), [0, 100, 200, 300])
  assert.equal(calls.length, 16)
})

test('a cold cache joins simultaneous public requests without keeping settled promises', async () => {
  let calls = 0
  const client = storefront(async () => {
    const revision = ++calls
    await setImmediate()
    return { products: [{ id: revision }], count: 1 }
  })
  const results = await Promise.all(Array.from({ length: 12 }, () => batch(client)))
  assert.equal(calls, 1)
  assert.deepEqual(results.map(r => r.products[0].id), Array(12).fill(1))
  assert.equal((await batch(client)).products[0].id, 2)
})

test('a failed batch rejects all readers and an immediate retry reaches the SDK', async () => {
  let calls = 0
  const failure = new Error('upstream unavailable')
  const client = storefront(async () => {
    if (++calls === 1) throw failure
    return 'recovered'
  })
  const results = await Promise.allSettled([batch(client), batch(client)])
  assert.equal(calls, 1)
  for (const result of results) {
    assert.equal(result.status, 'rejected')
    assert.equal(result.reason, failure)
  }
  assert.equal(await batch(client), 'recovered')
  assert.equal(calls, 2)
})

test('the effective locale and SDK instance isolate public reads without modifying caller headers', async () => {
  let calls = 0
  const locales = ['es', 'en', 'en', 'es']
  const fetch = async (_path, init) => {
    calls++
    return init.headers['x-medusa-locale']
  }
  const first = storefront(fetch, () => locales.shift())
  const second = storefront(fetch)
  const headers = {}
  assert.deepEqual(await Promise.all([
    batch(first, { headers }), batch(first, { headers }),
    batch(first, { headers: { 'x-medusa-locale': 'es' } }), batch(first),
    batch(second),
  ]), ['es', 'en', 'es', 'es', 'es'])
  assert.equal(calls, 3)
  assert.deepEqual(headers, {})
})

test('pages, filters, regions, projections, revalidation policies and origin IDs stay distinct', async () => {
  let calls = 0
  const client = storefront(async () => ++calls)
  const origins = (id, revalidate = 30) => client.fetch('/store/book-origins', {
    ...publicRead, next: { ...publicRead.next, revalidate }, query: { product_id: [id] },
  })
  assert.deepEqual(await Promise.all([
    batch(client), batch(client, { offset: 100 }), batch(client, { regionId: 'other' }),
    batch(client, { fields: 'id' }), batch(client, { query: { category_id: ['abc'] } }),
    batch(client, { query: { order: '-created_at' } }),
    origins('one'), origins('two'), origins('one'), origins('one', 10),
  ]), [1, 2, 3, 4, 5, 6, 7, 8, 7, 9])
})

test('private, cancellable, untagged and non-catalog requests never join each other', async () => {
  let calls = 0
  const client = storefront(async () => ++calls)
  for (const options of [
    { headers: { authorization: 'Bearer customer' } },
    { headers: { Authorization: 'Bearer customer' } },
    { headers: { cookie: 'customer=one' } },
    { headers: { 'x-other-header': 'context' } },
    { query: { cart_id: 'cart' } },
    { credentials: 'include' },
    { signal: new AbortController().signal },
    { cache: 'no-store' },
    { method: 'POST' },
    { next: undefined },
    { next: { tags: ['other'] } },
    { next: { tags: ['public-catalog'], revalidate: 0 } },
  ]) {
    const read = () => client.fetch('/store/products', { ...publicRead, ...options })
    const [a, b] = await Promise.all([read(), read()])
    assert.notEqual(a, b)
  }
  const read = () => client.fetch('/store/customers/me', publicRead)
  const [a, b] = await Promise.all([read(), read()])
  assert.notEqual(a, b)
})

test('the server SDK sends no user cookie or bearer and the cache key separates stores and channels', async t => {
  const { default: Medusa } = require('@medusajs/js-sdk')
  class LocalMedusa extends Medusa {
    constructor(options) {
      super({ ...options, baseUrl: 'https://medusa.test', publishableKey: 'pk_example', debug: false })
    }
  }
  const keys = []
  const transport = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.equal(init.credentials, 'omit')
    assert.equal(init.headers.has('authorization'), false)
    assert.equal(init.headers.has('cookie'), false)
    assert.equal(init.headers.get('x-publishable-api-key'), 'pk_example')
    return Response.json({ products: [], count: 0 })
  })
  for (const [storeName, storeSalesChannelId] of [['one', 'a'], ['two', 'a'], ['one', 'b']]) {
    const client = application(null, () => 'es', {
      '@lib/store-brand': { storeName, storeSalesChannelId },
      '@medusajs/js-sdk': { __esModule: true, default: LocalMedusa },
      'next/cache': { unstable_cache: (refresh, [key]) => { keys.push(key); return refresh } },
    })('lib/config.ts').sdk.client
    await client.setToken('unused-server-token')
    await batch(client)
  }
  assert.equal(transport.mock.callCount(), 3)
  assert.equal(new Set(keys).size, 3)
  for (const key of keys) assert.doesNotMatch(key, /pk_example|unused-server-token/)
})

test('Next serves cached pages and bounds all 64 background refreshes across simultaneous renders', async () => {
  // Use the installed Next implementation. Only its persistence and clock are in memory.
  globalThis.AsyncLocalStorage ??= AsyncLocalStorage
  const { workAsyncStorage } = require('next/dist/server/app-render/work-async-storage.external')
  const { workUnitAsyncStorage } = require('next/dist/server/app-render/work-unit-async-storage.external')
  const entries = new Map()
  let now = 0
  const incrementalCache = {
    generateCacheKey: async key => key,
    async get(key, options) {
      assert.deepEqual(options.tags, ['public-catalog'])
      assert.equal(options.revalidate, 30)
      const entry = entries.get(key)
      return entry && { value: entry.value, isStale: now >= entry.expires }
    },
    async set(key, value, options) {
      assert.deepEqual(options.tags, ['public-catalog'])
      assert.equal(value.revalidate, 30)
      entries.set(key, { value, expires: now + value.revalidate })
    },
  }
  const calls = []
  let active = 0, peak = 0, dynamicReadsInsideCache = 0
  const client = application(async (path, init) => {
    assert.equal(workUnitAsyncStorage.getStore()?.type, 'unstable-cache')
    assert.equal(init.cache, 'no-store')
    assert.ok(!('next' in init))
    assert.equal(init.headers['x-medusa-locale'], 'es')
    calls.push(path === '/store/products' ? init.query.offset / 100 : Number(init.query.product_id[0]))
    peak = Math.max(peak, ++active)
    await setImmediate()
    active--
    return { revision: now }
  }, () => {
    if (workUnitAsyncStorage.getStore()?.type === 'unstable-cache') dynamicReadsInsideCache++
    return 'es'
  }, { 'next/cache': require('next/cache') })('lib/config.ts').sdk.client

  const pages = Array.from({ length: 64 }, (_, i) => i)
  const render = () => {
    const store = { incrementalCache }
    const response = workAsyncStorage.run(store, () => Promise.all(pages.map(i =>
      i < 32 ? batch(client, { offset: i * 100 }) : client.fetch('/store/book-origins', {
        ...publicRead, query: { product_id: [String(i)] },
      })
    )))
    return { response, flush: () => Promise.all(Object.values(store.pendingRevalidates ?? {})) }
  }
  const cold = render()
  assert.ok((await cold.response).every(row => row.revision === 0))
  await cold.flush()
  assert.equal(entries.size, 64)
  assert.deepEqual(calls, pages)
  now = 29
  assert.ok((await render().response).every(row => row.revision === 0))
  assert.equal(calls.length, 64)
  now = 31
  const first = render(), second = render()
  for (const result of [first, second]) {
    assert.ok((await result.response).every(row => row.revision === 0))
  }
  assert.equal(active, 3)
  await Promise.all([first.flush(), second.flush()])
  assert.ok((await render().response).every(row => row.revision === 31))
  assert.deepEqual(calls, [...pages, ...pages])
  assert.equal(peak, 3)
  assert.equal(dynamicReadsInsideCache, 0)
})

test('a timed-out public read frees its FIFO slot, rejects duplicates and lets a retry through', async t => {
  const controllers = []
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 30_000)
    const controller = new AbortController()
    controllers.push(controller)
    return controller.signal
  })
  const calls = []
  const read = async (_path, { signal, query }) => {
    calls.push(query.offset)
    if (calls.length <= 3) {
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    }
    return query.offset
  }
  const first = storefront(read), second = storefront(read)
  const results = Promise.allSettled([
    batch(first), batch(first), batch(second, { offset: 100 }), batch(first, { offset: 200 }),
    batch(second, { offset: 300 }), batch(first, { offset: 400 }),
  ])
  await setImmediate()
  assert.deepEqual(calls, [0, 100, 200])
  assert.equal(controllers.length, 3)
  const timeout = new Error('timeout')
  controllers.forEach(controller => controller.abort(timeout))
  const settled = await results
  assert.ok(settled.slice(0, 4).every(r => r.status === 'rejected' && r.reason === timeout))
  assert.deepEqual(settled.slice(4).map(r => r.value), [300, 400])
  assert.equal(await batch(first), 0)
  assert.deepEqual(calls, [0, 100, 200, 300, 400, 0])
})

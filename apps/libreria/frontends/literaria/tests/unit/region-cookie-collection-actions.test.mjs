import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const cookieSetup = ({ values = {}, throws = false, production = false } = {}) => {
  const calls = []
  const store = {
    get: key => { if (throws) throw Error('unavailable'); return values[key] === undefined ? undefined : { value: values[key] } },
    set: (...args) => calls.push(args),
  }
  const old = process.env.NODE_ENV
  process.env.NODE_ENV = production ? 'production' : 'test'
  const cookies = createLoader({ 'server-only': {}, 'next/headers': { cookies: async () => { if (throws) throw Error('unavailable'); return store } } })('lib/data/cookies.ts')
  return { cookies, calls, restore: () => { process.env.NODE_ENV = old } }
}

test('cookie helpers cover auth/cache/cart presence, absence, browser guard, writes and removals', async () => {
  let x = cookieSetup({ values: { _medusa_jwt: 'jwt', _medusa_cache_id: 'cache', _medusa_cart_id: 'cart' }, production: true })
  try {
    assert.deepEqual(await x.cookies.getAuthHeaders(), { authorization: 'Bearer jwt' })
    assert.equal(await x.cookies.getCacheTag('products'), 'products-cache')
    assert.deepEqual(await x.cookies.getCacheOptions('products'), { tags: ['products-cache'] })
    assert.equal(await x.cookies.getCartId(), 'cart')
    await x.cookies.setAuthToken('next-jwt'); await x.cookies.removeAuthToken(); await x.cookies.setCartId('next-cart'); await x.cookies.removeCartId()
    assert.equal(x.calls.length, 4)
    assert.equal(x.calls[0][2].secure, true); assert.equal(x.calls[0][2].httpOnly, true)
    assert.equal(x.calls[1][2].maxAge, -1); assert.equal(x.calls[2][2].secure, true); assert.equal(x.calls[3][2].maxAge, -1)
  } finally { x.restore() }

  x = cookieSetup()
  try {
    assert.deepEqual(await x.cookies.getAuthHeaders(), {})
    assert.equal(await x.cookies.getCacheTag('x'), '')
    assert.deepEqual(await x.cookies.getCacheOptions('x'), {})
    assert.equal(await x.cookies.getCartId(), undefined)
    const oldWindow = globalThis.window; globalThis.window = {}
    try { assert.deepEqual(await x.cookies.getCacheOptions('x'), {}) } finally { globalThis.window = oldWindow }
  } finally { x.restore() }
  x = cookieSetup({ throws: true })
  try { assert.deepEqual(await x.cookies.getAuthHeaders(), {}); assert.equal(await x.cookies.getCacheTag('x'), '') } finally { x.restore() }
})

const sdkSetup = ({ regions = [{ id: 'co-region', countries: [{ iso_2: 'co' }] }], collections = [{ id: 'c1', handle: 'uno' }], fail = false } = {}) => {
  const calls = []
  const fetch = async (url, options) => {
    calls.push([url, options])
    if (fail) throw Error('offline')
    if (url === '/store/regions') return { regions }
    if (url.startsWith('/store/regions/')) return { region: regions[0] }
    if (url === '/store/collections/c1') return { collection: collections[0] }
    if (url === '/store/collections') return { collections }
    throw Error(url)
  }
  const mocks = { '@lib/config': { sdk: { client: { fetch } } }, './cookies': { getCacheOptions: async tag => ({ tags: [tag] }) } }
  return { calls, regions: createLoader(mocks)('lib/data/regions.ts'), collections: createLoader(mocks)('lib/data/collections.ts') }
}

test('region data lists/retrieves, normalizes Colombia, caches it and rejects other countries', async () => {
  let x = sdkSetup()
  assert.deepEqual(await x.regions.listRegions(), [{ id: 'co-region', countries: [{ iso_2: 'co' }] }])
  assert.equal((await x.regions.retrieveRegion('co-region')).id, 'co-region')
  assert.equal((await x.regions.getRegion('CO')).id, 'co-region')
  const before = x.calls.length
  assert.equal((await x.regions.getRegion('co')).id, 'co-region')
  assert.equal(x.calls.length, before, 'second lookup uses the module cache')
  assert.equal(await x.regions.getRegion('us'), null)
  assert.deepEqual(x.calls[0][1], { method: 'GET', next: { tags: ['regions'] }, cache: 'force-cache' })
  assert.deepEqual(x.calls[1][1].next, { tags: ['regions-co-region'] })
  x = sdkSetup({ regions: null })
  assert.equal(await x.regions.getRegion('co'), null)
})

test('collection data retrieves, paginates defaults/custom values and resolves handles', async () => {
  const x = sdkSetup({ collections: [{ id: 'c1', handle: 'uno' }, { id: 'c2', handle: 'dos' }] })
  assert.equal((await x.collections.retrieveCollection('c1')).handle, 'uno')
  const defaults = {}
  assert.deepEqual(await x.collections.listCollections(defaults), { collections: [{ id: 'c1', handle: 'uno' }, { id: 'c2', handle: 'dos' }], count: 2 })
  assert.deepEqual(defaults, { limit: '100', offset: '0' })
  const custom = { limit: '3', offset: '6', fields: '*products' }
  await x.collections.listCollections(custom)
  assert.deepEqual(custom, { limit: '3', offset: '6', fields: '*products' })
  assert.equal((await x.collections.getCollectionByHandle('uno')).handle, 'uno')
  const empty = sdkSetup({ collections: [] })
  assert.equal(await empty.collections.getCollectionByHandle('missing'), null)
  assert.deepEqual(x.calls.at(-1)[1].query, { handle: 'uno', fields: '*products' })
})

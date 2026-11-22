import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

const setup = ({ region = { id: 'reg' }, pages = [{ products: [], count: 0 }], auth = { authorization: 'Bearer reader' } } = {}) => {
  const calls = []
  let page = 0
  const module = createLoader({
    '@lib/config': { sdk: { client: { fetch: async (_path, options) => {
      calls.push(['origin', options.query.product_id])
      return { origins: Object.fromEntries(options.query.product_id.map(id => [id, { origin: 'local' }])) }
    } } } },
    './catalog-client.mjs': { fetchCatalogBatch: async (_client, options) => {
      calls.push(['catalog', options])
      return pages[Math.min(page++, pages.length - 1)]
    } },
    '@lib/util/sort-products': { sortProducts: (products, order) => { calls.push(['sort', order]); return [...products].reverse() } },
    '@modules/literaria/lib/book-adapter': { isPublicCatalogProduct: product => product.public !== false },
    './cookies': { getAuthHeaders: async () => auth },
    './regions': {
      getRegion: async code => { calls.push(['country', code]); return region },
      retrieveRegion: async id => { calls.push(['region', id]); return region },
    },
  })('lib/data/products.ts')
  return { module, calls }
}

test('catalog validates location and returns an empty bounded response when its region is unavailable', async () => {
  let x = setup()
  await assert.rejects(x.module.listProducts({}), /Selecciona un país/)
  x = setup({ region: null })
  assert.deepEqual(await x.module.listProducts({ regionId: 'missing' }), {
    response: { products: [], count: 0 }, nextPage: null,
  })
  assert.deepEqual(x.calls, [['region', 'missing']])
})

test('region-id, anonymous, default paging and custom fields take the bounded catalog path', async () => {
  const products = [
    { id: 'late', handle: null, created_at: null },
    { id: 'early', created_at: '2020-01-01', handle: 'early' },
    { id: 'draft', public: false },
  ]
  const x = setup({ pages: [{ products, count: 3 }] })
  const result = await x.module.listProducts({ regionId: 'reg', anonymous: true, pageParam: -2,
    queryParams: { fields: 'id,title', limit: 0, offset: 99 } })
  assert.equal(result.response.count, 2)
  assert.deepEqual(result.response.products.map(product => product.id), ['late', 'early'])
  assert.equal(result.nextPage, null)
  const request = x.calls.find(call => call[0] === 'catalog')[1]
  assert.equal(request.headers.authorization, undefined)
  assert.match(request.fields, /^id,title,/)
  assert.equal('limit' in request.query, false)
  assert.equal('offset' in request.query, false)
})

test('non-creation ordering skips the local comparator and reports a following page', async () => {
  const products = Array.from({ length: 14 }, (_, index) => ({ id: `p${index}`, public: true }))
  const x = setup({ pages: [{ products, count: products.length }] })
  const result = await x.module.listProducts({ countryCode: 'co', pageParam: 1,
    queryParams: { limit: 12, order: 'title' } })
  assert.equal(result.response.products.length, 12)
  assert.equal(result.nextPage, 2)
  assert.equal(x.calls.find(call => call[0] === 'catalog')[1].headers.authorization, 'Bearer reader')
})

test('origins ignore empty ids, de-duplicate them and execute more than one concurrency window', async () => {
  const x = setup()
  assert.deepEqual(await x.module.listBookOrigins(['', null, undefined]), {})
  const ids = [...Array.from({ length: 301 }, (_, index) => `p${index}`), 'p0']
  const origins = await x.module.listBookOrigins(ids)
  assert.equal(Object.keys(origins).length, 301)
  assert.equal(x.calls.filter(call => call[0] === 'origin').length, 4)
})

test('sorted catalog uses defaults and exposes both pagination outcomes', async () => {
  const products = [{ id: 'one' }, { id: 'two' }]
  let x = setup({ pages: [{ products, count: 2 }] })
  let result = await x.module.listProductsWithSort({ countryCode: 'co' })
  assert.deepEqual(result.response.products, [])
  assert.equal(result.nextPage, 0)
  assert.ok(x.calls.some(call => call[0] === 'sort' && call[1] === 'created_at'))

  x = setup({ pages: [{ products: Array.from({ length: 5 }, (_, id) => ({ id })), count: 5 }] })
  result = await x.module.listProductsWithSort({ countryCode: 'co', page: 1, queryParams: { limit: 2 } })
  assert.equal(result.nextPage, 2)
})

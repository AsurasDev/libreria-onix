import test from 'node:test'
import assert from 'node:assert/strict'

const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

function medusa(responses) {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push([url, options])
    const next = responses.shift() ?? {}
    return { ok: next.ok !== false, status: next.status ?? 200, statusText: next.statusText ?? 'OK', json: async () => next.body ?? next }
  }
  return { api: createLoader()('modules/literaria/data/medusa-client.ts'), calls }
}

test('party catalogs exhaust pagination and normalize every sparse metadata shape', async () => {
  const filler = Array.from({ length: 100 }, (_, index) => ({ id: `x${index}`, handle: `x${index}`, name: `X${index}` }))
  const publisher = { id: 'p', handle: 'p', name: 'P', parent_category: { handle: 'editoriales' }, metadata: null }
  const numeric = { id: 'n', handle: 'n', name: 'N', parent_category: { handle: 'editoriales' }, metadata: { since: 2001, city: 7, type: 2, blurb: false, logo: null } }
  let state = medusa([{ product_categories: filler, count: 102 }, { product_categories: [publisher, numeric], count: 102 }])
  const publishers = await state.api.getPublishers()
  assert.equal(state.calls.length, 2)
  assert.match(state.calls[1][0], /offset=100/)
  assert.deepEqual(publishers.map(value => value.since), [undefined, 2001])
  assert.equal(publishers[0].city, undefined)
  assert.equal('logo' in publishers[1], false)

  const author = { id: null, handle: null, name: null, parent_category: { handle: 'autores' }, metadata: null }
  state = medusa([{ product_categories: Array(100).fill(author) }, { product_categories: [] }])
  const authors = await state.api.getAuthorCategories()
  assert.equal(authors.length, 100)
  assert.deepEqual(authors[0].metadata, { country: undefined, born: undefined, died: undefined, bio: undefined, image: undefined })
  assert.equal(state.calls.length, 2)
})

test('party lookups accept absent collection arrays and missing category parents', async () => {
  const state = medusa([
    {}, {},
    { product_categories: [{ id: 'p', handle: 'p', name: 'P', metadata: {} }] },
    { product_categories: [{ id: 'a', handle: 'a', name: 'A', metadata: {} }] },
  ])
  assert.deepEqual(await state.api.getAuthors(), [])
  assert.equal(await state.api.getAuthorBySlug('none'), null)
  assert.equal(await state.api.getPublisherBySlug('p'), null)
  assert.equal(await state.api.getAuthorCategoryBySlug('a'), null)
})

test('party pagination stops on an exact count and sends a configured publishable key', async () => {
  const previousKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
  process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY = 'pk_store'
  try {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      id: `p${index}`, handle: `p${index}`, name: `P${index}`, parent_category: { handle: index === 0 ? 'editoriales' : 'other' },
      metadata: index === 0 ? { city: 'Bogotá', since: -1, type: 'indie', blurb: 'Bio', logo: 'logo.png' } : {},
    }))
    const state = medusa([{ product_categories: rows, count: 100 }])
    const publishers = await state.api.getPublishers()
    assert.equal(state.calls.length, 1)
    assert.equal(state.calls[0][1].headers['x-publishable-api-key'], 'pk_store')
    assert.equal(publishers[0].since, -1)
    assert.equal(publishers[0].logo, 'logo.png')
  } finally {
    if (previousKey === undefined) delete process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
    else process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY = previousKey
  }
})

test('missing category pages and complete direct author records retain bounded values', async () => {
  let state = medusa([{}])
  assert.deepEqual(await state.api.getPublishers(), [])
  const author = { id: 1, handle: 'ana', name: 'Ana', parent_category: { handle: 'autores' }, metadata: {
    country: 7, born: '1980', died: null, bio: 4, image: false,
  } }
  state = medusa([{ product_categories: [author] }])
  const value = await state.api.getAuthorCategoryBySlug('ana')
  assert.deepEqual(value.metadata, { country: undefined, born: undefined, died: undefined, bio: undefined, image: undefined })
})

test('book adapter rejects private prices and maps all fallback and optional outcomes', () => {
  const adapter = createLoader({ './book-url': { bookSlug: value => value.handle || value.isbn || value.title } })('modules/literaria/lib/book-adapter.ts')
  const base = { id: 'p1', title: 'Libro', metadata: { catalog_sync_status: 'ready' }, variants: [] }
  assert.equal(adapter.isPublicCatalogProduct(base), false)
  assert.equal(adapter.isPublicCatalogProduct({ ...base, variants: [{ calculated_price: { calculated_amount: 1, currency_code: 'USD' } }] }), false)
  assert.throws(() => adapter.productToBook({ ...base, metadata: {} }), /not ready/)
  assert.throws(() => adapter.productToBook(base), /valid COP/)

  const product = {
    id: 'p2', title: null, subtitle: null, handle: 'fallback-handle', description: null, weight: 345, thumbnail: null,
    metadata: {
      catalog_sync_status: 'ready', author: 3, publisher: '', year: 'bad', pages: '12', genre: null,
      collection_slug: '', erpnext_supply_origin: 'domestic', color: '', fg: '', format: '', lang: '',
      subjects: ['one', 2], book_condition: 'used', condition_description: 3, sales_territory: ['CO', null],
      height: '20', width: Number.NaN,
    },
    images: undefined,
    variants: [{ id: 'v', sku: '978', inventory_quantity: -3, allow_backorder: false,
      calculated_price: { calculated_amount: 10, original_amount: 20, currency_code: 'COP' } }],
  }
  const book = adapter.productToBook(product)
  assert.equal(book.title, '')
  assert.equal(book.oldPrice, 20)
  assert.equal(book.stock, 0)
  assert.equal(book.weight, 345)
  assert.equal(book.lang, 'Español')
  assert.deepEqual(book.subjects, ['one'])
  assert.deepEqual(book.territories, ['CO'])
  assert.deepEqual(book.imageUrls, [])

  const imported = adapter.productToBook({ ...product, id: 'p3', metadata: { ...product.metadata, erpnext_supply_origin: 'import' }, variants: [{ ...product.variants[0], calculated_price: { calculated_amount: 20, original_amount: 10, currency_code: 'cop' } }] })
  assert.equal(imported.supplyOrigin, 'import')
  assert.equal('oldPrice' in imported, false)
})

test('product listing covers region, anonymous, empty, fetch-all and pagination boundaries', async () => {
  const calls = [], auth = []
  let pages = []
  const load = createLoader({
    '@lib/config': { sdk: { client: {} } },
    './catalog-client.mjs': { fetchCatalogBatch: async (_client, input) => { calls.push(input); return pages.shift() ?? { products: [], count: 0 } } },
    '@lib/util/sort-products': { sortProducts: rows => rows },
    '@modules/literaria/lib/book-adapter': { isPublicCatalogProduct: value => value.public !== false },
    './cookies': { getAuthHeaders: async () => { auth.push(true); return { authorization: 'token' } } },
    './regions': { getRegion: async code => code === 'co' ? { id: 'co-region' } : null, retrieveRegion: async id => id === 'region' ? { id } : null },
  })('lib/data/products.ts')

  await assert.rejects(load.listProducts({}), /Selecciona un país/)
  assert.deepEqual((await load.listProducts({ countryCode: 'xx' })).response, { products: [], count: 0 })
  pages = [{ products: [], count: 0 }]
  let result = await load.listProducts({ regionId: 'region', anonymous: true, queryParams: { fields: 'id', limit: 2, offset: 99 } })
  assert.equal(auth.length, 0)
  assert.equal(calls.at(-1).regionId, 'region')
  assert.match(calls.at(-1).fields, /^id,/)
  assert.equal(result.nextPage, null)

  pages = [{ products: [{ id: 1 }, { id: 2 }, { id: 3 }], count: 3 }]
  result = await load.listProducts({ countryCode: 'co', pageParam: -4, fetchAll: true, queryParams: { limit: 1 } })
  assert.equal(result.response.products.length, 3)
  assert.equal(result.nextPage, null)
  assert.equal(auth.length, 1)

  pages = [{ products: [{ id: 1 }, { id: 2 }, { id: 3 }], count: 3 }]
  result = await load.listProducts({ countryCode: 'co', pageParam: 2, queryParams: { limit: 1 } })
  assert.deepEqual(result.response.products.map(value => value.id), [2])
  assert.equal(result.nextPage, 3)
})

test('storefront errors map every safe public family and preserve eligible Spanish messages', () => {
  const { storefrontError } = createLoader()('lib/util/storefront-error.ts')
  const cases = [
    ['coupon invalid', 'descuento'], ['card_declined', 'rechazado'], ['expiration', 'vencieron'],
    ['unauthenticated', 'Inicia sesión'], ['network timeout', 'conectar'], ['invalid email', 'correo'],
  ]
  for (const [input, expected] of cases) assert.match(storefrontError(new Error(input)), new RegExp(expected, 'i'))
  assert.equal(storefrontError('Revisa la dirección ingresada'), 'Revisa la dirección ingresada')
  assert.match(storefrontError({ message: 'secret' }), /completar/)
})

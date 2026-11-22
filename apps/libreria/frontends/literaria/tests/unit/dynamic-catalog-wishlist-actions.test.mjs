import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const isSegundazo = process.cwd().endsWith('/segundazo')

const pageLoader = ({ collections = [{ handle: 'nuevos', title: 'Nuevos' }], categories = [{ id: 'cat', handle: 'ficcion', name: 'Ficción', description: 'Narrativa' }], regions = [{ countries: [{ iso_2: 'co' }, { iso_2: 'es' }] }], fail = false } = {}) => {
  const notFound = () => { throw new Error('NOT_FOUND') }
  const mocks = {
    '@lib/store-brand': { storeName: 'Tienda Prueba' },
    'next/navigation': { notFound },
    '@lib/data/collections': {
      listCollections: async () => { if (fail) throw Error('offline'); return { collections } },
      getCollectionByHandle: async handle => collections?.find(item => item.handle === handle) ?? null,
    },
    '@lib/data/categories': {
      listCategories: async () => { if (fail) throw Error('offline'); return categories },
      getCategoryByHandle: async handles => { if (fail) throw Error('offline'); return categories?.find(item => item.handle === handles.at(-1)) ?? null },
    },
    '@lib/data/regions': { listRegions: async () => { if (fail) throw Error('offline'); return regions } },
    '@modules/collections/templates': { __esModule: true, default: props => h('main', { 'data-kind': 'collection', 'data-id': props.collection.handle, 'data-page': props.page, 'data-sort': props.sortBy, 'data-country': props.countryCode }) },
    '@modules/categories/templates': { __esModule: true, default: props => h('main', { 'data-kind': 'category', 'data-id': props.category.handle, 'data-page': props.page, 'data-sort': props.sortBy, 'data-country': props.countryCode }) },
  }
  return {
    collection: createLoader(mocks)('app/[countryCode]/(main)/collections/[handle]/page.tsx'),
    category: createLoader(mocks)('app/[countryCode]/(main)/categories/[...category]/page.tsx'),
  }
}

test('dynamic collection and category pages generate parameters, metadata, content and closed failures', async () => {
  let x = pageLoader()
  assert.deepEqual(await x.collection.generateStaticParams(), [
    { countryCode: 'co', handle: 'nuevos' }, { countryCode: 'es', handle: 'nuevos' },
  ])
  assert.deepEqual(await x.category.generateStaticParams(), [
    { countryCode: 'co', category: ['ficcion'] }, { countryCode: 'es', category: ['ficcion'] },
  ])
  assert.equal((await x.collection.generateMetadata({ params: Promise.resolve({ handle: 'nuevos' }) })).title, 'Nuevos | Medusa Store')
  const categoryMeta = await x.category.generateMetadata({ params: Promise.resolve({ category: ['ficcion'] }) })
  assert.equal(categoryMeta.title, 'Ficción | Tienda Prueba | Medusa Store')
  assert.equal(categoryMeta.description, 'Narrativa')
  assert.equal(categoryMeta.alternates.canonical, 'ficcion')
  let html = await renderHtml(await x.collection.default({ params: Promise.resolve({ handle: 'nuevos', countryCode: 'co' }), searchParams: Promise.resolve({ page: '2', sortBy: 'price_asc' }) }))
  assert.match(html, /data-kind="collection" data-id="nuevos" data-page="2" data-sort="price_asc" data-country="co"/)
  html = await renderHtml(await x.category.default({ params: Promise.resolve({ category: ['ficcion'], countryCode: 'co' }), searchParams: Promise.resolve({ page: '3', sortBy: 'created_at' }) }))
  assert.match(html, /data-kind="category" data-id="ficcion" data-page="3" data-sort="created_at" data-country="co"/)

  x = pageLoader({ collections: null, categories: null, regions: null })
  assert.deepEqual(await x.collection.generateStaticParams(), [])
  assert.deepEqual(await x.category.generateStaticParams(), [])
  await assert.rejects(x.collection.generateMetadata({ params: Promise.resolve({ handle: 'missing' }) }), /NOT_FOUND/)
  await assert.rejects(x.collection.default({ params: Promise.resolve({ handle: 'missing', countryCode: 'co' }), searchParams: Promise.resolve({}) }), /NOT_FOUND/)
  await assert.rejects(x.category.generateMetadata({ params: Promise.resolve({ category: ['missing'] }) }), /NOT_FOUND/)
  await assert.rejects(x.category.default({ params: Promise.resolve({ category: ['missing'], countryCode: 'co' }), searchParams: Promise.resolve({}) }), /NOT_FOUND/)
  x = pageLoader({ fail: true })
  assert.deepEqual(await x.collection.generateStaticParams(), [])
  assert.deepEqual(await x.category.generateStaticParams(), [])
})

const wishlistSetup = ({ authorized = true, response, error, production = false } = {}) => {
  const calls = [], paths = [], cookieCalls = [], log = []
  const fetch = async (url, options = {}) => {
    calls.push([url, options])
    if (error) throw Object.assign(new Error('request'), { status: error })
    if (response !== undefined) return response
    if (url.endsWith('/ids')) return { saved: ['p1'], interest: [] }
    if (url === '/store/wishlist' && options.method === 'POST') return { interest_count: 7 }
    if (url === '/store/interest-counts') return { counts: { p1: 4 } }
    return { items: [], count: 0, offset: 0, limit: 20 }
  }
  const oldEnv = process.env.NODE_ENV
  process.env.NODE_ENV = production ? 'production' : 'test'
  const data = createLoader({
    '@lib/config': { sdk: { client: { fetch } } },
    './cookies': { getAuthHeaders: async () => authorized ? { authorization: 'Bearer test' } : {} },
    'next/headers': { cookies: async () => ({ set: (...args) => cookieCalls.push(['set', ...args]), delete: (...args) => cookieCalls.push(['delete', ...args]) }) },
    'next/cache': { revalidatePath: path => paths.push(path) },
    './customer': { signInWithGoogle: async (...args) => calls.push(['signin', args]) },
    '@lib/wishlist-config': { WISHLIST_PENDING_COOKIE: 'wishlist-pending', safeReturnTo: value => value?.startsWith('/') ? value : '/', INTEREST_ENABLED: !isSegundazo },
  })('lib/data/wishlist.ts')
  return { data, calls, paths, cookieCalls, log, restore: () => { process.env.NODE_ENV = oldEnv } }
}

test('wishlist data boundary covers sessions, successful mutations, pagination and safe failures', async () => {
  let x = wishlistSetup({ authorized: false })
  try {
    assert.equal(await x.data.getWishlistIds(), null)
    if (isSegundazo) {
      assert.equal(await x.data.getSaved(2), null)
      assert.deepEqual(await x.data.saveBook('p1'), { ok: false, loginRequired: true })
      assert.deepEqual(await x.data.unsaveBook('p1'), { ok: false, loginRequired: true })
    } else {
      assert.equal(await x.data.getWishlist('saved', 2), null)
      assert.deepEqual(await x.data.addToWishlist('p1', 'saved'), { ok: false, loginRequired: true })
      assert.deepEqual(await x.data.removeFromWishlist('p1', 'saved'), { ok: false, loginRequired: true })
      assert.deepEqual(await x.data.setInterestNotify('p1', true), { ok: false, loginRequired: true })
    }
  } finally { x.restore() }

  x = wishlistSetup()
  try {
    assert.deepEqual(await x.data.getWishlistIds(), { saved: ['p1'], interest: [] })
    if (isSegundazo) {
      assert.equal((await x.data.getSaved(3)).count, 0)
      assert.deepEqual(await x.data.saveBook('p1'), { ok: true })
      assert.deepEqual(await x.data.unsaveBook('a/b'), { ok: true })
      assert.deepEqual(x.paths, ['/account/saved', '/account/saved'])
    } else {
      assert.equal((await x.data.getWishlist('interest', 3)).count, 0)
      assert.deepEqual(await x.data.addToWishlist('p1', 'interest', false), { ok: true, interestCount: 7 })
      assert.deepEqual(await x.data.removeFromWishlist('a/b', 'saved'), { ok: true, interestCount: null })
      assert.deepEqual(await x.data.setInterestNotify('p1', false), { ok: true, interestCount: null })
      assert.deepEqual(await x.data.getInterestCounts(['p1', '', 'p1', 'x'.repeat(256)]), { p1: 4 })
      assert.deepEqual(await x.data.getInterestCounts([]), {})
      assert.ok(x.paths.includes('/account/import-interest'))
    }
    assert.ok(x.calls.some(([url]) => String(url).includes('a%2Fb')))
  } finally { x.restore() }

  for (const status of [401, 500]) {
    x = wishlistSetup({ error: status })
    try {
      assert.equal(await x.data.getWishlistIds(), null)
      if (isSegundazo) {
        if (status === 401) assert.equal(await x.data.getSaved(), null)
        else await assert.rejects(x.data.getSaved())
        assert.equal((await x.data.saveBook('p1')).ok, false)
        assert.equal((await x.data.unsaveBook('p1')).ok, false)
      } else {
        if (status === 401) assert.equal(await x.data.getWishlist('saved'), null)
        else await assert.rejects(x.data.getWishlist('saved'))
        assert.equal((await x.data.addToWishlist('p1', 'interest')).ok, false)
        assert.equal((await x.data.removeFromWishlist('p1', 'saved')).ok, false)
        assert.equal((await x.data.setInterestNotify('p1', true)).ok, false)
        assert.deepEqual(await x.data.getInterestCounts(['p1']), {})
      }
    } finally { x.restore() }
  }
})

test('wishlist login stores only valid bounded replay data and always starts Google auth', async () => {
  let x = wishlistSetup({ production: true })
  try {
    const valid = isSegundazo ? { productId: 'p1', returnTo: '/producto/p1' } : { productId: 'p1', type: 'interest', notify: false, returnTo: '/producto/p1' }
    await x.data.startWishlistLogin(valid)
    assert.equal(x.cookieCalls[0][0], 'set')
    assert.equal(x.cookieCalls[0][3].secure, true)
    assert.match(x.cookieCalls[0][2], /"productId":"p1"/)
    await x.data.startWishlistLogin(isSegundazo ? { productId: '' } : { productId: '', type: 'other' })
    assert.equal(x.cookieCalls.at(-1)[0], 'delete')
    assert.equal(x.calls.filter(([name]) => name === 'signin').length, 2)
  } finally { x.restore() }
})

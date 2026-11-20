import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createRequire } from 'node:module'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const { NextRequest } = createRequire(import.meta.url)('next/server')
const h = React.createElement

test('owned utilities format values, classify emptiness and sanitize service failures', async () => {
  const load = createLoader({})
  const { getPercentageDiff } = load('lib/util/get-percentage-diff.ts')
  const empty = load('lib/util/isEmpty.ts')
  const { convertToLocale } = load('lib/util/money.ts')
  const { isSimpleProduct } = load('lib/util/product.ts')
  const { storefrontError } = load('lib/util/storefront-error.ts')
  const medusaError = load('lib/util/medusa-error.ts').default

  assert.equal(getPercentageDiff(100, 75), '25')
  assert.equal(empty.isObject({}), true); assert.equal(empty.isArray([]), true)
  for (const value of [null, undefined, {}, [], '  ']) assert.equal(empty.isEmpty(value), true)
  assert.equal(empty.isEmpty({ id: 1 }), false)
  assert.match(convertToLocale({ amount: 12500, currency_code: 'COP' }), /12.*500/)
  assert.equal(convertToLocale({ amount: 12, currency_code: '' }), '12')
  assert.equal(isSimpleProduct({ options: [{ values: [{ value: 'única' }] }] }), true)
  assert.equal(isSimpleProduct({ options: [{ values: [{}, {}] }] }), false)
  assert.match(storefrontError(new Error('inventory unavailable')), /unidades/)
  assert.equal(storefrontError('private stack and token'), 'No pudimos completar la operación. Inténtalo de nuevo.')

  const original = console.error; console.error = () => {}
  try {
    assert.throws(() => medusaError({ response: { data: { message: 'invalid address' }, status: 422, headers: {} }, config: { url: '/x', baseURL: 'https://api.test' } }), /dirección/)
    assert.throws(() => medusaError({ request: {} }), /conectar/)
    assert.throws(() => medusaError({ message: 'database password' }), /completar/)
  } finally { console.error = original }
})

test('SDK locale wrapper preserves explicit headers and onboarding clears its cookie', async () => {
  const calls = []
  let sdk
  class Medusa {
    constructor() {
      this.client = { fetch: async (...args) => { calls.push(args); return { ok: true } } }
      sdk = this
    }
  }
  const config = createLoader({
    '@medusajs/js-sdk': { __esModule: true, default: Medusa },
    '@lib/util/get-locale-header': { getLocaleHeader: async () => ({ 'x-medusa-locale': 'es' }) },
  })('lib/config.ts')
  await config.sdk.client.fetch('/books', { headers: { authorization: 'token', 'x-medusa-locale': 'en' } })
  assert.equal(sdk, config.sdk)
  assert.equal(calls[0][1].headers.authorization, 'token')
  assert.equal(calls[0][1].headers['x-medusa-locale'], 'en')

  const writes = [], redirects = []
  const onboarding = createLoader({
    'next/headers': { cookies: async () => ({ set: (...args) => writes.push(args) }) },
    'next/navigation': { redirect: value => redirects.push(value) },
  })('lib/data/onboarding.ts')
  await onboarding.resetOnboardingState('order_1')
  assert.deepEqual(writes[0], ['_medusa_onboarding', 'false', { maxAge: -1 }])
  assert.deepEqual(redirects, ['http://localhost:7001/a/orders/order_1'])
})

test('root server surfaces publish safe robots and delegate recovery without raw errors', async () => {
  const robots = createLoader({ '@lib/util/env': { getSiteURL: () => 'https://books.example/' } })('app/robots.ts').default
  const policy = robots()
  assert.equal(policy.sitemap, 'https://books.example/sitemap.xml')
  assert.ok(policy.rules.disallow.includes('/api/'))

  const reset = () => {}
  const RootError = createLoader({
    '@modules/literaria/components/ErrorPage': { __esModule: true, default: props => h('button', { onClick: props.reset, 'data-standalone': props.standalone }, 'Reintentar') },
  })('app/error.tsx').default
  const tree = RootError({ error: new Error('secret'), reset })
  assert.equal(tree.props.standalone, true)
  assert.equal(tree.props.reset, reset)
  assert.equal('error' in tree.props, false)
})

test('catalog search returns allowlisted suggestions and a safe unavailable response', async () => {
  const setup = fail => createLoader({
    '@modules/literaria/lib/data': {
      listAllBooks: async () => { if (fail) throw new Error('catalog secret'); return [{ id: 'b', slug: 's', title: 'Book', author: 'A', publisher: 'P', private: 'no' }] },
      getAllAuthors: async () => [{ slug: 'a', name: 'Author', secret: 'no' }],
      getAllPublishers: async () => [{ slug: 'p', name: 'Publisher', city: 'Bogotá', secret: 'no' }],
    },
  })('app/api/catalog-search/route.ts').GET

  let response = await setup(false)()
  let payload = await response.json()
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, max-age=30')
  assert.deepEqual(payload.books[0], { id: 'b', slug: 's', title: 'Book', author: 'A', publisher: 'P' })
  assert.equal('secret' in payload.authors[0], false)
  response = await setup(true)(); payload = await response.json()
  assert.equal(response.status, 503); assert.deepEqual(payload, { error: 'No se pudieron cargar las sugerencias' })
})

test('frequent-search GET combines public books with ranking and fails safely', async () => {
  const previousFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ searches: [{ term: 'poesía', count: 3 }] }), { status: 200 })
    const GET = createLoader({
      '@lib/util/env': { getSiteURL: () => 'https://books.example', getBaseURL: () => 'https://books.example' },
      'next/headers': { cookies: async () => ({ get: () => undefined }) },
      '@lib/data/products': { listProducts: async () => ({ response: { products: [{ id: 'p' }] } }) },
      '@modules/literaria/lib/book-adapter': { productToBook: product => ({ ...product, title: 'Poesía' }) },
      '@modules/literaria/lib/frequent-searches': {
        catalogSearchTerms: books => books.map(book => book.title),
        eligibleSearch: value => value,
        searchSuggestions: (books, ranked) => ({ terms: [books[0].title, ranked[0]?.term].filter(Boolean), source: 'ranked' }),
      },
    })('app/api/frequent-searches/route.ts').GET
    let response = await GET(); assert.deepEqual(await response.json(), { terms: ['Poesía', 'poesía'], source: 'ranked' })

    globalThis.fetch = async () => { throw new Error('backend offline') }
    response = await GET()
    assert.equal(response.status, 200)
    assert.equal((await response.json()).source, 'ranked')
  } finally { globalThis.fetch = previousFetch }
})

test('frequent-search POST enforces origin and size then persists an eligible vote', async () => {
  const previousFetch = globalThis.fetch
  const writes = []
  try {
    globalThis.fetch = async (_url, options) => new Response(JSON.stringify({ counted: true, body: JSON.parse(options.body) }), { status: 200 })
    const POST = createLoader({
      '@lib/util/env': { getSiteURL: () => 'https://books.example', getBaseURL: () => 'https://www.books.example' },
      'next/headers': { cookies: async () => ({ get: () => undefined }) },
      '@lib/data/products': { listProducts: async () => ({ response: { products: [{ title: 'Poesía' }] } }) },
      '@modules/literaria/lib/book-adapter': { productToBook: product => product },
      '@modules/literaria/lib/frequent-searches': {
        catalogSearchTerms: books => books.map(book => book.title),
        eligibleSearch: (value, terms) => terms.includes(value) ? value : null,
        searchSuggestions: () => ({ terms: [] }),
      },
      'node:crypto': { randomUUID: () => '12345678-1234-1234-1234-123456789abc' },
    })('app/api/frequent-searches/route.ts').POST

    let response = await POST(new NextRequest('https://books.example/api/frequent-searches', { method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ q: 'Poesía' }) }))
    assert.equal(response.status, 403)
    response = await POST(new NextRequest('https://books.example/api/frequent-searches', { method: 'POST', headers: { origin: 'https://books.example', 'content-length': '2048' }, body: '{}' }))
    assert.equal(response.status, 413)
    response = await POST(new NextRequest('https://books.example/api/frequent-searches', { method: 'POST', headers: { origin: 'https://books.example' }, body: JSON.stringify({ q: 'Poesía' }) }))
    const payload = await response.json(); assert.equal(payload.counted, true)
    writes.push(response.cookies.get('_literaria_search_visitor')?.value)
    assert.equal(writes[0], '12345678-1234-1234-1234-123456789abc')
  } finally { globalThis.fetch = previousFetch }
})

test('Google callback sanitizes failures, forwards shared-store state and completes local auth', async () => {
  const request = path => new NextRequest(`https://books.example${path}`)
  const redirects = [], completed = []
  let destination = null
  const load = separate => createLoader({
    '@lib/data/customer': { completeGoogleSignIn: async (...args) => completed.push(args) },
    'next/navigation': { redirect: value => { redirects.push(value); throw new Error(`redirect:${value}`) } },
    '@lib/store-brand': { isSeparateBookstore: separate },
    '@lib/config': { sdk: { client: { fetch: async () => ({ destination }) } } },
    '@lib/data/login-errors': { loginErrorPath: code => `/account?error=${code}` },
  })('app/[countryCode]/auth/google/callback/route.ts').GET

  await assert.rejects(load(false)(request('?error=access_denied'), { params: Promise.resolve({ countryCode: 'co' }) }), /google_cancelled/)
  destination = 'https://other.example/auth/google/callback'
  await assert.rejects(load(false)(request('?code=code&state=state'), { params: Promise.resolve({ countryCode: 'co' }) }), /redirect:https:\/\/other.example/)
  destination = null
  await load(true)(request('?code=local&state=state'), { params: Promise.resolve({ countryCode: 'co' }) })
  assert.deepEqual(completed.at(-1), ['local', 'state', 'co'])
})

test('MercadoPago status validates ids, invalidates an order and hides ownership failures', async () => {
  const tags = [], removed = []
  let fail = false
  const GET = createLoader({
    '@lib/config': { sdk: { client: { fetch: async () => { if (fail) throw new Error('private'); return { status: 'approved', order_id: 'order_1', cart_id: 'cart_1', test_mode: true } } } } },
    '@lib/data/cookies': {
      getAuthHeaders: async () => ({ authorization: 'token' }), getCacheTag: async name => `tag-${name}`,
      getCartId: async () => 'cart_1', removeCartId: async () => removed.push(true),
    },
    'next/cache': { revalidateTag: tag => tags.push(tag) },
  })('app/api/mercadopago/status/route.ts').GET

  let response = await GET(new NextRequest('https://books.example/api/mercadopago/status?session_id=bad'))
  assert.equal(response.status, 400)
  response = await GET(new NextRequest('https://books.example/api/mercadopago/status?session_id=payses_123'))
  assert.equal((await response.json()).order_id, 'order_1')
  assert.deepEqual(tags, ['tag-carts', 'tag-orders', 'tag-customer']); assert.equal(removed.length, 1)
  fail = true
  response = await GET(new NextRequest('https://books.example/api/mercadopago/status?session_id=payses_123'))
  assert.equal(response.status, 403); assert.doesNotMatch((await response.json()).message, /private/)
})

test('product data batches origins when available and sorts a complete catalog', async () => {
  const originCalls = []
  const sortCalls = []
  const sdk = { client: { fetch: async (_path, options) => {
    originCalls.push(options.query.product_id)
    if (options.query.product_id.includes('fail')) throw new Error('offline')
    return { origins: Object.fromEntries(options.query.product_id.map(id => [id, { origin: 'import' }])) }
  } } }
  const products = [{ id: 'b', handle: 'b', created_at: '2026-01-02', public: true }, { id: 'a', handle: 'a', created_at: '2026-01-01', public: true }]
  const module = createLoader({
    '@lib/config': { sdk },
    './catalog-client.mjs': { fetchCatalogBatch: async () => ({ products, count: products.length }) },
    '@lib/util/sort-products': { sortProducts: (rows, sortBy) => { sortCalls.push(sortBy); return rows } },
    '@modules/literaria/lib/book-adapter': { isPublicCatalogProduct: product => product.public },
    './cookies': { getAuthHeaders: async () => ({ authorization: 'token' }) },
    './regions': { getRegion: async () => ({ id: 'reg' }), retrieveRegion: async () => ({ id: 'reg' }) },
  })('lib/data/products.ts')

  if (module.listBookOrigins) {
    const ids = [...Array.from({ length: 101 }, (_, index) => `p${index}`), 'p0', 'fail']
    const origins = await module.listBookOrigins(ids)
    assert.equal(originCalls.length, 2)
    assert.equal(origins.p0.origin, 'import')
    assert.equal('fail' in origins, false)
  }
  const result = await module.listProductsWithSort({ page: 1, countryCode: 'co', sortBy: 'price_asc', queryParams: { limit: 1 } })
  assert.equal(result.response.count, 2)
  assert.equal(result.response.products.length, 1)
  assert.deepEqual(sortCalls, ['price_asc'])
})
test('MercadoPago return rejects an invalid reference and redirects a confirmed order', async () => {
  const previousFetch = globalThis.fetch
  const previousWindow = globalThis.window
  const replacements = [], messages = []
  globalThis.window = { location: { replace: value => replacements.push(value) } }
  try {
    const setup = session => {
      let effect
      const Page = createLoader({
        react: { ...React, useState: initial => [initial, value => messages.push(value)], useEffect: callback => { effect = callback } },
        'next/navigation': { useSearchParams: () => new URLSearchParams({ session_id: session }), useRouter: () => ({}) },
        'next/link': { __esModule: true, default: ({ href, children }) => h('a', { href }, children) },
      })('app/[countryCode]/(checkout)/checkout/mercadopago/page.tsx').default
      Page()
      return effect
    }

    let effect = setup('invalid')
    assert.equal(effect(), undefined)
    assert.ok(messages.includes('No encontramos la referencia de tu pago.'))

    globalThis.fetch = async () => ({ ok: true, json: async () => ({ order_id: 'order_123', status: 'approved' }) })
    effect = setup('payses_123')
    const cleanup = effect()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(replacements, ['/order/order_123/confirmed'])
    cleanup()
  } finally {
    globalThis.fetch = previousFetch
    globalThis.window = previousWindow
  }
})
test('account server boundaries render login slots and degrade private overview reads safely', async () => {
  const LoginTemplate = props => h('section', { 'data-checkout': props.checkout, 'data-error': String(props.error ?? '') })
  const loginLoader = createLoader({
    '@modules/account/templates/login-template': { __esModule: true, default: LoginTemplate },
  })
  const LoginDefault = loginLoader('app/[countryCode]/(main)/account/@login/default.tsx').default
  let html = await renderHtml(LoginDefault())
  assert.match(html, /data-checkout="false"/)

  const Login = loginLoader('app/[countryCode]/(main)/account/@login/page.tsx').default
  html = await renderHtml(await Login({ searchParams: Promise.resolve({ next: 'checkout', error: 'expired' }) }))
  assert.match(html, /data-checkout="true"/); assert.match(html, /data-error="expired"/)

  let failCustomer = false, failOrders = false, failAddresses = false
  const Overview = createLoader({
    '@lib/store-brand': { storeName: 'Books' },
    '@lib/data/customer': {
      retrieveCustomer: async () => { if (failCustomer) throw new Error('expired'); return { id: 'cus' } },
      listCustomerAddresses: async () => { if (failAddresses) throw new Error('offline'); return [{ id: 'addr' }] },
    },
    '@lib/data/orders': { listOrders: async () => { if (failOrders) throw new Error('offline'); return [{ id: 'order' }] } },
    '@modules/literaria/templates/account/AccountOverview': { AccountOverview: props => h('main', { 'data-customer': props.customer.id, 'data-orders': props.orders.length, 'data-addresses': props.addressCount }) },
  })('app/[countryCode]/(main)/account/@dashboard/page.tsx').default

  html = await renderHtml(await Overview())
  assert.match(html, /data-customer="cus"/); assert.match(html, /data-orders="1"/); assert.match(html, /data-addresses="1"/)
  failOrders = true; failAddresses = true
  html = await renderHtml(await Overview())
  assert.match(html, /data-orders="0"/); assert.match(html, /data-addresses="0"/)
  failCustomer = true
  assert.equal(await Overview(), null)
})




import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createRequire } from 'node:module'

const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const { NextRequest } = createRequire(import.meta.url)('next/server')

test('SDK configuration covers explicit backend, development debug and locale failures', async () => {
  const previous = { ...process.env }
  const calls = []
  try {
    process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL = 'https://backend.test'
    process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY = 'pk_test'
    process.env.NODE_ENV = 'development'
    class Medusa {
      constructor(options) { calls.push(['constructor', options]); this.client = { fetch: async (...args) => { calls.push(['fetch', ...args]); return 'ok' } } }
    }
    const config = createLoader({
      '@medusajs/js-sdk': { __esModule: true, default: Medusa },
      '@lib/util/get-locale-header': { getLocaleHeader: async () => { throw new Error('cookies unavailable') } },
    })('lib/config.ts')
    assert.equal(await config.sdk.client.fetch('/x'), 'ok')
    assert.deepEqual(calls[0][1], { baseUrl: 'https://backend.test', debug: true, publishableKey: 'pk_test' })
    assert.deepEqual(calls[1][2].headers, {})
  } finally { process.env = previous }
})

function frequentSetup({ eligible = value => value, cookie, backendOk = true, products = [{ title: 'Libro' }] } = {}) {
  const writes = []
  const mod = createLoader({
    '@lib/util/env': { getSiteURL: () => 'https://books.test', getBaseURL: () => 'https://www.books.test' },
    'next/headers': { cookies: async () => ({ get: () => cookie ? { value: cookie } : undefined }) },
    '@lib/data/products': { listProducts: async () => ({ response: { products } }) },
    '@modules/literaria/lib/book-adapter': { productToBook: value => value },
    '@modules/literaria/lib/frequent-searches': {
      catalogSearchTerms: books => books.map(value => value.title), eligibleSearch: eligible,
      searchSuggestions: (books, ranked) => ({ terms: [...books.map(value => value.title), ...ranked.map(value => value.term)], source: 'ranked' }),
    },
    'node:crypto': { randomUUID: () => 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' },
  })('app/api/frequent-searches/route.ts')
  const fetch = async (_url, options) => {
    writes.push(options)
    return new Response(JSON.stringify(options?.method === 'POST' ? { counted: true } : { searches: [{ term: 'Poesía' }] }), { status: backendOk ? 200 : 503 })
  }
  return { mod, fetch, writes }
}

test('frequent search covers safe reads, invalid payloads, retained visitors and backend refusal', async () => {
  const previousFetch = globalThis.fetch
  try {
    let state = frequentSetup({ backendOk: false })
    globalThis.fetch = state.fetch
    let response = await state.mod.GET()
    assert.deepEqual(await response.json(), { terms: ['Libro'], source: 'ranked' })

    state = frequentSetup({ eligible: () => null })
    globalThis.fetch = state.fetch
    response = await state.mod.POST(new NextRequest('https://books.test/api/frequent-searches', { method: 'POST', headers: { origin: 'https://www.books.test' }, body: JSON.stringify({ q: 'x' }) }))
    assert.deepEqual(await response.json(), { counted: false })

    response = await state.mod.POST(new NextRequest('https://books.test/api/frequent-searches', { method: 'POST', headers: { origin: 'https://books.test' }, body: '{bad' }))
    assert.equal(response.status, 503)
    const large = JSON.stringify({ q: 'x'.repeat(1030) })
    response = await state.mod.POST(new NextRequest('https://books.test/api/frequent-searches', { method: 'POST', headers: { origin: 'https://books.test' }, body: large }))
    assert.equal(response.status, 413)

    const visitor = '12345678-1234-1234-1234-123456789abc'
    state = frequentSetup({ cookie: visitor, backendOk: false })
    globalThis.fetch = state.fetch
    response = await state.mod.POST(new NextRequest('https://books.test/api/frequent-searches', { method: 'POST', headers: { origin: 'https://books.test' }, body: JSON.stringify({ q: 'Libro' }) }))
    assert.equal(response.status, 503)
    assert.equal(JSON.parse(state.writes[0].body).visitor, visitor)
  } finally { globalThis.fetch = previousFetch }
})

test('delivery covers exact stock, exhausted, domestic and mixed backorder quantities', () => {
  const { bookDelivery } = createLoader()('modules/literaria/lib/delivery.ts')
  assert.equal(bookDelivery({ stock: 1 }).inStock, true)
  assert.match(bookDelivery({ stock: 0, allowBackorder: false }).label, /Agotado/)
  let value = bookDelivery({ stock: 0, allowBackorder: true, supplyOrigin: 'domestic', leadDays: 0 }, 2)
  assert.equal(value.label, 'Bajo pedido')
  assert.match(value.detail, /confirmar/)
  assert.doesNotMatch(value.detail, /ejemplar/)
  value = bookDelivery({ stock: 1, allowBackorder: true, supplyOrigin: 'import', leadDays: 4 }, 3)
  assert.match(value.detail, /4 días/)
  assert.match(value.detail, /2 ejemplar/)
})

test('import price reference rejects every incomplete boundary and renders an exact valid reference', () => {
  const Component = createLoader()('modules/literaria/components/ImportPriceReference.tsx').default
  const ref = { currency: 'EUR', amount: 12, cop_per_unit: 4500.25, rate_date: '2026-11-21' }
  const base = { supplyOrigin: 'import', stock: 0, allowBackorder: true, originalPriceReference: ref }
  const invalid = [
    { supplyOrigin: 'local' }, { stock: 1 }, { allowBackorder: false }, { originalPriceReference: null },
    { originalPriceReference: { ...ref, currency: 'USD' } }, { originalPriceReference: { ...ref, amount: 0 } },
    { originalPriceReference: { ...ref, amount: Number.NaN } }, { originalPriceReference: { ...ref, cop_per_unit: 0 } },
    { originalPriceReference: { ...ref, rate_date: '21-11-2026' } },
  ]
  for (const change of invalid) assert.equal(Component({ book: { ...base, ...change } }), null)
  const tree = Component({ book: base })
  assert.equal(React.isValidElement(tree), true)
  assert.equal(tree.props['data-testid'], 'import-price-reference')
})


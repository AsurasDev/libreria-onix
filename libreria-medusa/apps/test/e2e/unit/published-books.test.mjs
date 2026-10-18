// Unit test of the E2E catalog helper against a mocked store API (no network, no browser).
// Run: node --test apps/test/e2e/unit/*.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const file = new URL('../lib/published-books.ts', import.meta.url)
const exports = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports, require, URLSearchParams })
const { fetchPublishedBooks, isPublicBook, PAGE_SIZE } = exports

const book = (i, { status = 'ready', amount = 5000, currency = 'cop' } = {}) => ({
  title: `Libro ${i}`, handle: `h${i}`, metadata: { catalog_sync_status: status },
  variants: [{ calculated_price: { calculated_amount: amount, currency_code: currency } }],
})

function api(catalog, { regions = [{ id: 'reg_co', currency_code: 'cop' }, { id: 'reg_eu', currency_code: 'eur' }] } = {}) {
  const calls = []
  const fetchFn = async (url, init) => {
    calls.push({ url, headers: init?.headers })
    const u = new URL(url)
    if (u.pathname === '/store/regions') return { ok: true, status: 200, json: async () => ({ regions }) }
    assert.equal(u.pathname, '/store/products')
    const limit = Number(u.searchParams.get('limit')), offset = Number(u.searchParams.get('offset'))
    return { ok: true, status: 200, json: async () => ({ products: catalog.slice(offset, offset + limit), count: catalog.length }) }
  }
  return { fetchFn, calls }
}

test('applies the storefront predicate: ready AND a positive COP price', () => {
  assert.equal(isPublicBook(book(1)), true)
  assert.equal(isPublicBook(book(2, { status: 'pending' })), false)
  assert.equal(isPublicBook(book(3, { amount: 0 })), false)
  assert.equal(isPublicBook(book(4, { amount: -5 })), false)
  assert.equal(isPublicBook(book(5, { currency: 'eur' })), false)
  assert.equal(isPublicBook(book(6, { amount: 'abc' })), false)
  assert.equal(isPublicBook(book(7, { currency: 'COP' })), true)
  assert.equal(isPublicBook({ ...book(8), variants: [] }), false)
  assert.equal(isPublicBook({ ...book(9), variants: undefined }), false)
  assert.equal(isPublicBook({ title: 'x', handle: 'x' }), false)
  const mixed = { ...book(10, { amount: 0 }), variants: [book(10, { amount: 0 }).variants[0], book(10).variants[0]] }
  assert.equal(isPublicBook(mixed), true, 'any valid COP variant is enough, as in the storefront')
})

test('queries the Colombian region with variant prices and the publishable key', async () => {
  const { fetchFn, calls } = api([book(1)])
  await fetchPublishedBooks({ fetchFn, backendUrl: 'http://backend', publishableKey: 'pk_test' })
  const products = calls.find((c) => c.url.includes('/store/products'))
  assert.match(products.url, /region_id=reg_co/)
  assert.match(decodeURIComponent(products.url), /\*variants\.calculated_price/)
  assert.ok(calls.every((c) => c.headers['x-publishable-api-key'] === 'pk_test'))
})

test('paginates the whole catalog and filters out non-public books on every page', async () => {
  const catalog = Array.from({ length: 2 * PAGE_SIZE + 37 }, (_, i) =>
    i % 10 === 0 ? book(i, { amount: 0 }) : i % 7 === 0 ? book(i, { status: 'draft' }) : book(i))
  const { fetchFn, calls } = api(catalog)
  const result = await fetchPublishedBooks({ fetchFn, backendUrl: 'http://backend', publishableKey: 'k' })
  assert.equal(calls.filter((c) => c.url.includes('/store/products')).length, 3)
  assert.deepEqual(Array.from(result, (b) => b.handle),catalog.filter((b) => isPublicBook(b)).map((b) => b.handle))
  assert.ok(result.some((b) => Number(b.handle.slice(1)) >= 2 * PAGE_SIZE), 'books beyond the first 100/200 are included')
})

test('stops after an exact-multiple last page and fails clearly without a COP region or on API errors', async () => {
  const { fetchFn, calls } = api(Array.from({ length: PAGE_SIZE }, (_, i) => book(i)))
  assert.equal((await fetchPublishedBooks({ fetchFn, backendUrl: 'http://b', publishableKey: '' })).length, PAGE_SIZE)
  assert.equal(calls.filter((c) => c.url.includes('/store/products')).length, 1)
  await assert.rejects(fetchPublishedBooks({ fetchFn: api([], { regions: [{ id: 'r', currency_code: 'eur' }] }).fetchFn, backendUrl: 'http://b', publishableKey: '' }), /COP/)
  await assert.rejects(fetchPublishedBooks({ fetchFn: async () => ({ ok: false, status: 500, json: async () => ({}) }), backendUrl: 'http://b', publishableKey: '' }), /500/)
})

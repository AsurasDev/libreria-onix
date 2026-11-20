const coverageFile = new URL('../../src/lib/data/products.ts', import.meta.url).pathname
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { fetchCatalogBatch } from '../../src/lib/data/catalog-client.mjs'
function setup(auth = {}, suppliedItems) {
  const calls = []
  const concurrency = {active: 0, peak: 0}
  const items = suppliedItems ?? Array.from({ length: 1297 }, (_, i) => ({ id: `book_${i}`, ready: i !== 501 }))
  const dependencies = {
    './catalog-client.mjs': { fetchCatalogBatch },
    '@lib/config': { sdk: { client: { fetch: async (_url, options) => { calls.push(options); concurrency.active++; concurrency.peak = Math.max(concurrency.peak, concurrency.active); await Promise.resolve(); concurrency.active--; const {query} = options; return { products: items.slice(query.offset, query.offset + query.limit), count: items.length } } } } },
    '@lib/util/sort-products': {},
    '@modules/literaria/lib/book-adapter': { isPublicCatalogProduct: p => p.ready },
    './cookies': { getAuthHeaders: async () => auth },
    './regions': { getRegion: async () => ({id:'co'}) },
  }
  const exports = {}
  const js = ts.transpileModule(fs.readFileSync(new URL('../../src/lib/data/products.ts', import.meta.url), 'utf8'), {fileName: coverageFile, compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  vm.runInNewContext(js,{exports,require:name=>{assert(name in dependencies, name);return dependencies[name]}}, { filename: coverageFile })
  exports.listProducts.calls = calls
  exports.listProducts.concurrency = concurrency
  return exports.listProducts
}
test('full catalog includes books after 200 while excluding incomplete records',async()=>{
  const result=await setup()({countryCode:'co',fetchAll:true,queryParams:{limit:200}})
  assert.equal(result.response.products.length,1296)
  assert.equal(result.response.products.at(-1).id,'book_1296')
  assert(!result.response.products.some(x=>x.id==='book_501'))
  assert.equal(result.nextPage,null)
})
test('normal product pagination keeps its requested size and next page',async()=>{
  const result=await setup()({countryCode:'co',pageParam:2,queryParams:{limit:200}})
  assert.equal(result.response.products.length,200)
  assert.equal(result.response.products[0].id,'book_200')
  assert.equal(result.nextPage,3)
})

test('anonymous catalog uses a short shared cache while customer prices stay uncached', async () => {
  const anonymous = setup()
  await anonymous({countryCode:'co'})
  assert(anonymous.calls.every(call => call.cache === 'force-cache' && call.next.revalidate === 30))
  const customer = setup({authorization:'Bearer test-customer'})
  await customer({countryCode:'co'})
  assert(customer.calls.every(call => call.cache === 'no-store' && !call.next))
})

test('cold catalog loads overlap at most three requests and preserve page order', async () => {
  const list = setup()
  const result = await list({countryCode:'co', fetchAll:true})
  assert.equal(list.concurrency.peak, 3)
  assert.equal(list.calls.length, 13)
  assert.equal(new Set(result.response.products.map(p => p.id)).size, 1296)
  assert.deepEqual(Array.from(result.response.products, p => Number(p.id.slice(5))),
    Array.from({length:1297}, (_, i) => i).filter(i => i !== 501))
})

test('sitemap explicitly ignores signed-in pricing context', async () => {
 const list = setup({authorization:'Bearer test-customer'})
 await list({countryCode:'co',anonymous:true})
 assert(list.calls.every(call => !call.headers.authorization && call.cache === 'force-cache'))
})

test('offset scans use creation time instead of mutable inventory update order', async () => {
 const list = setup()
 await list({countryCode:'co',fetchAll:true})
 assert(list.calls.every(call => call.query.order === 'created_at'))
})

test('products created in the same millisecond use their stable handle as a tiebreaker', async () => {
  const createdAt = '2026-01-01T00:00:00.000Z'
  const list = setup({}, [
    { id: 'random-3', handle: '9797553066508', created_at: createdAt, ready: true },
    { id: 'random-0', handle: '9780000000002', created_at: '2025-01-01T00:00:00.000Z', ready: true },
    { id: 'random-1', handle: '9794873489222', created_at: createdAt, ready: true },
    { id: 'random-2', handle: '9794436873628', created_at: createdAt, ready: true },
  ])
  const result = await list({countryCode:'co', fetchAll:true})
  assert.deepEqual(Array.from(result.response.products, product => product.handle), [
    '9780000000002', '9794436873628', '9794873489222', '9797553066508',
  ])

  const descending = await list({countryCode:'co', fetchAll:true, queryParams:{order:'-created_at'}})
  assert.deepEqual(Array.from(descending.response.products, product => product.handle), [
    '9794436873628', '9794873489222', '9797553066508', '9780000000002',
  ])
})

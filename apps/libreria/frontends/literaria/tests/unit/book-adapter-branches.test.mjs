import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

const { productToBook, bookOriginFromProduct, isPublicCatalogProduct } = createLoader()('modules/literaria/lib/book-adapter.ts')
const priced = (over = {}) => ({ id: 'variant', sku: '9780306406157', inventory_quantity: 0, allow_backorder: false,
  metadata: {}, calculated_price: { calculated_amount: 22000, original_amount: 22000, currency_code: 'COP' }, ...over })

test('reported origins accept only backend-owned values and stages', () => {
  assert.deepEqual(bookOriginFromProduct({}), { origin: null, importStage: null, interestAllowed: false })
  assert.deepEqual(bookOriginFromProduct({ book_origin: 'invalid' }), { origin: null, importStage: null, interestAllowed: false })
  assert.deepEqual(bookOriginFromProduct({ book_origin: { origin: 'other', stage: 'other', interest: 1 } }),
    { origin: null, importStage: null, interestAllowed: false })
  assert.deepEqual(bookOriginFromProduct({ book_origin: { origin: 'local', stage: 'evaluacion', interest: true } }),
    { origin: 'local', importStage: 'evaluacion', interestAllowed: true })
  assert.deepEqual(bookOriginFromProduct({ book_origin: { origin: 'import', stage: 'camino', interest: false } }),
    { origin: 'import', importStage: 'camino', interestAllowed: false })
})

test('visibility and conversion reject unapproved or unpriced products', () => {
  assert.equal(isPublicCatalogProduct({ id: 'empty' }), false)
  assert.equal(isPublicCatalogProduct({ id: 'pending', metadata: { catalog_sync_status: 'pending' }, variants: [priced()] }), false)
  assert.equal(isPublicCatalogProduct({ id: 'bad', metadata: { catalog_sync_status: 'ready' }, variants: [
    priced({ calculated_price: undefined }), priced({ calculated_price: { calculated_amount: Infinity, currency_code: 'cop' } }),
    priced({ calculated_price: { calculated_amount: 10, currency_code: 'eur' } }),
  ] }), false)
  assert.throws(() => productToBook({ id: 'pending', metadata: {}, variants: [priced()] }), /not ready/)
  assert.throws(() => productToBook({ id: 'bad', metadata: { catalog_sync_status: 'ready' }, variants: [] }), /no valid COP/)
})

test('sparse bibliographic products use bounded empty defaults and the last-resort priced variant', () => {
  const book = productToBook({ id: 'sparse', handle: 'legacy', title: null, subtitle: null, description: null,
    weight: null, thumbnail: null, metadata: { catalog_sync_status: 'ready', year: 'bad', pages: Infinity,
      subjects: 'not-array', sales_territory: null, erpnext_supply_origin: 'other' }, variants: [priced()] })
  assert.equal(book.title, '')
  assert.equal(book.subtitle, undefined)
  assert.equal(book.description, undefined)
  assert.equal(book.variantId, 'variant')
  assert.equal(book.author, '')
  assert.equal(book.year, 0)
  assert.equal(book.pages, 0)
  assert.equal(book.lang, 'Español')
  assert.equal(book.weight, 0)
  assert.deepEqual(book.subjects, [])
  assert.deepEqual(book.territories, [])
  assert.deepEqual(book.imageUrls, [])
  assert.equal(book.coverUrl, undefined)
  assert.equal(book.supplyOrigin, 'unknown')
  assert.equal(book.oldPrice, undefined)
})

test('complete products expose local, stocked supplier and backorder alternatives without inventing metadata', () => {
  const local = priced({ id: 'local', metadata: { supply_type: 'local' }, inventory_quantity: 3,
    calculated_price: { calculated_amount: 18000, original_amount: 25000, currency_code: 'cop' } })
  const stocked = priced({ id: 'stocked', inventory_quantity: 2, allow_backorder: false })
  const backorder = priced({ id: 'backorder', inventory_quantity: -2, allow_backorder: true })
  const metadata = { catalog_sync_status: 'ready', author: 'Ana', publisher: 'Editorial', year: '2026', country: 'CO',
    pages: '120', genre: 'Ficción', collection_slug: 'ficcion', isbn: '', format: 'BC', lang: 'Español', height: '20', width: 13,
    weight: '350', color: '#fff', fg: '#000', subjects: ['uno', 2, 'dos'], sales_territory: ['CO', null],
    edition_statement: 'Primera', audience: 'Adulto', condition_description: 2, erpnext_lead_days: '9',
    erpnext_supply_origin: 'domestic', erpnext_original_price_reference: { amount: 5, currency: 'EUR' } }
  const product = { id: 'complete', title: 'Libro', subtitle: 'Sub', description: 'Descripción', handle: 'libro', metadata,
    images: [{ url: 'one.jpg' }], thumbnail: 'cover.jpg', variants: [stocked, backorder, local],
    book_origin: { origin: 'import', stage: 'local', interest: true } }
  const book = productToBook(product)
  assert.equal(book.variantId, 'local')
  assert.equal(book.oldPrice, 25000)
  assert.equal(book.supplyType, 'local')
  assert.equal(book.allowBackorder, false)
  assert.equal(book.supplyOptions.find(x => x.variantId === 'stocked').supplyOrigin, 'domestic')
  assert.equal(book.supplyOptions.find(x => x.variantId === 'backorder').allowBackorder, true)
  assert.equal(book.supplyOptions.find(x => x.variantId === 'local').originalPriceReference, undefined)
  assert.deepEqual(book.subjects, ['uno', 'dos'])
  assert.deepEqual(book.territories, ['CO'])
  assert.deepEqual(book.imageUrls, ['one.jpg'])
  assert.equal(book.conditionDescription, '')
})

test('stocked suppliers outrank unavailable alternatives and import origins remain explicit', () => {
  const unavailable = priced({ id: 'none' })
  const stocked = priced({ id: 'stock', inventory_quantity: 1 })
  const book = productToBook({ id: 'supplier', title: 'Libro', metadata: { catalog_sync_status: 'ready',
    erpnext_supply_origin: 'import' }, variants: [unavailable, stocked] })
  assert.equal(book.variantId, 'stock')
  assert.equal(book.allowBackorder, false)
  assert.equal(book.supplyOrigin, 'import')
})

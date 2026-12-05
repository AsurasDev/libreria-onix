import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

const { productToBook, bookOriginFromProduct, isPublicCatalogProduct } = createLoader()('modules/literaria/lib/book-adapter.ts')
const priced = (over = {}) => ({
  id: 'variant', sku: '9780306406157', inventory_quantity: 0, allow_backorder: false, metadata: {},
  calculated_price: { calculated_amount: 22000, original_amount: 22000, currency_code: 'COP' }, ...over,
})

test('Filosófica accepts only backend-owned origins and public COP books', () => {
  assert.deepEqual(bookOriginFromProduct({}), { origin: null, importStage: null, interestAllowed: false })
  assert.deepEqual(bookOriginFromProduct({ book_origin: { origin: 'other', stage: 'other', interest: 1 } }), { origin: null, importStage: null, interestAllowed: false })
  assert.deepEqual(bookOriginFromProduct({ book_origin: { origin: 'local', stage: 'evaluacion', interest: true } }), { origin: 'local', importStage: 'evaluacion', interestAllowed: true })
  assert.equal(isPublicCatalogProduct({ id: 'empty' }), false)
  assert.equal(isPublicCatalogProduct({ id: 'pending', metadata: { catalog_sync_status: 'pending' }, variants: [priced()] }), false)
  assert.equal(isPublicCatalogProduct({ id: 'bad', metadata: { catalog_sync_status: 'ready' }, variants: [
    priced({ calculated_price: undefined }), priced({ calculated_price: { calculated_amount: Infinity, currency_code: 'cop' } }),
    priced({ calculated_price: { calculated_amount: 10, currency_code: 'eur' } }),
  ] }), false)
  assert.throws(() => productToBook({ id: 'pending', metadata: {}, variants: [priced()] }), /not ready/)
  assert.throws(() => productToBook({ id: 'bad', metadata: { catalog_sync_status: 'ready' }, variants: [] }), /no valid COP/)
})

test('Filosófica maps sparse bibliography without invented values', () => {
  const book = productToBook({ id: 'sparse', handle: 'legacy', title: null, subtitle: null, description: null,
    weight: null, thumbnail: null, metadata: { catalog_sync_status: 'ready', year: 'bad', pages: Infinity,
      subjects: 'not-array', sales_territory: null, erpnext_supply_origin: 'other' }, variants: [priced()] })
  assert.equal(book.title, '')
  assert.equal(book.subtitle, undefined)
  assert.equal(book.description, undefined)
  assert.equal(book.variantId, 'variant')
  assert.equal(book.year, 0)
  assert.equal(book.pages, 0)
  assert.equal(book.weight, 0)
  assert.deepEqual(book.subjects, [])
  assert.deepEqual(book.territories, [])
  assert.deepEqual(book.imageUrls, [])
  assert.equal(book.coverUrl, undefined)
  assert.equal(book.supplyOrigin, 'unknown')
})

test('Filosófica selects the first available canonical variant and maps complete metadata', () => {
  const stocked = priced({ id: 'stocked', inventory_quantity: 2 })
  const backorder = priced({ id: 'backorder', inventory_quantity: -2, allow_backorder: true })
  const local = priced({ id: 'local', metadata: { supply_type: 'local' }, inventory_quantity: 3,
    calculated_price: { calculated_amount: 18000, original_amount: 25000, currency_code: 'cop' } })
  const book = productToBook({
    id: 'complete', title: 'Libro', subtitle: 'Sub', description: 'Descripción', handle: 'libro', thumbnail: 'cover.jpg',
    metadata: { catalog_sync_status: 'ready', author: 'Ana', publisher: 'Editorial', year: '2026', pages: '120',
      subjects: ['uno', 2, 'dos'], sales_territory: ['CO', null], condition_description: 2,
      erpnext_supply_origin: 'domestic', erpnext_original_price_reference: { amount: 5, currency: 'EUR' } },
    images: [{ url: 'one.jpg' }], variants: [stocked, backorder, local],
    book_origin: { origin: 'import', stage: 'local', interest: true },
  })
  assert.equal(book.variantId, 'stocked')
  assert.equal(book.stock, 2)
  assert.equal(book.allowBackorder, false)
  assert.equal(book.supplyOrigin, 'domestic')
  assert.deepEqual(book.subjects, ['uno', 'dos'])
  assert.deepEqual(book.territories, ['CO'])
  assert.deepEqual(book.imageUrls, ['one.jpg'])
  assert.equal(book.conditionDescription, '')

  const unavailable = productToBook({ id: 'supplier', title: 'Libro', metadata: { catalog_sync_status: 'ready', erpnext_supply_origin: 'import' }, variants: [priced({ id: 'none' }), priced({ id: 'stock', inventory_quantity: 1 })] })
  assert.equal(unavailable.variantId, 'none')
  assert.equal(unavailable.stock, 0)
  assert.equal(unavailable.supplyOrigin, 'import')
})

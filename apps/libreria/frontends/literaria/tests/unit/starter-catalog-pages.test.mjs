import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const uiMocks = {
  '@modules/common/components/interactive-link': { __esModule: true, default: ({ href, children }) => h('a', { href }, children) },
  '@modules/common/components/localized-client-link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
  '@modules/skeletons/templates/skeleton-product-grid': { __esModule: true, default: ({ numberOfProducts }) => h('i', null, `skeleton-${numberOfProducts}`) },
  '@modules/store/components/refinement-list': { __esModule: true, default: ({ sortBy }) => h('nav', { 'data-sort': sortBy }) },
  '@modules/store/templates/paginated-products': { __esModule: true, default: props => h('main', { 'data-page': props.page, 'data-category': props.categoryId, 'data-country': props.countryCode }) },
}

test('category template validates inputs, walks parent hierarchy and wires children and pagination', async () => {
  const notFound = () => { throw new Error('NOT_FOUND') }
  const Category = createLoader({ ...uiMocks, 'next/navigation': { notFound } })('modules/categories/templates/index.tsx').default
  const root = { id: 'root', handle: 'raiz', name: 'Raíz' }
  const parent = { id: 'parent', handle: 'padre', name: 'Padre', parent_category: root }
  const category = { id: 'cat', handle: 'hija', name: 'Hija', description: 'Descripción', parent_category: parent, products: [1, 2], category_children: [{ id: 'child', handle: 'nieta', name: 'Nieta' }] }
  const html = await renderHtml(h(Category, { category, sortBy: 'price_asc', page: '3', countryCode: 'co' }))
  assert.match(html, /href="\/categories\/padre"/)
  assert.match(html, /href="\/categories\/raiz"/)
  assert.match(html, /href="\/categories\/nieta"/)
  assert.match(html, /Descripción/)
  assert.match(html, /data-sort="price_asc"/)
  assert.match(html, /data-page="3" data-category="cat" data-country="co"/)
  const minimal = await renderHtml(h(Category, { category: { id: 'x', name: 'Vacía' }, countryCode: 'co' }))
  assert.match(minimal, /data-sort="created_at"/)
  assert.doesNotMatch(minimal, /Descripción|\/categories\//)
  assert.throws(() => Category({ category: null, countryCode: 'co' }), /NOT_FOUND/)
  assert.throws(() => Category({ category, countryCode: '' }), /NOT_FOUND/)
})

const pageSetup = ({ region = { id: 'reg' }, count = 25 } = {}) => {
  const calls = []
  const products = [{ id: 'p1' }, { id: 'p2' }]
  const Page = createLoader({
    '@lib/data/products': { listProductsWithSort: async input => { calls.push(input); return { response: { products, count } } } },
    '@lib/data/regions': { getRegion: async code => { calls.push(['region', code]); return region } },
    '@modules/products/components/product-preview': { __esModule: true, default: ({ product, region: value }) => h('article', { 'data-product': product.id, 'data-region': value.id }) },
    '@modules/store/components/pagination': { Pagination: ({ page, totalPages }) => h('footer', { 'data-page': page, 'data-pages': totalPages }) },
  })('modules/store/templates/paginated-products.tsx').default
  return { Page, calls }
}

test('paginated products builds every supported query and handles region and page boundaries', async () => {
  let x = pageSetup()
  let tree = await x.Page({ page: 2, countryCode: 'co', collectionId: 'col', categoryId: 'cat', productsIds: ['p1'], sortBy: 'created_at' })
  let html = await renderHtml(tree)
  assert.match(html, /data-product="p1"/)
  assert.match(html, /data-pages="3"/)
  assert.deepEqual(x.calls[1].queryParams, { limit: 12, collection_id: ['col'], category_id: ['cat'], id: ['p1'], order: 'created_at' })
  x = pageSetup({ count: 12 })
  tree = await x.Page({ page: 1, countryCode: 'co', sortBy: 'price_asc' })
  html = await renderHtml(tree)
  assert.doesNotMatch(html, /data-pages=/)
  assert.deepEqual(x.calls[1].queryParams, { limit: 12 })
  x = pageSetup({ region: null })
  assert.equal(await x.Page({ page: 1, countryCode: 'co' }), null)
  assert.equal(x.calls.length, 1)
})

test('product price selects cheapest and id/sku variants and rejects missing product data', () => {
  const price = createLoader({
    './money': { convertToLocale: ({ amount, currency_code }) => `${currency_code}:${amount}` },
    './get-percentage-diff': { getPercentageDiff: (original, calculated) => original - calculated },
  })('lib/util/get-product-price.ts')
  assert.equal(price.getPricesForVariant(undefined), null)
  assert.equal(price.getPricesForVariant({ calculated_price: { calculated_amount: 0 } }), null)
  const variant = (id, sku, amount) => ({ id, sku, calculated_price: { calculated_amount: amount, original_amount: amount + 500, currency_code: 'cop', calculated_price: { price_list_type: 'sale' } } })
  const product = { id: 'prod', variants: [variant('expensive', 'sku-a', 3000), variant('cheap', 'sku-b', 1000)] }
  let result = price.getProductPrice({ product, variantId: 'expensive' })
  assert.equal(result.cheapestPrice.calculated_price_number, 1000)
  assert.equal(result.variantPrice.calculated_price, 'cop:3000')
  assert.equal(result.variantPrice.percentage_diff, 500)
  result = price.getProductPrice({ product, variantId: 'sku-b' })
  assert.equal(result.variantPrice.calculated_price_number, 1000)
  assert.equal(price.getProductPrice({ product, variantId: 'missing' }).variantPrice, null)
  assert.equal(price.getProductPrice({ product: { id: 'empty', variants: [] } }).cheapestPrice, null)
  assert.throws(() => price.getProductPrice({ product: null }), /No se encontró/)
  assert.throws(() => price.getProductPrice({ product: {} }), /No se encontró/)
})

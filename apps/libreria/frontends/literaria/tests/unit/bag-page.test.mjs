import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const hasLineDelivery = process.cwd().endsWith('/literaria')

const setup = cart => {
  const calls = []
  const Page = createLoader({
    '@modules/literaria/lib/line-delivery': { lineDelivery: (item, city) => { calls.push(['delivery', item.id, city]); return `Entrega ${city || 'nacional'}` } },
    '@lib/store-brand': { storeName: 'Librería Prueba' },
    '@modules/literaria/lib/book-url': { cartBookPath: item => `/libro/${item.product_handle}` },
    '@modules/literaria/components/CoverArtwork': { __esModule: true, default: ({ book, children }) => h('figure', { 'data-cover': book.coverUrl || 'none', 'data-title': book.title }, children) },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '@lib/data/cart': { retrieveCart: async () => { if (cart instanceof Error) throw cart; return cart } },
    '@modules/literaria/components/BagItemControls': { BagItemQty: props => h('button', { 'data-qty': props.quantity, 'data-line': props.lineId }, 'qty'), BagItemRemove: props => h('button', { 'data-remove': props.lineId }, 'remove') },
    '@modules/literaria/lib/util': { fmtCOP: value => `COP ${value}`, padNum: value => String(value).padStart(3, '0') },
  })('app/[countryCode]/(main)/bolsa/page.tsx').default
  return { Page, calls }
}

test('empty bag and failed retrieval render the safe catalog recovery', async () => {
  for (const cart of [null, { items: [] }, new Error('offline')]) {
    const { Page } = setup(cart)
    const html = await renderHtml(await Page({ params: Promise.resolve({ countryCode: 'co' }) }))
    assert.match(html, /Tu bolsa está vacía/)
    assert.match(html, /href="\/coleccion\/todos"/)
    assert.doesNotMatch(html, /summary__pay/)
  }
})

test('populated bag totals quantities, renders delivery and links handled and fallback books', async () => {
  const cart = {
    shipping_address: { city: 'Bogotá' },
    items: [
      { id: 'line_a', product_id: 'alpha', product_handle: 'el-libro', product_title: 'El libro', variant_title: 'Tapa dura', thumbnail: 'cover.jpg', quantity: 2, unit_price: 25000 },
      { id: 'line_b', product_id: 'beta', title: 'Sin ficha', quantity: 1, unit_price: 10000 },
      { id: 'line_d', product_id: 'delta', product_handle: 'con-ficha', product_title: 'Con ficha', variant_title: '9780000000001', quantity: 0, unit_price: 0,
        product: { metadata: { author: ' Mónica Ojeda ', format: 'Tapa blanda', pages: '280' } } },
      { id: 'line_c', product_id: 'gamma', product_handle: 'sin-valores', title: 'Valores vacíos', quantity: null, unit_price: null },
    ],
  }
  const { Page, calls } = setup(cart)
  const html = (await renderHtml(await Page({ params: Promise.resolve({ countryCode: 'co' }) }))).replaceAll('<!-- -->', '')
  assert.match(html, /3 libros/)
  assert.match(html, /COP 60000/)
  assert.match(html, /href="\/libro\/el-libro"/)
  assert.match(html, /href="\/coleccion\/todos"/)
  assert.match(html, /Tapa dura/)
  if (hasLineDelivery) {
    // Literaria: bibliographic data replaces the variant title (an ISBN) and the summary has no VAT row.
    assert.match(html, /por Mónica Ojeda · Tapa blanda · 280 pp/)
    assert.doesNotMatch(html, /9780000000001/)
    assert.doesNotMatch(html, /Variante única/)
    assert.doesNotMatch(html, /IVA/)
  } else assert.match(html, /Variante única/)
  if (hasLineDelivery) assert.match(html, /Entrega Bogotá/)
  else assert.doesNotMatch(html, /Entrega Bogotá/)
  assert.match(html, /data-qty="1" data-line="line_c"/)
  assert.match(html, /№ 001/)
  assert.match(html, /№ 003/)
  assert.match(html, /href="\/checkout\?step=address"/)
  assert.equal((html.match(/class="bag-item"/g) || []).length, 4)
  assert.deepEqual(calls, hasLineDelivery ? [['delivery', 'line_a', 'Bogotá'], ['delivery', 'line_b', 'Bogotá'], ['delivery', 'line_d', 'Bogotá'], ['delivery', 'line_c', 'Bogotá']] : [])
})

test('single quantity uses singular copy and missing address uses national delivery', async () => {
  const { Page } = setup({ items: [{ id: 'only', title: 'Único', quantity: 1, unit_price: 0 }] })
  const html = (await renderHtml(await Page({ params: Promise.resolve({ countryCode: 'co' }) }))).replaceAll('<!-- -->', '')
  assert.match(html, /1 libro/)
  assert.doesNotMatch(html, /1 libros/)
  if (hasLineDelivery) assert.match(html, /Entrega nacional/)
  else assert.doesNotMatch(html, /Entrega nacional/)
  assert.match(html, /COP 0/)
})

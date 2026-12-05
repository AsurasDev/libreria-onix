// Copia propia de literaria/tests/unit/home-indexes-review.test.mjs: el inicio de
// Filosófica es distinto (#60), así que este archivo ya no reexporta el de Literaria.
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const link = ({ href, children, ...props }) => h('a', { href, ...props }, children)
const image = props => h('i', { 'data-src': props.src || 'none', 'data-alt': props.alt, 'data-shape': props.shape })

test('author and publisher indexes sort entries and render optional identity details', async () => {
  const loader = createLoader({
    'next/link': { __esModule: true, default: link },
    '@modules/literaria/components/ImageSlot': { __esModule: true, default: image },
    '@modules/literaria/lib/data': {
      getAllAuthors: async () => [
        { slug: 'zoe', name: 'Zoé', country: '', born: null, died: null, image: undefined },
        { slug: 'ana', name: 'Ana', country: 'Colombia', born: 1970, died: 2020, image: 'ana.jpg' },
      ],
      getAllPublishers: async () => [
        { slug: 'zeta', name: 'Zeta', type: '', city: '', since: null, logo: undefined },
        { slug: 'alba', name: 'Alba', type: 'Independiente', city: 'Bogotá', since: 1999, logo: 'alba.png' },
      ],
    },
  })
  const authors = loader('app/[countryCode]/(main)/autor/page.tsx')
  const publishers = loader('app/[countryCode]/(main)/editorial/page.tsx')
  assert.equal(authors.metadata.title, 'Autores')
  assert.equal(publishers.metadata.title, 'Editoriales')
  const props = { params: Promise.resolve({ countryCode: 'co' }) }
  const authorHtml = (await renderHtml(await authors.default(props))).replaceAll('<!-- -->', '')
  assert.ok(authorHtml.indexOf('Ana') < authorHtml.indexOf('Zoé'))
  assert.match(authorHtml, /2 autores en catálogo/); assert.match(authorHtml, /href="\/autor\/ana"/)
  assert.match(authorHtml, /Colombia · 1970–2020/); assert.match(authorHtml, /src="ana.jpg"/)
  assert.match(authorHtml, /data-src="none"/)
  const publisherHtml = (await renderHtml(await publishers.default(props))).replaceAll('<!-- -->', '')
  assert.ok(publisherHtml.indexOf('Alba') < publisherHtml.indexOf('Zeta'))
  assert.match(publisherHtml, /2 editoriales en catálogo/); assert.match(publisherHtml, /href="\/editorial\/alba"/)
  assert.match(publisherHtml, /Independiente/); assert.match(publisherHtml, /Bogotá · desde 1999/)
  assert.doesNotMatch(publisherHtml, />desde null</)
})

// El inicio de Filosófica ya no compone Hero, Featured, Catalog, Manifesto ni
// Collections de Literaria: sus pruebas viven en filosofica-categories.test.mjs (#60).

const review = (step = 'review') => {
  const loader = createLoader({
    '@lib/store-brand': { storeName: 'Marca' },
    'next/link': { __esModule: true, default: link },
    'next/navigation': { useSearchParams: () => new URLSearchParams({ step }) },
    '@modules/common/components/ui': {
      Heading: ({ children, ...props }) => h('h2', props, children), Text: ({ children, ...props }) => h('p', props, children),
      clx: (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value).filter(([, enabled]) => enabled).map(([name]) => name)).join(' '),
    },
    '../payment-button': { __esModule: true, default: props => h('button', { 'data-payment': props.cart.id, 'data-testid': props['data-testid'] }, 'Pagar') },
  })
  return loader('modules/checkout/components/review/index.tsx').default
}

test('checkout review distinguishes closed, incomplete, paid and gift-card carts', async () => {
  const base = { id: 'cart_1', total: 100, shipping_address: { city: 'Bogotá' }, shipping_methods: [{ id: 'ship' }] }
  let html = await renderHtml(h(review('payment'), { cart: base }))
  assert.match(html, /data-active="false"/); assert.doesNotMatch(html, /checkout-notice|data-payment/)
  html = await renderHtml(h(review(), { cart: { ...base, shipping_methods: [] } }))
  assert.match(html, /completa tus datos/); assert.match(html, /href="\/checkout\?step=address"/); assert.doesNotMatch(html, /data-payment/)
  html = await renderHtml(h(review(), { cart: { ...base, payment_collection: { id: 'pay' } } }))
  html = html.replaceAll('<!-- -->', '')
  assert.match(html, /política de privacidad de Marca/); assert.match(html, /data-payment="cart_1"/); assert.match(html, /data-testid="submit-order-button"/)
  html = await renderHtml(h(review(), { cart: { ...base, total: 0, gift_cards: [{ id: 'gift' }] } }))
  assert.match(html, /data-payment="cart_1"/)
})

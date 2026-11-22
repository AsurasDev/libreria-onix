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

const homeSetup = ({ failCatalog = false } = {}) => {
  const calls = []
  const books = [
    ...Array.from({ length: 10 }, (_, index) => ({ id: `fic-${index}`, title: `Ficción ${index}`, genre: 'Ficción', description: 'larga', subjects: ['x'], territories: ['co'] })),
    ...Array.from({ length: 10 }, (_, index) => ({ id: `none-${index}`, title: `Sin género ${index}`, genre: '', description: 'larga', subjects: [], territories: [] })),
  ]
  const component = name => props => { calls.push([name, props]); return h('section', { 'data-component': name }, props.children) }
  const loader = createLoader({
    '@lib/store-brand': { storeName: 'Marca' },
    '@modules/literaria/lib/featured-books': { getFeaturedBooks: async () => [{ product_id: 'fic-0', quotes: ['cita'] }, { product_id: 'missing', quotes: [] }] },
    '@modules/literaria/lib/data': { listAllBooks: async country => { calls.push(['list', country]); if (failCatalog) throw new Error('offline'); return books } },
    '@modules/literaria/data/books': { collectionsWithKnown: rows => { calls.push(['collections', rows]); return [{ slug: 'todos', count: rows.length }] } },
    '@modules/literaria/data/store-texts': { getStoreTexts: async () => ({ manifesto_text: 'Manifiesto' }) },
    '@modules/literaria/templates/home/Hero': { __esModule: true, default: component('Hero') },
    '@modules/literaria/templates/home/Featured': { __esModule: true, default: component('Featured') },
    '@modules/literaria/templates/home/Catalog': { __esModule: true, default: component('Catalog') },
    '@modules/literaria/templates/home/Manifesto': { __esModule: true, default: component('Manifesto') },
    '@modules/literaria/templates/home/Collections': { __esModule: true, default: component('Collections') },
    '@modules/literaria/components/Marquee': { __esModule: true, default: component('Marquee') },
  })
  return { module: loader('app/[countryCode]/(main)/page.tsx'), calls }
}

test('home composes featured matches, collection counts and bounded genre previews', async () => {
  const x = homeSetup()
  assert.equal(x.module.metadata.title.absolute, 'Marca — Librería · Bogotá')
  const html = await renderHtml(await x.module.default({ params: Promise.resolve({ countryCode: 'co' }) }))
  for (const name of ['Hero', 'Marquee', 'Featured', 'Catalog', 'Manifesto', 'Collections']) assert.match(html, new RegExp(`data-component="${name}"`))
  assert.equal((html.match(/data-component="Featured"/g) || []).length, 1)
  const catalog = x.calls.find(([name]) => name === 'Catalog')[1]
  assert.equal(catalog.books.length, 16)
  assert.deepEqual(catalog.counts, { Todo: 20, 'Ficción': 10 })
  assert.equal(catalog.density, 'comfy')
  assert.ok(catalog.books.every(book => !('description' in book) && !('subjects' in book) && !('territories' in book)))
  assert.equal(x.calls.find(([name]) => name === 'Hero')[1].catalogCount, 20)
})

test('home degrades to an empty catalog while preserving editorial shell', async () => {
  const x = homeSetup({ failCatalog: true })
  await renderHtml(await x.module.default({ params: Promise.resolve({ countryCode: 'co' }) }))
  assert.equal(x.calls.find(([name]) => name === 'Catalog')[1].books.length, 0)
  assert.equal(x.calls.find(([name]) => name === 'Hero')[1].catalogCount, 0)
  assert.equal(x.calls.some(([name]) => name === 'Featured'), false)
})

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

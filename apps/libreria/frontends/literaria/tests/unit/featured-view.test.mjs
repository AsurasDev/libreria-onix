import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const isSegundazo = process.cwd().endsWith('/segundazo')

const setup = ({ author = { image: 'author.jpg', country: 'Colombia' }, publisher = { logo: 'publisher.png', city: 'Bogotá' }, fail = false } = {}) => {
  const calls = []
  const Featured = createLoader({
    '@lib/store-brand': { storeName: 'Librería Prueba' },
    '../../components/BookVideos': { __esModule: true, default: ({ productId }) => h('video', { 'data-product': productId }) },
    './QuoteCarousel': { __esModule: true, default: ({ quotes, title }) => h('blockquote', { 'data-title': title }, quotes.map(q => q.content).join('|')) },
    '../../components/CoverArtwork': { __esModule: true, default: ({ book, children }) => h('figure', { 'data-book': book.id }, children) },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '../../lib/data': {
      getAuthor: async slug => { calls.push(['author', slug]); if (fail) throw new Error('offline'); return author },
      getPublisher: async slug => { calls.push(['publisher', slug]); if (fail) throw new Error('offline'); return publisher },
    },
    '../../lib/util': { fmtCOP: value => `COP ${value}`, slugify: value => String(value || '').trim().toLowerCase().replaceAll(' ', '-') },
    '../../components/ImageSlot': { __esModule: true, default: props => h('i', { 'data-src': props.src || 'none', 'data-alt': props.alt, 'data-shape': props.shape }) },
    '../../components/SaveButton': { __esModule: true, default: ({ book, variant }) => h('button', { 'data-save': book.id, 'data-variant': variant, 'data-origin': book.origin, 'data-interest': book.interestAllowed }, 'save') },
  })('modules/literaria/templates/home/Featured.tsx').default
  return { Featured, calls }
}

const complete = {
  id: 'book_1', slug: 'gran-libro', title: 'Gran libro', subtitle: 'Una lectura esencial', author: 'Ana Ríos', publisher: 'Ediciones Sur',
  year: 2026, pages: 320, price: 45000, color: '#123', fg: '#fff', coverUrl: 'cover.jpg', origin: 'import', importStage: 'camino', interestAllowed: true,
}

test('featured book resolves people, renders editorial facts and passes the client-safe save shape', async () => {
  const x = setup()
  const html = (await renderHtml(await x.Featured({ book: complete, countryCode: 'co', quotes: [{ id: 'q1', content: 'Una frase' }, { id: 'q2', content: 'Otra frase' }] }))).replaceAll('<!-- -->', '')
  assert.match(html, /id="destacado-book_1"/)
  assert.match(html, /href="\/producto\/gran-libro"/)
  assert.match(html, /Librería Prueba · Edición 2026/)
  assert.match(html, /320 pp/)
  assert.match(html, /Una lectura esencial/)
  assert.match(html, /Una frase\|Otra frase/)
  assert.match(html, /COP 45000/)
  assert.match(html, /href="\/autor\/ana-ríos"/)
  assert.match(html, /Ana Ríos · Colombia/)
  assert.match(html, /href="\/editorial\/ediciones-sur"/)
  assert.match(html, /Ediciones Sur · Bogotá/)
  assert.match(html, /data-src="author.jpg"/)
  assert.match(html, /data-src="publisher.png"/)
  assert.match(html, /data-save="book_1"/)
  if (isSegundazo) assert.doesNotMatch(html, /data-interest=/)
  else assert.match(html, /data-interest="true"/)
  assert.deepEqual(x.calls, [['author', 'ana-ríos'], ['publisher', 'ediciones-sur']])
})

test('featured book omits unknown people and optional edition facts without inventing placeholders', async () => {
  const x = setup({ author: undefined, publisher: undefined })
  const book = { ...complete, id: 'book_2', title: 'Solo', subtitle: null, author: '', publisher: '', year: null, pages: 0, origin: null, importStage: null, interestAllowed: false }
  const html = await renderHtml(await x.Featured({ book, countryCode: 'co', quotes: [] }))
  assert.match(html, /Solo/)
  assert.doesNotMatch(html, /Edición/)
  assert.doesNotMatch(html, / pp/)
  assert.doesNotMatch(html, /featured__people.*featured__pub/s)
  if (isSegundazo) assert.doesNotMatch(html, /data-interest=/)
  else assert.match(html, /data-interest="false"/)
  assert.deepEqual(x.calls, [])
})

test('featured propagates catalog lookup failures so the page boundary can handle them', async () => {
  const x = setup({ fail: true })
  await assert.rejects(x.Featured({ book: complete, countryCode: 'co', quotes: [] }), /offline/)
  assert.deepEqual(x.calls, [['author', 'ana-ríos'], ['publisher', 'ediciones-sur']])
})

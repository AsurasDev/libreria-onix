import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'

const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const base = {
  id: 'p1', slug: 'libro', title: 'Libro Uno', subtitle: '', author: 'Ana', publisher: 'Casa', country: 'CO',
  year: 2026, pages: 120, format: 'Rústica', lang: 'Español', isbn: '978', genre: 'Ensayo', collection: 'ensayo',
  description: 'Descripción', price: 42000, oldPrice: 50000, stock: 1, allowBackorder: false, used: false,
  conditionDescription: '', imageUrls: [], coverUrl: '/cover.jpg', color: '#fff', fg: '#000',
}

function setup(book, { legacy = false, related = [], featured = [] } = {}) {
  const redirects = [], missing = []
  const module = createLoader({
    '@lib/store-brand': { storeName: 'Literaria' }, '@lib/util/env': { getSiteURL: () => 'https://books.test/' },
    '@modules/literaria/lib/related-books': { getRelatedBooks: async () => related },
    '@modules/literaria/lib/featured-books': { getFeaturedBooks: async () => featured },
    '@modules/literaria/components/BookVideos': { __esModule: true, default: ({ productId }) => h('i', { 'data-videos': productId }) },
    '@modules/literaria/components/ImportPriceReference': { __esModule: true, default: () => null },
    '@modules/literaria/components/BookDescription': { __esModule: true, default: ({ text }) => h('p', null, text) },
    '@modules/literaria/components/CoverArtwork': { __esModule: true, default: ({ children }) => h('span', null, children) },
    '@modules/literaria/components/BookRow': { __esModule: true, default: ({ book: value }) => h('i', { 'data-related': value.id }) },
    '@modules/literaria/templates/pdp/AddToCart': { __esModule: true, default: () => h('button', null, 'add') },
    '@modules/literaria/lib/data': { getBookByHandle: async () => { if (book instanceof Error) throw book; return book } },
    '@modules/literaria/lib/util': { fmtCOP: value => String(value), slugify: value => String(value || '').toLowerCase().replace(/\s+/g, '-') },
    'next/navigation': {
      notFound: () => { missing.push(true); throw new Error('NEXT_NOT_FOUND') },
      permanentRedirect: value => { redirects.push(value); throw new Error(`NEXT_REDIRECT:${value}`) },
    },
    'next/headers': { headers: async () => ({ get: () => legacy ? '1' : null }) },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
  })('app/[countryCode]/(main)/producto/[slug]/page.tsx')
  return { module, redirects, missing }
}

test('product metadata covers sparse identity, absent cover and canonical redirects', async () => {
  const sparse = { ...base, title: 'Solo', author: '', description: undefined, coverUrl: undefined }
  let x = setup(sparse)
  const metadata = await x.module.generateMetadata({ params: Promise.resolve({ countryCode: 'co', slug: 'libro' }) })
  assert.equal(metadata.title, 'Solo')
  assert.equal('images' in metadata.openGraph, false)

  x = setup(base, { legacy: true })
  await assert.rejects(x.module.generateMetadata({ params: Promise.resolve({ countryCode: 'co', slug: 'libro' }) }), /NEXT_REDIRECT/)
  assert.deepEqual(x.redirects, ['/producto/libro'])

  x = setup(new Error('offline'))
  await assert.rejects(x.module.generateMetadata({ params: Promise.resolve({ countryCode: 'co', slug: 'missing' }) }), /NEXT_NOT_FOUND/)
  assert.equal(x.missing.length, 1)
})
test('used sparse product renders backorder JSON-LD, photos and omits unknown specifications', async () => {
  const sparse = { ...base, title: 'Dos Palabras', subtitle: 'Sub', author: '', publisher: '', country: '', year: 0, pages: 0,
    format: '', isbn: '', genre: '', collection: '', stock: 0, allowBackorder: true, used: true,
    conditionDescription: 'Leído', imageUrls: ['/cover.jpg', '/one.jpg', '/two.jpg'], coverUrl: undefined, oldPrice: undefined }
  const x = setup(sparse, { related: [] })
  const html = await renderHtml(await x.module.default({ params: Promise.resolve({ countryCode: 'co', slug: 'libro' }) }))
  assert.match(html, /Ejemplar de segunda mano/)
  assert.match(html, /Fotografía 2/)
  assert.match(html, /BackOrder/)
  assert.doesNotMatch(html, /specs__row[^]*Autor/)
  assert.doesNotMatch(html, /pdp__price-old/)
})

test('complete product renders genre, authors, in-stock offer and related recommendations', async () => {
  const x = setup(base, { related: [{ ...base, id: 'related', slug: 'related' }] })
  const html = await renderHtml(await x.module.default({ params: Promise.resolve({ countryCode: 'co', slug: 'libro' }) }))
  assert.match(html, /\/coleccion\/ensayo/)
  assert.match(html, /InStock/)
  assert.match(html, /data-related="related"/)
})


test('product page shows the curated quote only for a book that has one', async () => {
  let x = setup(base, { featured: [{ product_id: 'other', quotes: [{ id: 'q0', content: '<p>Ajena</p>' }] }] })
  let html = await renderHtml(await x.module.default({ params: Promise.resolve({ countryCode: 'co', slug: 'libro' }) }))
  assert.doesNotMatch(html, /pdp__quote/)
  x = setup(base, { featured: [{ product_id: base.id, quotes: [{ id: 'q1', content: '<p>Una cita que importa</p>' }, { id: 'q2', content: '<p>Segunda</p>' }] }] })
  html = await renderHtml(await x.module.default({ params: Promise.resolve({ countryCode: 'co', slug: 'libro' }) }))
  assert.match(html, /class="pdp__quote"[^>]*aria-label="Cita destacada"/)
  assert.match(html, /Una cita que importa/)
  assert.doesNotMatch(html, /Segunda/)
})

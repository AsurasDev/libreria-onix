import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'

const h = React.createElement
const book = (over = {}) => ({
  id: 'prod_1', slug: '9788433980830', title: 'Las gratitudes', author: 'Delphine de Vigan', publisher: 'Anagrama',
  year: 2019, country: 'FR', pages: 176, genre: 'Ficción', collection: 'ficcion', price: 79430, stock: 0,
  allowBackorder: true, supplyOrigin: 'import', leadDays: 15, color: '#111', fg: '#fff', isbn: '9788433980830',
  format: 'Rústica', lang: 'Español', weight: 210, variantId: 'variant_1', subjects: ['Novela contemporánea', 'FA'], ...over,
})

const { isbnQuery, isbnScore, normIsbn } = createLoader(nextMocks)('modules/literaria/lib/util.ts')

test('F03: ISBN queries ignore hyphens, spaces and a leading ISBN label', () => {
  for (const q of ['9788433980830', '978-84-339-8083-0', '978 84 339 80830', 'ISBN 978-84-339-8083-0', ' 9788433980830 ']) {
    assert.equal(isbnScore('9788433980830', q), 100, q)
  }
  assert.equal(normIsbn('978-84-339-8083-0'), '9788433980830')
  assert.equal(isbnScore('978-84-339-8083-0', '9788433980830'), 100, 'stored hyphenated ISBN also matches')
})

test('F03: partial ISBNs match by prefix/infix; ordinary text or years are not treated as ISBNs', () => {
  assert.equal(isbnScore('9788433980830', '978843398'), 60)
  assert.equal(isbnScore('9788433980830', '433980'), 30)
  assert.equal(isbnScore('9788433980830', '9780000000000'), 0)
  assert.equal(isbnQuery('Las gratitudes'), '')
  assert.equal(isbnQuery('1984'), '', 'a year is too short to be an ISBN')
  assert.equal(isbnScore('', '9788433980830'), 0)
})

test('F03: full SearchView finds the book by ISBN and still by title, author and publisher', async () => {
  const run = async (q, books = [book(), book({ id: 'prod_2', slug: 'otro', title: 'Otro libro', author: 'Alguien', publisher: 'Sexto Piso', isbn: '9786079000000' })]) => {
    const load = createLoader({
      ...nextMocks,
      'next/navigation': { ...nextMocks['next/navigation'], useSearchParams: () => new URLSearchParams({ q }) },
    })
    const { default: SearchView } = load('modules/literaria/templates/search/SearchView.tsx')
    return renderHtml(h(SearchView, { books, authors: [], publishers: [], collections: [] }))
  }
  for (const q of ['9788433980830', '978-84-339-8083-0']) {
    const html = await run(q)
    assert.match(html, /Las gratitudes/, q)
    assert.ok(!html.includes('Otro libro'), q)
    assert.ok(!html.includes('Sin coincidencias'), q)
  }
  assert.match(await run('gratitudes'), /Las gratitudes/)
  assert.match(await run('vigan'), /Las gratitudes/)
  assert.match(await run('sexto piso'), /Otro libro/)
})

test('F05: an empty search offers the catalog, never a retired bespoke-order action', async () => {
  const load = createLoader({
    ...nextMocks,
    'next/navigation': { ...nextMocks['next/navigation'], useSearchParams: () => new URLSearchParams({ q: 'zzzxqj' }) },
  })
  const { default: SearchView } = load('modules/literaria/templates/search/SearchView.tsx')
  const html = await renderHtml(h(SearchView, { books: [book()], authors: [], publishers: [], collections: [] }))
  assert.match(html, /Sin coincidencias/)
  assert.ok(!/Encárganoslo/i.test(html))
  assert.match(html, /href="\/coleccion\/todos"[^>]*>Explorar catálogo/)
})

const productPage = async (b) => {
  const load = createLoader({
    ...nextMocks,
    '@modules/literaria/lib/data': { getBookByHandle: async () => b, listAllBooks: async () => [b], listBooksByAuthor: async () => [], listBooksByCategory: async () => [] },
    '@lib/data/cart': { addToCart: async () => {} },
  })
  const { default: ProductPage } = load('app/[countryCode]/(main)/producto/[slug]/page.tsx')
  return renderHtml(await ProductPage({ params: Promise.resolve({ countryCode: 'co', slug: b.slug }) }))
}

test('F09: a fully known book keeps its specs, links and genre collection', async () => {
  const html = await productPage(book())
  for (const text of ['Autor', 'Editorial', 'Peso', 'Origen', 'Género', 'Temas']) assert.ok(html.includes(text), text)
  assert.match(html, /210(<!-- -->)? g/)
  assert.match(html, /href="\/coleccion\/ficcion"/)
  assert.match(html, /href="\/autor\/delphine-de-vigan"/)
  assert.ok(html.includes('Novela contemporánea'), 'a subject written in words is listed')
  assert.ok(!html.includes('>FA<'), 'a bare Thema code is not shown to readers')
})

test('Filosófica PDP: breadcrumb goes through the collection, shipping and payment rows', async () => {
  const html = await productPage(book())
  assert.match(html, /<div class="pdp__crumbs"><a href="\/">Inicio<\/a><span>·<\/span><a href="\/coleccion\/ficcion">/)
  assert.ok(!/pdp__crumbs">[^]*?Catálogo[^]*?pdp__crumbs-current/.test(html), 'with a collection the crumb skips «Catálogo»')
  for (const row of ['<strong>Envío</strong>', '<strong>Pago</strong>', '<strong>Devoluciones</strong>']) assert.ok(html.includes(row), row)
  assert.ok(!html.includes('<strong>Oficinas</strong>'))
  const { readableSubjects } = createLoader(nextMocks)('modules/filosofica/lib/subjects.ts')
  assert.deepEqual(readableSubjects(['1QBAG', '2AHA', 'QDHA', ' ', 'Filosofía griega']), ['Filosofía griega'])
  assert.deepEqual(readableSubjects(), [])
})

test('F09: unknown genre, origin, weight, themes and people are omitted, with no empty links', async () => {
  const html = await productPage(book({ author: '', publisher: '', genre: '', collection: '', country: '', weight: 0, subjects: [], pages: 0, format: '', year: 0 }))
  for (const text of ['Peso', ' g<', 'Origen', 'Género', 'Temas', 'Páginas', 'Formato']) assert.ok(!html.includes(text), `unexpected: ${text}`)
  assert.ok(!/>—</.test(html), 'no placeholder dash rendered as content')
  assert.ok(!/href="\/autor\/"/.test(html) && !/href="\/editorial\/"/.test(html) && !/href="\/coleccion\/"/.test(html))
  assert.match(html, /href="\/coleccion\/todos"/, 'breadcrumb still reaches the catalog')
  assert.match(html, /ISBN/, 'known data (ISBN) is still shown')
  // Import availability is separate from unknown country.
  assert.match(html, /Importación bajo demanda/)
})

test('F09: a genre without a matching collection is text, not a dead link', async () => {
  const html = await productPage(book({ genre: 'Poesía', collection: '' }))
  assert.match(html, /Género/)
  assert.ok(!/href="\/coleccion\/poesia"/.test(html))
})

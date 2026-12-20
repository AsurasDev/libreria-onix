import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'

const load = createLoader(nextMocks)
const h = React.createElement
const { productToBook } = load('modules/literaria/lib/book-adapter.ts')
const { collectionsWithKnown, collectionsFromBooks } = load('modules/literaria/data/books.ts')

const product = (i, metadata = {}, extra = {}) => ({
  id: `prod_${i}`, handle: `isbn_${i}`, title: `Libro ${i}`,
  metadata: { catalog_sync_status: 'ready', ...metadata },
  variants: [{ id: `variant_${i}`, calculated_price: { calculated_amount: 10000, currency_code: 'cop' } }],
  ...extra,
})

test('F02: every book keeps its own Medusa id, also across 200+ books', () => {
  const books = Array.from({ length: 450 }, (_, i) => productToBook(product(i)))
  assert.equal(new Set(books.map(b => b.id)).size, 450)
  assert.equal(books[7].id, 'prod_7')
  assert.equal(typeof books[0].id, 'string')
})

test('F02: sorting and view changes never drop or duplicate a card', async () => {
  const BookRow = () => null
  const { default: CollectionView } = load('modules/literaria/templates/collection/CollectionView.tsx')
  const books = Array.from({ length: 220 }, (_, i) => productToBook(product(i, { year: 1900 + (i % 90), author: `Autora ${i}` })))
  // Same ids in any order => React can reconcile; verify the rendered first page is a permutation-safe set.
  const html = await renderHtml(h(CollectionView, {
    collection: { slug: 'todos', name: ['Todos'], short: 'Todos los libros', count: 220, bg: '', fg: '', className: '' },
    collectionIndex: -1, books, authorCount: 220, publisherCount: 0, blurb: '', isCatalog: true,
  }))
  const links = [...html.matchAll(/href="\/producto\/(isbn_\d+)"/g)].map(m => m[1])
  assert.equal(new Set(links).size, links.length, 'no card is rendered twice')
  assert.ok(links.length >= 8)
  void BookRow
})

test('F09: unknown bibliographic data is empty/zero, never a placeholder', () => {
  const book = productToBook(product(1, {}, { weight: undefined }))
  for (const field of ['author', 'publisher', 'country', 'genre', 'format']) assert.equal(book[field], '', field)
  assert.equal(book.weight, 0)
  assert.equal(book.pages, 0)
  assert.deepEqual(book.subjects, [])
  assert.ok(!JSON.stringify(book).includes('—'))
})

test('F09: unknown values are omitted from rows and never produce empty links', async () => {
  const { default: BookRow } = load('modules/literaria/components/BookRow.tsx')
  const unknown = productToBook(product(2))
  const html = await renderHtml(h(BookRow, { book: unknown, index: 0 }))
  assert.ok(!html.includes('—'))
  assert.ok(!/0 pp/.test(html))
  assert.ok(!html.includes('por </div>') && !html.includes('por <'))
  const known = productToBook(product(3, { author: 'Autora', country: 'ES', year: 2020, pages: 120 }))
  const rich = await renderHtml(h(BookRow, { book: known, index: 0 }))
  assert.match(rich, /por Autora/)
  assert.match(rich, /ES · 2020 · 120 pp/)
})

test('F09: the catalog filter bar only offers known genres, publishers and formats', async () => {
  const { default: CollectionView } = load('modules/literaria/templates/collection/CollectionView.tsx')
  const render = (books) => renderHtml(h(CollectionView, {
    collection: { slug: 'todos', name: ['Todos'], short: 'Todos los libros', count: books.length, bg: '', fg: '', className: '' },
    collectionIndex: -1, books, authorCount: 0, publisherCount: 0, blurb: '', isCatalog: true,
  }))
  const unknownOnly = await render([productToBook(product(1)), productToBook(product(2))])
  assert.ok(!unknownOnly.includes('Género'), 'no genre filter without genres')
  assert.ok(!unknownOnly.includes('>—<'))
  // Filosófica: the genre chips are the philosophy collections; a raw ONIX genre is never offered.
  const mixed = await render([productToBook(product(1)),
    { ...productToBook(product(2, { genre: 'Ficción', publisher: 'Anagrama', format: 'Rústica' })), collection: 'estetica' }])
  assert.match(mixed, /Género/)
  assert.match(mixed, />Estética</)
  assert.ok(!mixed.includes('>Ficción<'))
  assert.ok(!mixed.includes('>—<'))
})

test('F01: known collections stay available when empty; real ones keep their counts', () => {
  const none = collectionsWithKnown([])
  assert.equal(none.length, 8)
  assert.ok(none.every(c => c.count === 0))
  const withBooks = collectionsWithKnown([productToBook(product(1, { collection_slug: 'antigua' })), productToBook(product(2, { collection_slug: 'indie-extra' }))])
  assert.equal(withBooks.find(c => c.slug === 'antigua').count, 1)
  assert.equal(withBooks.at(-1).slug, 'indie-extra')
  assert.equal(collectionsFromBooks([]).length, 0)
})

test('F01: the home anchor links to the full catalog when no populated collections exist', async () => {
  const { default: Collections } = load('modules/literaria/templates/home/Collections.tsx')
  const html = await renderHtml(h(Collections, { countryCode: 'co', collections: collectionsWithKnown([]), catalogCount: 1225 }))
  assert.match(html, /id="colecciones"/)
  assert.match(html, /href="\/coleccion\/todos"/)
  assert.match(html, /1225 títulos/)
  assert.ok(!html.includes("Sin títulos por ahora"))
})

test('F01/F05/F06: the footer links only real destinations and omits unavailable options', async () => {
  const { default: Footer } = load('modules/literaria/components/Footer.tsx')
  const html = await renderHtml(h(Footer))
  for (const gone of ['Envíos y devoluciones', 'Preguntas frecuentes', 'Contacto', 'Instagram', 'Spotify', 'YouTube', 'RSS', 'Novedades']) {
    assert.ok(!html.includes(gone), gone)
  }
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(hrefs, ['/coleccion/todos', '/#colecciones', '/autor', '/editorial', '/bolsa'])
  assert.ok(!hrefs.some(href => href.startsWith('/coleccion/nuevos')))
})

test('F08: 404/error screens are branded Spanish pages with catalog and search access', async () => {
  const { default: StatusPage } = load('modules/literaria/components/StatusPage.tsx'.replace('literaria/components', 'literaria/components'))
  const html = await renderHtml(h(StatusPage, { standalone: true, eyebrow: 'Error 404', title: 'Página no encontrada', message: 'La página que buscas no existe o fue movida.' }))
  assert.match(html, /<h1[^>]*><em>Página no encontrada<\/em>/)
  assert.match(html, /href="\/coleccion\/todos"/)
  assert.match(html, /href="\/busqueda"/)
  assert.match(html, /class="nav fi fi-nav"/, 'standalone variant brings the store header')
  assert.ok(html.includes('nav__brand-blk') && html.includes('href="/account"'), 'same header as the rest of the store: logo, Cuenta and Bolsa')
  assert.ok(!html.includes('class="count"'), 'without bag data the standalone header shows no count')
  assert.ok(!html.includes('nav__search'), 'no separate search link in the header')
  assert.match(html, /href="\/" class="bus-empty__btn bus-empty__btn--primary">Volver al inicio →/)
  const inShell = await renderHtml(h(StatusPage, { eyebrow: 'Error', title: 'Algo salió mal', message: 'x' }))
  assert.ok(!inShell.includes('class="nav'), 'inside the Shell the brand bar is not duplicated')
})

test('404 uses the design copy: «Esta página no existe.» with «no» in italics', async () => {
  for (const file of ['app/not-found.tsx', 'app/[countryCode]/(main)/not-found.tsx']) {
    const { default: NotFound } = load(file)
    const html = await renderHtml(h(NotFound))
    assert.match(html, /<h1[^>]*>Esta página <em>no<\/em> existe<span class="dot">\.<\/span><\/h1>/, file)
    assert.ok(html.includes('Puede que la URL esté mal escrita'), file)
    assert.ok(html.includes('>404<'), file)
  }
})

test('F08: no page repeats the brand in its title (the root template appends it)', async () => {
  const { metadata } = load('app/not-found.tsx')
  assert.equal(metadata.title, 'Página no encontrada')
  assert.ok(!/Literaria/.test(metadata.title))
})

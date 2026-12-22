// Regressions #3 (stale search tab), #8 (catalog state after Back) and #9 (pressed state).
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'

const h = React.createElement
const load = createLoader(nextMocks)
const filters = load('modules/literaria/lib/search-filters.ts')
const state = load('modules/literaria/lib/catalog-view-state.ts')
const { productToBook } = load('modules/literaria/lib/book-adapter.ts')

const counts = (over = {}) => ({ total: 0, books: 0, authors: 0, publishers: 0, collections: 0, ...over })

test('#3: a tab emptied by a new query falls back to Todos and is not left disabled', () => {
  // q=<author> -> Autores (1) -> q=<isbn>: only books match.
  const isbn = counts({ total: 1, books: 1 })
  assert.equal(filters.resolveSearchFilter('autores', isbn), 'todos')
  assert.equal(filters.isSearchFilterDisabled('autores', 'todos', isbn), true)
  assert.equal(filters.isSearchFilterDisabled('libros', 'todos', isbn), false)
  assert.equal(filters.isSearchFilterDisabled('todos', 'todos', isbn), false)
  // A still-valid tab is kept.
  assert.equal(filters.resolveSearchFilter('libros', isbn), 'libros')
  assert.equal(filters.resolveSearchFilter('autores', counts({ total: 3, authors: 1, books: 2 })), 'autores')
  // Without any match the active tab stays operable instead of disabled.
  assert.equal(filters.resolveSearchFilter('editoriales', counts()), 'todos')
  assert.equal(filters.isSearchFilterDisabled('todos', 'todos', counts()), false)
  assert.equal(filters.resolveSearchFilter('inventado', isbn), 'todos')
})

const bookProduct = (i, metadata = {}) => ({
  id: `prod_${i}`, handle: `isbn_${i}`, title: `Libro ${i}`,
  metadata: { catalog_sync_status: 'ready', ...metadata },
  variants: [{ id: `variant_${i}`, calculated_price: { calculated_amount: 10000 + i, currency_code: 'cop' } }],
})

test('#9: SearchView result tabs expose a labelled group with aria-pressed', async () => {
  const isbn = '9790074582601'
  const searchLoad = createLoader({ ...nextMocks, 'next/navigation': { ...nextMocks['next/navigation'], useSearchParams: () => new URLSearchParams({ q: isbn }) } })
  const { default: SearchView } = searchLoad('modules/literaria/templates/search/SearchView.tsx')
  const book = { ...productToBook(bookProduct(1, { isbn, author: 'Inés Valdivia' })), isbn }
  const html = await renderHtml(h(SearchView, { books: [book], authors: [{ slug: 'ines-valdivia', name: 'Inés Valdivia', country: 'Colombia', bio: '' }], publishers: [], collections: [] }))
  assert.match(html, /role="group" aria-label="Filtrar resultados por tipo"/)
  assert.match(html, /class="is-active" aria-pressed="true">Todos/)
  assert.match(html, /aria-pressed="false">Libros/)
  assert.match(html, /aria-pressed="false" disabled="">Autores/)
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1)
})

test('#9: catalog view buttons and genre chips expose their pressed state', async () => {
  const { default: CollectionView } = load('modules/literaria/templates/collection/CollectionView.tsx')
  const books = [bookProduct(1, { genre: 'Ficción', publisher: 'A' }), bookProduct(2, { genre: 'Poesía', publisher: 'B' })].map(p => productToBook(p))
  const html = await renderHtml(h(CollectionView, {
    collection: { slug: 'todos', name: ['Todos'], short: 'Todos los libros', count: 2, bg: '', fg: '', className: '' },
    collectionIndex: -1, books, authorCount: 0, publisherCount: 2, blurb: '', isCatalog: true,
  }))
  assert.match(html, /role="group" aria-label="Vista del catálogo"/)
  assert.match(html, /aria-pressed="true"[^>]*>⊞ Cuadrícula/)
  assert.match(html, /aria-pressed="false"[^>]*>≡ Lista/)
  assert.match(html, /role="group" aria-labelledby="col-filters-genre"/)
  assert.match(html, /aria-pressed="true"[^>]*>Todos</)
  assert.match(html, /aria-pressed="false"[^>]*>Ficción</)
})

const options = { genres: ['Ficción'], publishers: ['Editorial Pasaje', 'Editorial de Pruebas'], formats: ['Libro impreso'], filterable: true }

test('#8: catalog state round-trips through the URL and keeps unrelated parameters', () => {
  const chosen = { filters: { genre: 'Ficción', publisher: 'Editorial de Pruebas', format: 'Todos', country: 'Todos', collection: 'Todos', text: '', maxPrice: 0 }, sort: 'title', view: 'list' }
  const search = state.writeCatalogSearch('?utm_source=boletin&q=ajeno', chosen)
  const params = new URLSearchParams(search)
  assert.equal(params.get('utm_source'), 'boletin')
  assert.equal(params.get('q'), 'ajeno')
  assert.equal(params.get('editorial'), 'Editorial de Pruebas')
  assert.equal(params.has('formato'), false, 'defaults are omitted')
  assert.deepEqual(state.readCatalogState(search, options), chosen)
  // Back to defaults removes only our keys.
  assert.equal(state.writeCatalogSearch(search, state.CATALOG_DEFAULTS), '?utm_source=boletin&q=ajeno')
  assert.equal(state.writeCatalogSearch('', state.CATALOG_DEFAULTS), '')
})

test('catalog search text, country, collection and price limit round-trip and are validated', () => {
  const opts = { ...options, countries: ['Chile', 'México'], collections: ['ficcion'] }
  const chosen = { filters: { genre: 'Todos', publisher: 'Todos', format: 'Todos', country: 'México', collection: 'ficcion', text: 'Bolaño detectives', maxPrice: 60000 }, sort: 'curated', view: 'grid' }
  const search = state.writeCatalogSearch('?q=ajeno', chosen)
  const params = new URLSearchParams(search)
  assert.equal(params.get('q'), 'ajeno', 'the catalog text uses its own key')
  assert.equal(params.get('buscar'), 'Bolaño detectives')
  assert.equal(params.get('pais'), 'México')
  assert.equal(params.get('coleccion'), 'ficcion')
  assert.equal(params.get('precio'), '60000')
  assert.deepEqual(state.readCatalogState(search, opts), chosen)
  const bad = state.readCatalogState('?pais=Atlántida&coleccion=nada&precio=-5&buscar=' + '%20'.repeat(10), opts)
  assert.deepEqual(bad.filters, state.CATALOG_DEFAULTS.filters)
  assert.equal(state.readCatalogState('?precio=99999999', opts).filters.maxPrice, 0, 'out of range')
  assert.equal(state.readCatalogState('?precio=12.5', opts).filters.maxPrice, 0, 'not an integer')
  assert.equal(state.readCatalogState('?buscar=' + 'a'.repeat(150), opts).filters.text.length, state.MAX_SEARCH_TEXT)
  assert.equal(state.readCatalogState('?buscar=%20%20Ana%20%20Gil%20', opts).filters.text, 'Ana Gil')
  // Older option sets without countries or collections never accept those values.
  assert.equal(state.readCatalogState('?pais=Chile', options).filters.country, 'Todos')
})

test('#8: invalid, unknown or oversized URL values fall back to defaults', () => {
  const bad = '?editorial=No+existe&genero=Todos&formato=' + 'x'.repeat(500) + '&orden=drop&vista=table'
  assert.deepEqual(state.readCatalogState(bad, options), state.CATALOG_DEFAULTS)
  // Collections without the filter bar never apply catalog filters.
  assert.deepEqual(state.readCatalogState('?editorial=Editorial+Pasaje&orden=title', { ...options, filterable: false }).filters, state.CATALOG_DEFAULTS.filters)
  assert.ok(state.sameSearch('?a=1&b=2', '?b=2&a=1'))
})

test('#8: loaded amount is restored only for the same URL, bounded and paged', () => {
  const now = 1_000_000_000
  const snap = (over = {}) => state.serializeCatalogSnapshot({ search: '?vista=list', limit: 24, scrollY: 1800, savedAt: now - 1000, ...over })
  const expected = { search: '?vista=list', pageSize: 8, available: 100, now }
  assert.deepEqual(state.parseCatalogSnapshot(snap(), expected), { limit: 24, scrollY: 1800 })
  assert.equal(state.parseCatalogSnapshot(snap(), { ...expected, search: '?vista=grid' }), null, 'other filters')
  assert.equal(state.parseCatalogSnapshot(snap({ savedAt: now - state.SNAPSHOT_TTL_MS - 1 }), expected), null, 'expired')
  assert.equal(state.parseCatalogSnapshot(snap({ savedAt: now + 5000 }), expected), null, 'future')
  for (const raw of [null, '', '{', '[]', snap({ limit: -3 }), snap({ limit: 'many' }), snap({ scrollY: -1 }), 'x'.repeat(2000)]) {
    assert.equal(state.parseCatalogSnapshot(raw, expected), null, String(raw).slice(0, 20))
  }
  // Never more than the catalog has, never an unbounded render, always whole pages.
  assert.equal(state.parseCatalogSnapshot(snap({ limit: 10 }), expected).limit, 16)
  assert.equal(state.parseCatalogSnapshot(snap({ limit: 1e9 }), { ...expected, available: 10_000 }).limit, 10_000)
  assert.equal(state.parseCatalogSnapshot(snap({ limit: 320 }), { ...expected, available: 2921 }).limit, 320)
  assert.equal(state.parseCatalogSnapshot(snap({ limit: 40 }), { ...expected, available: 7 }).limit, 8)
  assert.equal(state.parseCatalogSnapshot(snap({ limit: 40 }), { ...expected, available: 20 }).limit, 20)
})

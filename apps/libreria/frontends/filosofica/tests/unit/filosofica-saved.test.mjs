import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const book = (id, over = {}) => ({
  id, slug: `filosofica-${id}`, title: `Libro ${id}`, author: 'Autora', publisher: 'Gredos', price: 50000,
  color: '#C2914F', fg: '#1E1A16', stock: 2, variantId: `variant_${id}`, allowBackorder: false, ...over,
})
const entry = (id, created_at, over = {}) => ({
  id: `wli_${id}`, product_id: id, type: 'saved', notify: false, notified_at: null, created_at,
  product: null, origin: 'local', stage: null, interest: false, count: 0, ...over,
})
const saved = (id, savedAt) => ({ ...book(id), savedAt })

const lib = () => createLoader(nextMocks)('modules/filosofica/lib/saved.ts')
const notCalled = async () => { throw new Error('the reducer calls no server action') }
const store = () => createLoader({
  ...nextMocks,
  '@lib/data/wishlist': {
    addToWishlist: notCalled, removeFromWishlist: notCalled, setInterestNotify: notCalled,
    getInterestCounts: notCalled, startWishlistLogin: notCalled,
  },
})('modules/literaria/lib/wishlist-store.tsx')

test('#63: saved books go from the newest to the oldest by created_at', () => {
  const { sortSavedNewestFirst, toSavedBooks } = lib()
  const sorted = sortSavedNewestFirst([
    saved('a', '2026-11-01T10:00:00Z'), saved('b', '2026-11-20T10:00:00Z'),
    saved('c', 'no es fecha'), saved('d', '2026-11-20T10:00:00Z'), saved('e', '2026-11-10T10:00:00Z'),
  ])
  // Same date keeps the server order; an unreadable date goes last.
  assert.deepEqual(sorted.map(b => b.id), ['b', 'd', 'e', 'a', 'c'])

  const books = [book('a', { description: 'Larga' }), book('b'), book('c')]
  const joined = toSavedBooks([
    entry('a', '2026-11-01T10:00:00Z'), entry('b', '2026-11-22T10:00:00Z'), entry('fuera', '2026-11-23T10:00:00Z'),
    entry('c', '2026-11-05T10:00:00Z', { type: 'interest' }), entry('b', '2026-10-01T10:00:00Z'),
  ], books)
  // Only saved rows with a catalog book, once each, as card fields plus the saved date.
  assert.deepEqual(joined.map(b => [b.id, b.savedAt]), [['b', '2026-11-22T10:00:00Z'], ['a', '2026-11-01T10:00:00Z']])
  assert.equal(joined[1].description, undefined)
  assert.equal(joined[1].price, 50000)
})

test('#63: the three states: signed out, signed in and empty, signed in with books', () => {
  const { savedViewState } = lib()
  const books = [saved('b', '2026-11-22T10:00:00Z'), saved('a', '2026-11-01T10:00:00Z')]
  const ids = new Set(['a', 'b'])
  assert.deepEqual(savedViewState({ signedIn: false, books, savedIds: ids, known: true }), { kind: 'signed-out' })
  assert.deepEqual(savedViewState({ signedIn: true, books: [], savedIds: new Set(), known: true }), { kind: 'empty' })
  assert.deepEqual(savedViewState({ signedIn: true, books, savedIds: ids, known: true }).books.map(b => b.id), ['b', 'a'])
  // A removed heart takes the book out; removing the last one leaves the empty state.
  assert.deepEqual(savedViewState({ signedIn: true, books, savedIds: new Set(['a']), known: true }).books.map(b => b.id), ['a'])
  assert.deepEqual(savedViewState({ signedIn: true, books, savedIds: new Set(), known: true }), { kind: 'empty' })
  // A heart tapped on the home after the server answered: first, since it is the newest.
  const catalog = [book('x'), book('b'), book('y')]
  assert.deepEqual(
    savedViewState({ signedIn: true, books, catalog, savedIds: new Set(['a', 'b', 'x']), known: true }).books.map(b => b.id),
    ['x', 'b', 'a'],
  )
  // Ids unknown: the server's list is shown as it came.
  assert.deepEqual(savedViewState({ signedIn: true, books, savedIds: new Set(), known: false }).books.map(b => b.id), ['b', 'a'])
  assert.deepEqual(savedViewState({ signedIn: true, books: [], savedIds: new Set(), known: false }), { kind: 'empty' })
})

test('#63: the tile counts the books the view shows, only signed in', () => {
  const { savedCount, savedViewState } = lib()
  const books = [saved('b', '2026-11-22T10:00:00Z'), saved('a', '2026-11-01T10:00:00Z')]
  assert.equal(savedCount(savedViewState({ signedIn: true, books, savedIds: new Set(['a', 'b']), known: true })), 2)
  assert.equal(savedCount(savedViewState({ signedIn: false, books, savedIds: new Set(['a', 'b']), known: true })), 0)
  assert.equal(savedCount(savedViewState({ signedIn: true, books: [], savedIds: new Set(), known: true })), 0)

  // Ids the store does not sell are not counted; a heart tapped on the home is.
  const wishlist = { signedIn: true, state: { saved: new Set(['a', 'x', 'de-otra-tienda']), known: true } }
  const { useSavedCount } = createLoader({ ...nextMocks, '@modules/literaria/lib/wishlist-store': { useWishlist: () => wishlist } })('modules/filosofica/lib/use-saved-count.ts')
  assert.equal(useSavedCount(books, [book('x'), book('y')]), 2)
  assert.equal(useSavedCount(null), 0)
  wishlist.signedIn = false
  assert.equal(useSavedCount(books, [book('x')]), 0)
})

const cardMock = { __esModule: true, default: ({ book: b, index, countryCode }) => h('article', { 'data-book': b.id, 'data-index': index, 'data-country': countryCode }, b.title) }

const renderView = async (wishlist, props) => {
  const seeds = []
  const { default: SavedView } = createLoader({
    ...nextMocks,
    '@modules/literaria/lib/wishlist-store': { useWishlist: () => ({ seed: lists => seeds.push(lists), ...wishlist }) },
    '../BookCard': cardMock,
  })('modules/filosofica/components/home/SavedView.tsx')
  return { html: await renderHtml(h(SavedView, { countryCode: 'co', ...props })), seeds }
}

test('#63: signed out, the view shows only «Iniciar sesión →»', async () => {
  const { html } = await renderView({ signedIn: false, state: { saved: new Set(), known: true } }, { books: null })
  assert.match(html, /<h2 id="mn-saved-title" class="mn-row__title">Mis guardados<\/h2>/)
  assert.match(html, /<a href="\/account" class="mn-saved__cta" data-cursor="Entrar">Iniciar sesión →<\/a>/)
  assert.doesNotMatch(html, /Sin guardados|data-book|Ver en mi cuenta/)
})

test('#63: signed in without books, the view says «Sin guardados.»', async () => {
  const { html } = await renderView({ signedIn: true, state: { saved: new Set(), known: true } }, { books: [] })
  assert.match(html, /<div class="mn-saved__empty"><p>Sin guardados\.<\/p><\/div>/)
  assert.doesNotMatch(html, /Iniciar sesión|data-book|Ver en mi cuenta/)
})

test('#63: with books, a numbered card grid from the newest and a link to the account', async () => {
  const books = [saved('b', '2026-11-22T10:00:00Z'), saved('a', '2026-11-01T10:00:00Z')]
  const { html } = await renderView({ signedIn: true, state: { saved: new Set(['a', 'b']), known: true } }, { books })
  assert.match(html, /<div class="mn-grid__books"><article data-book="b" data-index="0" data-country="co">Libro b<\/article><article data-book="a" data-index="1" data-country="co">Libro a<\/article><\/div>/)
  assert.match(html, /<a href="\/account\/saved" class="vt-row__all"[^>]*>Ver en mi cuenta →<\/a>/)
  assert.doesNotMatch(html, /Iniciar sesión|Sin guardados/)
})

test('#63: removing ♡ takes the book out at once and a refused request brings it back', async () => {
  const { wishlistReducer, emptyWishlistState } = store()
  const books = [saved('b', '2026-11-22T10:00:00Z'), saved('a', '2026-11-01T10:00:00Z')]
  const hydrated = wishlistReducer(emptyWishlistState(), { type: 'hydrate', ids: { saved: ['a', 'b'], interest: [] }, signedIn: true })
  const removing = wishlistReducer(hydrated, { type: 'start', list: 'saved', id: 'b', on: false })
  const during = await renderView({ signedIn: true, state: removing }, { books })
  assert.doesNotMatch(during.html, /data-book="b"/)
  assert.match(during.html, /data-book="a" data-index="0"/)

  const rolledBack = wishlistReducer(removing, { type: 'rollback', list: 'saved', id: 'b', on: false })
  const after = await renderView({ signedIn: true, state: rolledBack }, { books })
  assert.match(after.html, /data-book="b" data-index="0".*data-book="a" data-index="1"/)
})

test('#63: the view reads the wishlist provider and never the browser storage', () => {
  const sources = ['components/home/SavedView.tsx', 'lib/saved.ts', 'lib/saved-data.ts', 'lib/use-saved-count.ts']
    .map(file => readFileSync(new URL(`../../src/modules/filosofica/${file}`, import.meta.url), 'utf8'))
  for (const source of sources) assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB/)
})

test('#63: the server loader joins the first wishlist page with the catalog', async () => {
  const calls = []
  let page = { items: [entry('a', '2026-11-01T10:00:00Z'), entry('b', '2026-11-22T10:00:00Z')], count: 2, offset: 0, limit: 100 }
  const load = () => createLoader({
    ...nextMocks,
    '@lib/data/wishlist': { getWishlist: async type => { calls.push(type); if (page instanceof Error) throw page; return page } },
    '@modules/literaria/lib/data': { listBooksByIds: async (ids, country) => { calls.push([ids, country]); return [book('a'), book('b')] } },
  })('modules/filosofica/lib/saved-data.ts')
  const { loadSavedBooks } = load()
  assert.deepEqual((await loadSavedBooks('co')).map(b => b.id), ['b', 'a'])
  assert.deepEqual(calls, ['saved', [['a', 'b'], 'co']])

  page = null
  assert.equal(await loadSavedBooks('co'), null)

  page = new Error('down')
  const warn = console.warn
  console.warn = () => {}
  try { assert.deepEqual(await loadSavedBooks('co'), []) } finally { console.warn = warn }
})

test('#63: the saved view follows the design: italic empty text, faceted button, the shared grid', () => {
  const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')
  assert.match(css, /\.mn-saved__empty p \{[^}]*font-style: italic/)
  assert.match(css, /\.mn-saved__cta \{[^}]*background: var\(--facet-shade\), var\(--accent\)/)
  // The grid and its two phone columns are the categories' ones, not a copy.
  assert.match(css, /@media \(max-width: 860px\) \{\s*\.mn-grid__books \{ grid-template-columns: repeat\(2, 1fr\); \}/)
  assert.doesNotMatch(css, /\.mn-saved \.mn-grid__books|\.mn-saved \.mn-row__title/)
})

test('#63: while the ids are unknown, the server list seeds the provider so a removal still shows', () => {
  const books = [saved('b', '2026-11-22T10:00:00Z'), saved('a', '2026-11-01T10:00:00Z')]
  const seeds = []
  const writes = []
  const mockReact = { ...React, useState: initial => [initial, value => writes.push(value)], useEffect: fn => fn() }
  const { default: SavedView } = createLoader({
    ...nextMocks, react: mockReact, '../BookCard': cardMock,
    '@modules/literaria/lib/wishlist-store': { useWishlist: () => ({ signedIn: true, state: { saved: new Set(), known: false }, seed: lists => seeds.push(lists) }) },
  })('modules/filosofica/components/home/SavedView.tsx')
  SavedView({ books, countryCode: 'co' })
  assert.deepEqual(seeds, [{ saved: ['b', 'a'] }])
  assert.deepEqual(writes, [true])
  SavedView({ books: null, countryCode: 'co' })
  assert.deepEqual(seeds[1], { saved: [] })
})

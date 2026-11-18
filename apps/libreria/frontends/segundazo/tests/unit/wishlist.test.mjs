import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createLoader, nextMocks } from '../support/load.mjs'

const notCalled = async () => { throw new Error('server actions are not called by the reducer') }
const load = createLoader({
  ...nextMocks,
  '@lib/data/wishlist': { saveBook: notCalled, unsaveBook: notCalled, startWishlistLogin: notCalled },
})
const { wishlistReducer, emptyWishlistState, wishlistKey } = load('modules/literaria/lib/wishlist-store.tsx')
const { INTEREST_ENABLED, safeReturnTo, withWishlistResult, parseWishlistPending } = load('lib/wishlist-config.ts')
const src = new URL('../../src', import.meta.url).pathname

const hydrated = (ids = { saved: ['p1'], interest: [] }) =>
  wishlistReducer(emptyWishlistState(), { type: 'hydrate', ids })

test('Segundazo: no import interest list, only «Guardados»', () => {
  assert.equal(INTEREST_ENABLED, false)
  assert.equal(fs.existsSync(path.join(src, 'modules/literaria/components/InterestButton.tsx')), false)
  assert.equal(fs.existsSync(path.join(src, 'modules/literaria/components/WishlistButton.tsx')), false)
  const menu = fs.readFileSync(path.join(src, 'modules/account/templates/account-layout.tsx'), 'utf8')
  assert.doesNotMatch(menu, /import-interest|Quiero que lo traigan/)
  const modal = fs.readFileSync(path.join(src, 'modules/literaria/components/WishModal.tsx'), 'utf8')
  assert.doesNotMatch(modal, /Me interesa|prioricemos/)
  const route = fs.readFileSync(path.join(src, 'app/[countryCode]/(main)/account/@dashboard/import-interest/page.tsx'), 'utf8')
  assert.match(route, /redirect\("\/account\/saved"\)/)
})

test('wishlist reducer: hydrates saved ids', () => {
  const state = hydrated()
  assert.deepEqual([...state.saved], ['p1'])
  assert.equal(wishlistReducer(state, { type: 'hydrate', ids: null }).saved.size, 0)
})

test('wishlist reducer: an optimistic save is applied at once and kept on commit', () => {
  const started = wishlistReducer(hydrated(), { type: 'start', list: 'saved', id: 'p3', on: true })
  assert.ok(started.saved.has('p3'))
  assert.ok(started.inFlight.has(wishlistKey('saved', 'p3')))
  const done = wishlistReducer(started, { type: 'commit', list: 'saved', id: 'p3' })
  assert.ok(done.saved.has('p3'))
  assert.equal(done.inFlight.size, 0)
})

test('wishlist reducer: a failed change is rolled back', () => {
  const removed = wishlistReducer(hydrated(), { type: 'start', list: 'saved', id: 'p1', on: false })
  assert.ok(!removed.saved.has('p1'))
  const back = wishlistReducer(removed, { type: 'rollback', list: 'saved', id: 'p1', on: false })
  assert.ok(back.saved.has('p1'))
  assert.equal(back.inFlight.size, 0)
})

test('wishlist reducer: a second toggle while one is in flight is ignored', () => {
  const first = wishlistReducer(hydrated(), { type: 'start', list: 'saved', id: 'p3', on: true })
  const second = wishlistReducer(first, { type: 'start', list: 'saved', id: 'p3', on: false })
  assert.equal(second, first)
  const stray = wishlistReducer(hydrated(), { type: 'rollback', list: 'saved', id: 'p9', on: true })
  assert.ok(!stray.saved.has('p9'))
})

test('wishlist reducer: unreadable ids keep the list and let the account page seed it', () => {
  const unknown = wishlistReducer(hydrated(), { type: 'hydrate', ids: null, signedIn: true })
  assert.equal(unknown.known, false)
  assert.deepEqual([...unknown.saved], ['p1'])
  const seeded = wishlistReducer(unknown, { type: 'seed', saved: ['p7'] })
  assert.ok(seeded.saved.has('p7'))
  const known = wishlistReducer(seeded, { type: 'hydrate', ids: { saved: [], interest: [] }, signedIn: true })
  assert.equal(known.known, true)
  assert.equal(wishlistReducer(known, { type: 'seed', saved: ['p7'] }), known)
})

test('wishlist reducer: a snapshot never overrides a request still on the way', () => {
  const started = wishlistReducer(hydrated(), { type: 'start', list: 'saved', id: 'p3', on: true })
  const refreshed = wishlistReducer(started, { type: 'hydrate', ids: { saved: ['p1'], interest: [] } })
  assert.ok(refreshed.saved.has('p3'))
})

test('returnTo: only same-origin paths survive the Google round trip', () => {
  assert.equal(safeReturnTo('/producto/abc?x=1'), '/producto/abc?x=1')
  for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'evil', '', '/a\nb', null, 42, '/' + 'a'.repeat(2001)]) {
    assert.equal(safeReturnTo(bad), '/account/saved', String(bad))
  }
  assert.equal(safeReturnTo('//x', '/'), '/')
})

test('returnTo: the outcome replaces stale wl params and stays on the same origin', () => {
  assert.equal(withWishlistResult('/producto/a?wl=error&wl_pid=old&q=1', 'saved', 'prod_1'), '/producto/a?q=1&wl=saved&wl_pid=prod_1')
  assert.equal(withWishlistResult('//evil.example', 'saved', 'p'), '/account/saved?wl=saved&wl_pid=p')
})

test('pending cookie: malformed values are ignored, returnTo is re-validated and interest becomes a save', () => {
  assert.equal(parseWishlistPending(undefined), null)
  assert.equal(parseWishlistPending('{nope'), null)
  assert.equal(parseWishlistPending(JSON.stringify({ productId: 'p', type: 'order' })), null)
  assert.deepEqual(parseWishlistPending(JSON.stringify({ productId: 'p', type: 'interest', returnTo: '//evil' })),
    { productId: 'p', type: 'saved', notify: true, returnTo: '/account/saved' })
})

test('copy: wishlist texts never say «pedido»', () => {
  const files = [
    'modules/literaria/components/SaveButton.tsx',
    'modules/literaria/components/WishModal.tsx',
    'modules/literaria/components/Toast.tsx',
    'modules/literaria/lib/wishlist-store.tsx',
    'modules/literaria/lib/account-lists.ts',
    'modules/literaria/templates/account/AccountSaved.tsx',
    'lib/data/wishlist.ts',
    'lib/wishlist-config.ts',
    'app/[countryCode]/(main)/account/@dashboard/saved/page.tsx',
    'app/[countryCode]/(main)/account/@dashboard/import-interest/page.tsx',
  ]
  for (const file of files) {
    const text = fs.readFileSync(path.join(src, file), 'utf8')
    assert.doesNotMatch(text, /pedid[oa]s?/i, file)
  }
})

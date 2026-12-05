import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createLoader, nextMocks } from '../support/load.mjs'

const notCalled = async () => { throw new Error('server actions are not called by the reducer') }
const load = createLoader({
  ...nextMocks,
  '@lib/data/wishlist': {
    addToWishlist: notCalled, removeFromWishlist: notCalled, setInterestNotify: notCalled,
    getInterestCounts: notCalled, startWishlistLogin: notCalled,
  },
})
const { wishlistReducer, emptyWishlistState, interestCountOf, wishlistKey, toWishBook } = load('modules/literaria/lib/wishlist-store.tsx')
const { safeReturnTo, withWishlistResult, parseWishlistPending } = load('lib/wishlist-config.ts')

const hydrated = (ids = { saved: ['p1'], interest: [{ product_id: 'p2', notify: false }] }) =>
  wishlistReducer(emptyWishlistState(), { type: 'hydrate', ids })

test('wishlist reducer: hydrates saved ids and interest notices', () => {
  const state = hydrated()
  assert.deepEqual([...state.saved], ['p1'])
  assert.equal(state.interest.get('p2'), false)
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
  // A rollback without a matching request changes nothing either.
  const stray = wishlistReducer(hydrated(), { type: 'rollback', list: 'saved', id: 'p9', on: true })
  assert.ok(!stray.saved.has('p9'))
})

test('wishlist reducer: interest count is the server number plus the optimistic +1', () => {
  let state = wishlistReducer(hydrated(), { type: 'counts', counts: { p4: 6 } })
  assert.equal(interestCountOf(state, 'p4'), 6)
  assert.equal(interestCountOf(state, 'unknown'), null)
  state = wishlistReducer(state, { type: 'start', list: 'interest', id: 'p4', on: true, notify: true })
  assert.equal(interestCountOf(state, 'p4'), 7)
  assert.equal(state.interest.get('p4'), true)
  // A stale count arriving mid-request must not undo the +1.
  state = wishlistReducer(state, { type: 'counts', counts: { p4: 6 } })
  assert.equal(interestCountOf(state, 'p4'), 7)
  state = wishlistReducer(state, { type: 'commit', list: 'interest', id: 'p4', count: 7 })
  assert.equal(interestCountOf(state, 'p4'), 7)
  assert.equal(state.countDelta.size, 0)
})

test('wishlist reducer: a late count never overwrites a newer one, and an empty answer changes nothing', () => {
  let state = wishlistReducer(hydrated(), { type: 'start', list: 'interest', id: 'p5', on: true, notify: true })
  state = wishlistReducer(state, { type: 'commit', list: 'interest', id: 'p5', count: 4 })
  state = wishlistReducer(state, { type: 'counts', counts: { p5: 3 } })
  assert.equal(interestCountOf(state, 'p5'), 4)
  assert.equal(wishlistReducer(state, { type: 'counts', counts: {} }), state)
  assert.equal(wishlistReducer(state, { type: 'counts', counts: { p5: 9 } }), state)
})

test('wishlist reducer: unreadable ids keep the lists and let the account pages seed them', () => {
  const unknown = wishlistReducer(hydrated(), { type: 'hydrate', ids: null, signedIn: true })
  assert.equal(unknown.known, false)
  assert.deepEqual([...unknown.saved], ['p1'])
  const seeded = wishlistReducer(unknown, { type: 'seed', saved: ['p7'], interest: [{ product_id: 'p8', notify: false }] })
  assert.ok(seeded.saved.has('p7'))
  assert.equal(seeded.interest.get('p8'), false)
  // A real snapshot wins, and seeding stops once the ids are known.
  const known = wishlistReducer(seeded, { type: 'hydrate', ids: { saved: [], interest: [] }, signedIn: true })
  assert.equal(known.known, true)
  assert.equal(wishlistReducer(known, { type: 'seed', saved: ['p7'] }), known)
  assert.equal(wishlistReducer(seeded, { type: 'hydrate', ids: null }).saved.size, 0)
})

test('wishlist reducer: rolling back interest restores count and notice', () => {
  let state = wishlistReducer(hydrated(), { type: 'counts', counts: { p2: 3 } })
  state = wishlistReducer(state, { type: 'start', list: 'interest', id: 'p2', on: false })
  assert.equal(interestCountOf(state, 'p2'), 2)
  state = wishlistReducer(state, { type: 'rollback', list: 'interest', id: 'p2', on: false, notify: false })
  assert.equal(interestCountOf(state, 'p2'), 3)
  assert.equal(state.interest.get('p2'), false)
})

test('wishlist reducer: a snapshot never overrides a request still on the way', () => {
  const started = wishlistReducer(hydrated(), { type: 'start', list: 'saved', id: 'p3', on: true })
  const refreshed = wishlistReducer(started, { type: 'hydrate', ids: { saved: ['p1'], interest: [] } })
  assert.ok(refreshed.saved.has('p3'))
})

test('wishlist reducer: the notice toggle only applies to books of interest', () => {
  const state = hydrated()
  assert.equal(wishlistReducer(state, { type: 'notify', id: 'p2', notify: true }).interest.get('p2'), true)
  assert.equal(wishlistReducer(state, { type: 'notify', id: 'p1', notify: true }), state)
})

test('wishlist reducer: conversion and sparse snapshots use explicit public defaults', () => {
  assert.deepEqual(toWishBook({ id: 'p', title: 'Libro', author: 'Ana' }), {
    id: 'p', title: 'Libro', author: 'Ana', coverUrl: undefined, color: undefined, fg: undefined,
    origin: null, importStage: null, interestAllowed: false,
  })
  assert.equal(wishlistReducer(emptyWishlistState(), { type: 'hydrate', ids: null, signedIn: false }).known, true)
  const unknown = wishlistReducer(hydrated(), { type: 'hydrate', ids: null, signedIn: true })
  assert.equal(wishlistReducer(unknown, { type: 'hydrate', ids: null, signedIn: true }), unknown)
  assert.equal(wishlistReducer(unknown, { type: 'seed' }), unknown)
})

test('wishlist reducer: in-flight saved and interest choices win every snapshot race', () => {
  let savedOff = wishlistReducer(hydrated(), { type: 'start', list: 'saved', id: 'p1', on: false })
  savedOff = wishlistReducer(savedOff, { type: 'hydrate', ids: { saved: ['p1'], interest: [] } })
  assert.equal(savedOff.saved.has('p1'), false)

  let interestOn = wishlistReducer(hydrated(), { type: 'start', list: 'interest', id: 'p3', on: true, notify: false })
  interestOn = wishlistReducer(interestOn, { type: 'hydrate', ids: { saved: [], interest: [] } })
  assert.equal(interestOn.interest.get('p3'), false)

  let interestOff = wishlistReducer(hydrated(), { type: 'start', list: 'interest', id: 'p2', on: false })
  interestOff = wishlistReducer(interestOff, { type: 'hydrate', ids: { saved: [], interest: [{ product_id: 'p2', notify: true }] } })
  assert.equal(interestOff.interest.has('p2'), false)
})

test('wishlist reducer: invalid counts are ignored and displayed totals never become negative', () => {
  const initial = wishlistReducer(hydrated(), { type: 'counts', counts: { p2: 0, invalid: 'many' } })
  assert.equal(initial.counts.has('invalid'), false)
  const removing = wishlistReducer(initial, { type: 'start', list: 'interest', id: 'p2', on: false })
  assert.equal(interestCountOf(removing, 'p2'), 0)
  const restored = wishlistReducer(removing, { type: 'rollback', list: 'interest', id: 'p2', on: false, notify: false })
  assert.equal(restored.countDelta.has('p2'), false)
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
  assert.equal(withWishlistResult('//evil.example', 'interest', 'p'), '/account/saved?wl=interest&wl_pid=p')
})

test('pending cookie: malformed values are ignored and returnTo is re-validated', () => {
  assert.equal(parseWishlistPending(undefined), null)
  assert.equal(parseWishlistPending('{nope'), null)
  assert.equal(parseWishlistPending(JSON.stringify({ productId: 'p', type: 'order' })), null)
  assert.deepEqual(parseWishlistPending(JSON.stringify({ productId: 'p', type: 'interest', returnTo: '//evil' })),
    { productId: 'p', type: 'interest', notify: true, returnTo: '/account/saved' })
  assert.equal(parseWishlistPending(JSON.stringify({ productId: 'p', type: 'interest', notify: false })).notify, false)
})

test('copy: interest and wishlist texts never say «pedido»', () => {
  const src = new URL('../../src', import.meta.url).pathname
  const files = [
    'modules/literaria/components/InterestButton.tsx',
    'modules/literaria/components/SaveButton.tsx',
    'modules/literaria/components/WishModal.tsx',
    'modules/literaria/components/Toast.tsx',
    'modules/literaria/components/OriginTag.tsx',
    'modules/literaria/lib/wishlist-store.tsx',
    'modules/literaria/lib/account-lists.ts',
    'modules/literaria/templates/account/AccountSaved.tsx',
    'modules/literaria/templates/account/AccountImportInterest.tsx',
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

test('catalog: origin, stage and interest come only from the backend report', async () => {
  const product = { id: 'p1', title: 'Libro', handle: 'libro', metadata: { catalog_sync_status: 'ready', erpnext_supply_origin: 'import' },
    variants: [{ id: 'v1', sku: '9788433950819', inventory_quantity: 0, allow_backorder: true, calculated_price: { calculated_amount: 10000, currency_code: 'cop' } }] }
  const asked = []
  const origins = { p1: { origin: 'import', stage: 'local', interest: false } }
  const { getBookByHandle } = createLoader({
    '@lib/data/products': { listProducts: async () => ({ response: { products: [product] } }), listBookOrigins: async ids => { asked.push(ids); return origins } },
    '../data/medusa-client': {},
  })('modules/literaria/lib/data.ts')
  const book = await getBookByHandle('libro', 'co')
  assert.deepEqual(asked, [['p1']])
  assert.deepEqual([book.origin, book.importStage, book.interestAllowed], ['import', 'local', false])
  // Without a report nothing is guessed from metadata, so no interest is offered.
  delete origins.p1
  const { productToBook } = createLoader()('modules/literaria/lib/book-adapter.ts')
  const unreported = productToBook(product)
  assert.deepEqual([unreported.origin, unreported.importStage, unreported.interestAllowed], [null, null, false])
})

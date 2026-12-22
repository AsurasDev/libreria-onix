import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const book = { id: 'p1', title: 'Libro', author: 'Ana', origin: 'import', interestAllowed: true }

const setup = ({ customer = { firstName: 'Ana' }, ids = { saved: [], interest: [] }, addResult = { ok: true, interestCount: 4 }, addError = null, removeResult = { ok: true, interestCount: 2 }, notifyResult = { ok: true }, loginError = null, countResult = { p1: 3 }, search = '' } = {}) => {
  let stateIndex = 0
  const stateValues = [null, null, []], stateCurrent = [...stateValues]
  const stateWrites = [], dispatches = [], calls = [], replacements = [], captures = [], restores = [], effects = [], timers = []
  const useState = initial => {
    const index = stateIndex++
    if (stateCurrent[index] === undefined) stateCurrent[index] = initial
    return [stateCurrent[index], next => { stateCurrent[index] = typeof next === 'function' ? next(stateCurrent[index]) : next; stateWrites.push([index, stateCurrent[index]]) }]
  }
  const useReducer = (reducer, initial, init) => [init(initial), action => dispatches.push(action)]
  const useRef = initial => ({ current: initial })
  const previousWindow = globalThis.window, previousDocument = globalThis.document, previousTimeout = globalThis.setTimeout
  globalThis.window = { location: { pathname: '/producto/libro', search, hash: '#detalle' } }
  globalThis.document = { activeElement: { id: 'active' }, body: { id: 'body' } }
  globalThis.setTimeout = (fn, delay) => { const timer = { fn, delay }; timers.push(timer); return timer }
  const module = createLoader({
    react: { ...React, useState, useReducer, useRef, useCallback: fn => fn, useMemo: fn => fn(), useEffect: fn => { effects.push(fn); fn() } },
    'next/navigation': { useRouter: () => ({ replace: (...args) => replacements.push(args) }), usePathname: () => '/producto/libro' },
    '@lib/data/wishlist': {
      addToWishlist: async (...args) => { calls.push(['add', ...args]); if (addError) throw addError; return addResult },
      removeFromWishlist: async (...args) => { calls.push(['remove', ...args]); return removeResult },
      setInterestNotify: async (...args) => { calls.push(['notify', ...args]); return notifyResult },
      getInterestCounts: async idsToGet => { calls.push(['counts', idsToGet]); return countResult },
      startWishlistLogin: async payload => { calls.push(['login', payload]); if (loginError) throw loginError },
    },
    '@lib/wishlist-config': { INTEREST_COUNT_DISPLAY: 'always', INTEREST_ENABLED: true, WISHLIST_MODEL: 'C' },
    './opener-tracker': { createOpenerTracker: () => ({ capture: (...args) => captures.push(args) }), restoreOnClose: (...args) => restores.push(args) },
    '../components/WishModal': { __esModule: true, default: () => h('div', null, 'modal') },
    '../components/Toast': { __esModule: true, default: ({ toasts }) => h('div', null, `toasts-${toasts.length}`) },
  })('modules/literaria/lib/wishlist-store.tsx')
  const tree = module.WishlistProvider({ customer, ids, children: h('span', null, 'child') })
  return { module, value: tree.props.value, tree, stateWrites, dispatches, calls, replacements, captures, restores, effects, timers, restoreGlobals: () => { globalThis.window = previousWindow; globalThis.document = previousDocument; globalThis.setTimeout = previousTimeout } }
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() }

test('provider exposes hydrated selectors, registration, seeding and batched counts', async () => {
  const x = setup({ ids: { saved: ['p1'], interest: [{ product_id: 'p2', notify: false }] } })
  try {
    assert.equal(x.value.ready, true)
    assert.equal(x.value.signedIn, true)
    assert.equal(x.value.customerName, 'Ana')
    assert.equal(x.value.isSaved('p1'), true)
    assert.equal(x.value.isInterested('p2'), true)
    x.value.register(book)
    x.value.seed({ saved: ['p3'] })
    x.value.requestCounts(['p1', '', 'p1', 'p2'])
    assert.ok(x.dispatches.some(action => action.type === 'seed'))
    assert.equal(x.timers[0].delay, 0)
    await x.timers[0].fn()
    assert.deepEqual(x.calls.find(call => call[0] === 'counts')[1], ['p1', 'p2'])
    assert.ok(x.dispatches.some(action => action.type === 'counts'))
  } finally { x.restoreGlobals() }
})

test('signed-out toggles open authentication and login preserves the current return path', async () => {
  const x = setup({ customer: null, ids: null })
  try {
    x.value.toggleSave(book, { id: 'save-button' })
    x.value.toggleInterest(book, { id: 'interest-button' })
    assert.ok(x.stateWrites.some(([, value]) => value?.step === 'auth' && value.list === 'saved'))
    assert.ok(x.stateWrites.some(([, value]) => value?.step === 'auth' && value.list === 'interest'))
    assert.equal(x.captures.length, 2)
    await x.value.login(book, 'saved', true)
    assert.deepEqual(x.calls.find(call => call[0] === 'login')[1], { productId: 'p1', type: 'saved', notify: true, returnTo: '/producto/libro' })
  } finally { x.restoreGlobals() }
})

test('signed-in save and interest toggles dispatch optimistic commits and user feedback', async () => {
  const x = setup()
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.calls.some(call => call[0] === 'add' && call[2] === 'saved'))
    assert.ok(x.dispatches.some(action => action.type === 'start' && action.list === 'saved'))
    assert.ok(x.dispatches.some(action => action.type === 'commit' && action.list === 'saved'))
    assert.ok(x.stateWrites.some(([, value]) => value?.step === 'question'))
    x.value.toggleInterest(book)
    await settle()
    assert.ok(x.calls.some(call => call[0] === 'add' && call[2] === 'interest'))
    assert.ok(x.stateWrites.some(([, value]) => value?.step === 'confirm'))
    x.value.justSaved()
    x.value.closeModal()
    x.value.showToast({ message: 'Hecho' })
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.length > 0))
  } finally { x.restoreGlobals() }
})

test('failed wishlist operations rollback, request login, restore notices and report login errors', async () => {
  let x = setup({ addResult: { ok: false, loginRequired: true }, ids: { saved: [], interest: [{ product_id: 'p1', notify: false }] }, notifyResult: { ok: false, error: 'no' }, loginError: new Error('offline') })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.dispatches.some(action => action.type === 'rollback'))
    assert.ok(x.stateWrites.some(([, value]) => value?.step === 'auth'))
    x.value.setNotify('p1', true)
    await settle()
    assert.ok(x.dispatches.filter(action => action.type === 'notify').length >= 2)
    await x.value.login(book, 'saved', true)
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.tone === 'error')))
  } finally { x.restoreGlobals() }

  x = setup({ addResult: { ok: false, error: 'No disponible' } })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.message === 'No disponible')))
  } finally { x.restoreGlobals() }
})

test('redirect-shaped login errors are rethrown and URL replay removes control parameters', async () => {
  const redirect = Object.assign(new Error('redirect'), { digest: 'NEXT_REDIRECT;test' })
  let x = setup({ loginError: redirect })
  try { await assert.rejects(x.value.login(book, 'saved', true), error => error === redirect) } finally { x.restoreGlobals() }
  x = setup({ search: '?wl=error&wl_pid=p1&q=uno' })
  try {
    assert.equal(x.replacements[0][0], '/producto/libro?q=uno#detalle')
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.tone === 'error')))
  } finally { x.restoreGlobals() }
})

test('signed-in removals use the delete action and ignore repeated in-flight toggles', async () => {
  let x = setup({ ids: { saved: ['p1'], interest: [] } })
  try {
    x.value.toggleSave(book)
    x.value.toggleSave(book)
    await settle()
    assert.equal(x.calls.filter(call => call[0] === 'remove').length, 1)
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.message.includes('Quitado'))))
  } finally { x.restoreGlobals() }

  x = setup({ ids: { saved: [], interest: [{ product_id: 'p1', notify: true }] } })
  try {
    x.value.toggleInterest(book)
    await settle()
    assert.ok(x.calls.some(call => call[0] === 'remove' && call[2] === 'interest'))
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.message.includes('interés'))))
  } finally { x.restoreGlobals() }
})

test('transport exceptions rollback and notice no-ops avoid server requests', async () => {
  const x = setup({ addError: new Error('network'), ids: { saved: [], interest: [{ product_id: 'p1', notify: false }] } })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.dispatches.some(action => action.type === 'rollback'))
    assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.tone === 'error')))
    x.value.setNotify('missing', true)
    x.value.setNotify('p1', false)
    await settle()
    assert.equal(x.calls.filter(call => call[0] === 'notify').length, 0)
  } finally { x.restoreGlobals() }
})

test('count requests are split at one hundred and are not scheduled twice', async () => {
  const countResult = Object.fromEntries(Array.from({ length: 105 }, (_, id) => [`p${id}`, id]))
  const x = setup({ countResult })
  try {
    const ids = Array.from({ length: 105 }, (_, id) => `p${id}`)
    x.value.requestCounts(ids)
    x.value.requestCounts(ids)
    assert.equal(x.timers.length, 1)
    await x.timers[0].fn()
    assert.deepEqual(x.calls.filter(call => call[0] === 'counts').map(call => call[1].length), [100, 5])
  } finally { x.restoreGlobals() }
})

test('signed-in replay confirms saved and interest results while signed-out replay only cleans the URL', () => {
  for (const [result, ids, step] of [
    // Literaria closes a save made after signing in with the "saved" step; the other stores use a toast.
    ['saved', { saved: ['p1'], interest: [] }, process.cwd().endsWith('/literaria') ? 'saved' : null],
    ['interest', { saved: [], interest: [{ product_id: 'p1', notify: true }] }, 'confirm'],
  ]) {
    const x = setup({ ids, search: `?wl=${result}&wl_pid=p1` })
    try {
      if (step) assert.ok(x.stateWrites.some(([, value]) => value?.step === step))
      else assert.ok(x.stateWrites.some(([index, value]) => index === 2 && value.some(item => item.message.includes('Guardado'))))
      assert.equal(x.replacements[0][0], '/producto/libro#detalle')
    } finally { x.restoreGlobals() }
  }
  const signedOut = setup({ customer: null, ids: null, search: '?wl=saved&wl_pid=p1' })
  try {
    assert.equal(signedOut.replacements.length, 1)
    assert.equal(signedOut.stateWrites.some(([, value]) => value?.step), false)
  } finally { signedOut.restoreGlobals() }
})

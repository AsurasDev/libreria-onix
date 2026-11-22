import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader } from '../support/load.mjs'
const h = React.createElement
const book = { id: 'p1', title: 'Usado' }

const setup = ({ customer = { firstName: 'Ana' }, ids = { saved: [] }, result = { ok: true }, loginError = null, search = '', hash = '', modal = null } = {}) => {
  let stateIndex = 0
  const current = [modal, null, []], writes = [], dispatches = [], calls = [], replacements = [], timers = [], toastProps = []
  const useState = initial => { const index = stateIndex++; if (current[index] === undefined) current[index] = initial; return [current[index], next => { current[index] = typeof next === 'function' ? next(current[index]) : next; writes.push([index, current[index]]) }] }
  const previousWindow = globalThis.window, previousDocument = globalThis.document, previousTimeout = globalThis.setTimeout
  globalThis.window = { location: { pathname: '/producto/usado', search, hash } }
  globalThis.document = { activeElement: null, body: {} }
  globalThis.setTimeout = fn => { timers.push(fn); return {} }
  const mod = createLoader({
    react: { ...React, useState, useReducer: (reducer, initial, init) => [init(initial), action => dispatches.push(action)], useRef: initial => ({ current: initial }), useCallback: fn => fn, useMemo: fn => fn(), useEffect: fn => fn() },
    'next/navigation': { useRouter: () => ({ replace: value => replacements.push(value) }), usePathname: () => '/producto/usado' },
    '@lib/data/wishlist': {
      saveBook: async id => { calls.push(['save', id]); if (result instanceof Error) throw result; return result },
      unsaveBook: async id => { calls.push(['unsave', id]); if (result instanceof Error) throw result; return result },
      startWishlistLogin: async payload => { calls.push(['login', payload]); if (loginError) throw loginError },
    },
    './opener-tracker': { createOpenerTracker: () => ({ capture() {} }), restoreOnClose() {} },
    '../components/WishModal': { __esModule: true, default: () => h('div', null, 'modal') },
    '../components/Toast': { __esModule: true, default: props => { toastProps.push(props); return h('div', null, 'toast') } },
  })('modules/literaria/lib/wishlist-store.tsx')
  const tree = mod.WishlistProvider({ customer, ids, children: h('span', null, 'child') })
  const renderedChildren = React.Children.toArray(tree.props.children)
  const toast = renderedChildren.at(-1)
  if (React.isValidElement(toast) && typeof toast.type === 'function') toast.type(toast.props)
  return { value: tree.props.value, writes, dispatches, calls, replacements, timers, toastProps, restore: () => { globalThis.window = previousWindow; globalThis.document = previousDocument; globalThis.setTimeout = previousTimeout } }
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() }

test('Segundazo provider seeds, saves and reports optimistic completion', async () => {
  const x = setup()
  try {
    assert.equal(x.value.signedIn, true)
    x.value.seed(['p2'])
    x.value.toggleSave(book)
    await settle()
    assert.deepEqual(x.calls, [['save', 'p1']])
    assert.ok(x.dispatches.some(action => action.type === 'seed'))
    assert.ok(x.dispatches.some(action => action.type === 'start'))
    assert.ok(x.dispatches.some(action => action.type === 'commit'))
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.length))
  } finally { x.restore() }
})

test('Segundazo provider gates anonymous saves and preserves login return path', async () => {
  const x = setup({ customer: null, ids: null })
  try {
    x.value.toggleSave(book)
    assert.ok(x.writes.some(([, value]) => value?.step === 'auth'))
    await x.value.login(book)
    assert.deepEqual(x.calls[0][1], { productId: 'p1', returnTo: '/producto/usado' })
  } finally { x.restore() }
})

test('Segundazo provider rolls back failures and consumes OAuth outcome parameters', async () => {
  let x = setup({ result: { ok: false, error: 'No disponible' } })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.dispatches.some(action => action.type === 'rollback'))
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => item.tone === 'error')))
  } finally { x.restore() }
  x = setup({ search: '?wl=error&wl_pid=p1&q=uno' })
  try {
    assert.equal(x.replacements[0], '/producto/usado?q=uno')
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => item.tone === 'error')))
  } finally { x.restore() }
})

test('Segundazo login errors are shown except framework redirects', async () => {
  let x = setup({ loginError: new Error('offline') })
  try {
    await x.value.login(book)
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => item.tone === 'error')))
  } finally { x.restore() }
  const redirect = Object.assign(new Error('redirect'), { digest: 'NEXT_REDIRECT;x' })
  x = setup({ loginError: redirect })
  try { await assert.rejects(x.value.login(book), error => error === redirect) } finally { x.restore() }
})

test('Segundazo provider removes saved books and handles login-required and rejected writes', async () => {
  let x = setup({ ids: { saved: ['p1'] } })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.deepEqual(x.calls, [['unsave', 'p1']])
    assert.ok(x.dispatches.some(action => action.type === 'commit'))
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => /Quitado/.test(item.message))))
  } finally { x.restore() }

  x = setup({ result: { ok: false, loginRequired: true } })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.writes.some(([, value]) => value?.step === 'auth'))
  } finally { x.restore() }

  x = setup({ result: new Error('offline') })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.dispatches.some(action => action.type === 'rollback'))
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => /conexión/.test(item.message))))
  } finally { x.restore() }
})

test('Segundazo provider consumes successful, irrelevant and anonymous OAuth outcomes', () => {
  let x = setup({ ids: { saved: ['p1'] }, search: '?wl=saved&wl_pid=p1', hash: '#fragment' })
  try {
    assert.equal(x.replacements[0], '/producto/usado#fragment')
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => /Guardado/.test(item.message))))
    x.value.closeModal()
    x.value.showToast({ message: 'Manual' })
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.some(item => item.message === 'Manual')))
  } finally { x.restore() }

  x = setup({ customer: null, ids: null, search: '?wl=saved&wl_pid=p1' })
  try {
    assert.equal(x.replacements.length, 1)
    assert.equal(x.writes.some(([index, value]) => index === 2 && value.length), false)
  } finally { x.restore() }

  x = setup({ search: '' })
  try { assert.equal(x.replacements.length, 0) } finally { x.restore() }
})

test('Segundazo provider suppresses duplicate writes and routes errors inside an open modal', async () => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  let x = setup({ result: pending })
  try {
    x.value.toggleSave(book)
    x.value.toggleSave(book)
    assert.equal(x.calls.length, 1)
    assert.equal(x.value.isSaved('missing'), false)
    assert.equal(x.value.isPending('missing'), false)
    resolve({ ok: true })
    await settle()
  } finally { x.restore() }

  x = setup({ result: { ok: false }, modal: { step: 'auth', book } })
  try {
    x.value.toggleSave(book)
    await settle()
    assert.ok(x.writes.some(([index, value]) => index === 1 && /actualizar/.test(value)))
  } finally { x.restore() }
})

test('Segundazo provider expires and dismisses toasts and ignores unproved OAuth success', async () => {
  let x = setup({ search: '?wl=saved' })
  try {
    assert.equal(x.writes.some(([index, value]) => index === 2 && value.length), false)
    x.value.showToast({ message: 'Temporal' })
    assert.equal(x.timers.length, 1)
    x.timers[0]()
    x.toastProps[0].onDismiss(1)
    assert.ok(x.writes.filter(([index]) => index === 2).length >= 3)
  } finally { x.restore() }

  x = setup({ search: '?wl=unknown&wl_pid=p1' })
  try { assert.equal(x.writes.some(([index, value]) => index === 2 && value.length), false) } finally { x.restore() }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader } from '../support/load.mjs'

const findAll = (node, predicate, out = []) => {
  if (Array.isArray(node)) { node.forEach(child => findAll(child, predicate, out)); return out }
  if (!React.isValidElement(node)) return out
  if (predicate(node)) out.push(node)
  findAll(node.props.children, predicate, out)
  return out
}

const base = { id: 'p1', title: 'Libro', variantId: 'supplier', stock: 0, allowBackorder: true, price: 50000,
  oldPrice: 60000, origin: 'import', interestAllowed: true, supplyOrigin: 'import' }

const setup = ({ book = base, states, pending = false, fail = false } = {}) => {
  let stateIndex = 0
  const writes = [], effects = [], transitions = [], adds = []
  const initialStates = states ?? [book.variantId, 1, false, null]
  const AddToCart = createLoader({
    react: { ...React,
      useState: initial => { const index = stateIndex++; const current = initialStates[index] ?? initial; return [current, next => writes.push([index, typeof next === 'function' ? next(current) : next])] },
      useEffect: effect => effects.push(effect), useMemo: factory => factory(),
      useTransition: () => [pending, callback => transitions.push(Promise.resolve(callback()))],
    },
    '@lib/data/cart': { addToCart: async payload => { adds.push(payload); if (fail) throw new Error('offline') } },
    '../../components/ImportPriceReference': { __esModule: true, default: ({ book: value }) => React.createElement('i', { 'data-origin': value.supplyOrigin }) },
    '../../components/SaveButton': { __esModule: true, default: () => null }, '../../components/OriginTag': { __esModule: true, default: () => null },
    '../../components/InterestButton': { __esModule: true, default: () => null }, '../../lib/wishlist-store': { toWishBook: value => value },
    '../../lib/delivery': { bookDelivery: value => ({ inStock: value.stock > 0, label: value.stock > 0 ? 'Disponible' : 'Bajo pedido', detail: 'Entrega' }) },
    '../../lib/util': { fmtCOP: value => `COP ${value}` },
  })('modules/literaria/templates/pdp/AddToCart.tsx').default
  return { tree: AddToCart({ book, countryCode: 'co' }), writes, effects, transitions, adds }
}

test('supply alternatives switch identity and reset every transient action state', () => {
  const book = { ...base, supplyOptions: [
    { variantId: 'supplier', supplyType: 'supplier', supplyOrigin: 'import', stock: 0, allowBackorder: true, price: 50000 },
    { variantId: 'local', supplyType: 'local', supplyOrigin: 'domestic', stock: 2, allowBackorder: false, price: 45000 },
    { variantId: 'gone', supplyType: 'supplier', supplyOrigin: 'domestic', stock: 0, allowBackorder: false, price: 40000 },
  ] }
  const x = setup({ book })
  const radios = findAll(x.tree, node => node.props.type === 'radio')
  assert.equal(radios.length, 3)
  assert.equal(radios[0].props.checked, true)
  radios[1].props.onChange()
  assert.deepEqual(x.writes.slice(-4), [[0, 'local'], [1, 1], [2, false], [3, null]])
  const text = JSON.stringify(x.tree)
  assert.match(text, /Celesa · importación/)
  assert.match(text, /Inventario local/)
  assert.match(text, /agotado/)
})

test('unpriced identity and exhausted stock stay disabled without calling the cart action', async () => {
  const x = setup({ book: { ...base, variantId: undefined, allowBackorder: false, stock: 0, oldPrice: undefined } })
  const add = findAll(x.tree, node => node.props.className === 'pdp__add')[0]
  assert.equal(add.props.disabled, true)
  assert.match(JSON.stringify(add.props.children), /No disponible en línea/)
  add.props.onClick()
  await Promise.all(x.transitions)
  assert.deepEqual(x.adds, [])
})

test('cart failures surface a bounded message and pending submissions disable every control', async () => {
  let x = setup({ fail: true })
  findAll(x.tree, node => node.props.className === 'pdp__add')[0].props.onClick()
  await Promise.all(x.transitions)
  assert.ok(x.writes.some(([index, value]) => index === 3 && /No se pudo/.test(value)))

  x = setup({ pending: true })
  assert.equal(findAll(x.tree, node => node.props.className === 'pdp__add')[0].props.disabled, true)
  assert.equal(findAll(x.tree, node => node.props['aria-label'] === 'Aumentar cantidad')[0].props.disabled, true)
  assert.match(JSON.stringify(x.tree), /Añadiendo/)
})

test('successful feedback schedules one bounded reset and cleans its timer', () => {
  const previous = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
  const timers = [], cleared = []
  globalThis.setTimeout = (fn, ms) => { timers.push([fn, ms]); return 17 }
  globalThis.clearTimeout = id => cleared.push(id)
  try {
    const x = setup({ states: [base.variantId, 2, true, null] })
    const cleanup = x.effects[0]()
    assert.equal(timers[0][1], 1600)
    timers[0][0]()
    assert.ok(x.writes.some(([index, value]) => index === 2 && value === false))
    cleanup()
    assert.deepEqual(cleared, [17])
    assert.match(JSON.stringify(x.tree), /Añadido a tu bolsa/)
  } finally { Object.assign(globalThis, previous) }
})

test('the add button needs a sellable identity and enough stock unless backorders are allowed', () => {
  const addButton = x => findAll(x.tree, node => node.props.className === 'pdp__add')[0]
  for (const [name, book, qty, enabled] of [
    ['stocked local copy', { ...base, variantId: 'local', stock: 2, allowBackorder: false }, 2, true],
    ['backorder without stock', { ...base, stock: 0, allowBackorder: true }, 5, true],
    ['stock but no sellable variant', { ...base, variantId: undefined, stock: 2, allowBackorder: false }, 1, false],
    ['more copies than stock', { ...base, variantId: 'local', stock: 2, allowBackorder: false }, 3, false],
    ['sold out', { ...base, variantId: 'local', stock: 0, allowBackorder: false }, 1, false],
  ]) {
    const add = addButton(setup({ book, states: [book.variantId, qty, false, null] }))
    assert.equal(add.props.disabled, !enabled, name)
  }
})

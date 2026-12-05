import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const link = ({ href, children, passHref: _passHref, ...props }) => h('a', { href, ...props }, children)
const clx = (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, enabled]) => enabled).map(([key]) => key)).join(' ')

const item = (id, created, quantity = 1) => ({ id, title: `Title ${id}`, product_title: `Product ${id}`, quantity, created_at: created, thumbnail: `${id}.jpg`, variant: { manage_inventory: true, product: { images: [{ url: 'image' }] } } })

const dropdownSetup = ({ refValue, pathname = '/co/catalogo' } = {}) => {
  let stateIndex = 0
  const writes = [], effects = [], timers = [], cleared = []
  const useState = initial => [initial, value => writes.push([stateIndex - 1, value])]
  const useRef = initial => ({ current: refValue === undefined ? initial : refValue })
  const Box = ({ children, ...props }) => h('div', props, children)
  const CartDropdown = createLoader({
    react: { ...React, useState: initial => { stateIndex += 1; return useState(initial) }, useRef, useEffect: fn => { effects.push(fn); fn() } },
    '@modules/literaria/lib/book-url': { cartBookPath: value => `/producto/${value.id}` },
    '@headlessui/react': { Popover: Box, PopoverButton: ({ children, ...props }) => h('button', props, children), PopoverPanel: ({ children, static: _static, ...props }) => h('div', props, children), Transition: ({ children, show }) => h('div', { 'data-show': show }, children) },
    '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code} ${amount}` },
    '@modules/common/components/ui': { Button: ({ children, ...props }) => h('button', props, children) },
    '@modules/common/components/delete-button': { __esModule: true, default: ({ children, ...props }) => h('button', props, children) },
    '@modules/common/components/line-item-options': { __esModule: true, default: () => h('span', null, 'variant') },
    '@modules/common/components/line-item-price': { __esModule: true, default: ({ item }) => h('span', null, `price-${item.id}`) },
    '@modules/common/components/localized-client-link': { __esModule: true, default: link },
    '@modules/products/components/thumbnail': { __esModule: true, default: ({ thumbnail }) => h('img', { src: thumbnail }) },
    'next/navigation': { usePathname: () => pathname },
  })('modules/layout/components/cart-dropdown/index.tsx').default
  return { CartDropdown, writes, effects, timers, cleared }
}

test('cart dropdown sorts items, totals quantities, opens on changes and cleans timers', async () => {
  const previousTimeout = globalThis.setTimeout, previousClear = globalThis.clearTimeout
  const timers = [], cleared = []
  globalThis.setTimeout = (fn, delay) => { const timer = { fn, delay }; timers.push(timer); return timer }
  globalThis.clearTimeout = timer => cleared.push(timer)
  try {
    const x = dropdownSetup({ refValue: 0 })
    const cart = { subtotal: 90000, currency_code: 'cop', items: [item('old', '2026-01-01', 1), item('new', '2026-02-01', 2)] }
    const tree = x.CartDropdown({ cart })
    const html = await renderHtml(tree)
    assert.match(html, /Bolsa \(3\)/)
    assert.ok(html.indexOf('Title new') < html.indexOf('Title old'))
    assert.match(html, /cop 90000/)
    assert.equal((html.match(/data-testid="cart-item"/g) || []).length, 2)
    assert.deepEqual(timers.map(timer => timer.delay), [5000])
    tree.props.onMouseEnter()
    tree.props.onMouseLeave()
    assert.ok(x.writes.some(([, value]) => value === true) && x.writes.some(([, value]) => value === false))
    timers[0].fn()
    for (const effect of x.effects) { const cleanup = effect(); if (cleanup) cleanup() }
  } finally { globalThis.setTimeout = previousTimeout; globalThis.clearTimeout = previousClear }
})

test('empty cart dropdown links to catalog and does not auto-open on the bag page', async () => {
  const x = dropdownSetup({ refValue: 0, pathname: '/co/bolsa' })
  const tree = x.CartDropdown({ cart: null })
  const html = await renderHtml(tree)
  assert.match(html, /Bolsa \(0\)/)
  assert.match(html, /Tu bolsa está vacía/)
  assert.match(html, /href="\/coleccion\/todos"/)
  assert.equal(x.writes.some(([, value]) => value === true), false)
})

const itemSetup = ({ fail = false, stateValues = [false, null] } = {}) => {
  let stateIndex = 0
  const writes = [], updates = []
  const useState = initial => [stateIndex < stateValues.length ? stateValues[stateIndex++] : initial, value => writes.push(value)]
  const Cell = ({ children, ...props }) => h('td', props, children)
  const Row = ({ children, ...props }) => h('tr', props, children)
  const Item = createLoader({
    react: { ...React, useState },
    '@modules/literaria/lib/book-url': { cartBookPath: value => `/producto/${value.id}` },
    '@modules/common/components/ui': { Table: { Row, Cell }, Text: ({ children, ...props }) => h('span', props, children), clx },
    '@lib/data/cart': { updateLineItem: async payload => { updates.push(payload); if (fail) throw new Error('Sin inventario') } },
    '@modules/cart/components/cart-item-select': { __esModule: true, default: ({ children, ...props }) => h('select', props, children) },
    '@modules/checkout/components/error-message': { __esModule: true, default: ({ error }) => h('span', null, error || '') },
    '@modules/common/components/delete-button': { __esModule: true, default: props => h('button', props, 'delete') },
    '@modules/common/components/line-item-options': { __esModule: true, default: () => h('span', null, 'variant') },
    '@modules/common/components/line-item-price': { __esModule: true, default: () => h('span', null, 'total-price') },
    '@modules/common/components/line-item-unit-price': { __esModule: true, default: () => h('span', null, 'unit-price') },
    '@modules/common/components/localized-client-link': { __esModule: true, default: link },
    '@modules/common/icons/spinner': { __esModule: true, default: () => h('i', null, 'spinner') },
    '@modules/products/components/thumbnail': { __esModule: true, default: () => h('i', null, 'thumbnail') },
  })('modules/cart/components/item/index.tsx').default
  return { Item, writes, updates }
}

const find = (node, predicate) => Array.isArray(node) ? node.map(value => find(value, predicate)).find(Boolean) : React.isValidElement(node) ? (predicate(node) ? node : find(node.props.children, predicate)) : null

test('full cart item renders quantity controls, prices and successful updates', async () => {
  const x = itemSetup({ stateValues: [true, null] })
  const tree = x.Item({ item: item('book', '2026-01-01', 2), currencyCode: 'cop' })
  const html = await renderHtml(tree)
  assert.match(html, /Product book/)
  assert.match(html, /spinner/)
  assert.match(html, /unit-price/)
  assert.match(html, /total-price/)
  assert.equal((html.match(/<option/g) || []).length, 11)
  const select = find(tree, node => node.props['data-testid'] === 'product-select-button')
  await select.props.onChange({ target: { value: '4' } })
  assert.deepEqual(x.updates, [{ lineId: 'book', quantity: 4 }])
  assert.ok(x.writes.includes(true) && x.writes.includes(false) && x.writes.includes(null))
})

test('preview cart item omits controls and failed updates expose a safe message', async () => {
  let x = itemSetup()
  let html = await renderHtml(x.Item({ item: { ...item('preview', '', 3), variant: { manage_inventory: false } }, type: 'preview', currencyCode: 'cop' }))
  assert.doesNotMatch(html, /product-select-button|delete/)
  assert.match(html, /3.*x/)
  x = itemSetup({ fail: true })
  const tree = x.Item({ item: item('book', '', 1), currencyCode: 'cop' })
  const select = find(tree, node => node.props['data-testid'] === 'product-select-button')
  await select.props.onChange({ target: { value: '2' } })
  assert.ok(x.writes.includes('Sin inventario'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const clx = (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, enabled]) => enabled).map(([key]) => key)).join(' ')
const option = { id: 'format', title: 'Formato', values: [{ value: 'Tapa dura' }, { value: 'Rústica' }] }
const variant = (id, value, extra = {}) => ({ id, options: [{ option_id: 'format', value }], manage_inventory: true, inventory_quantity: 3, ...extra })
const product = variants => ({ id: 'prod', title: 'Libro', options: [option], variants })

const actionsSetup = ({ variants = [variant('v1', 'Tapa dura')], options = { format: 'Tapa dura' }, disabled = false, adding = false } = {}) => {
  let stateIndex = 0
  const writes = [], added = [], replaced = [], mobile = []
  const states = [options, adding]
  let currentOptions = options
  const useState = initial => {
    const index = stateIndex++
    const value = index < states.length ? states[index] : initial
    return [value, next => { const resolved = typeof next === 'function' ? next(index === 0 ? currentOptions : value) : next; if (index === 0) currentOptions = resolved; writes.push(resolved) }]
  }
  const ProductActions = createLoader({
    react: { ...React, useState, useEffect: fn => fn(), useMemo: fn => fn(), useRef: () => ({ current: null }) },
    '@lib/data/cart': { addToCart: async payload => added.push(payload) },
    '@lib/hooks/use-in-view': { useIntersection: () => false },
    '@modules/common/components/ui': { Button: ({ children, isLoading: _loading, ...props }) => h('button', props, children) },
    '@modules/common/components/divider': { __esModule: true, default: () => h('hr') },
    '@modules/products/components/product-actions/option-select': { __esModule: true, default: ({ title, updateOption, option: value, ...props }) => h('button', { ...props, onClick: () => updateOption(value.id, value.values[0].value) }, title) },
    lodash: { isEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
    'next/navigation': { useParams: () => ({ countryCode: 'co' }), usePathname: () => '/co/producto/libro', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: value => replaced.push(value) }) },
    '../product-price': { __esModule: true, default: ({ variant }) => h('span', null, variant ? `price-${variant.id}` : 'no-price') },
    './mobile-actions': { __esModule: true, default: props => { mobile.push(props); return h('div', null, `mobile-${props.show}`) } },
  })('modules/products/components/product-actions/index.tsx').default
  return { ProductActions, props: { product: product(variants), region: {}, disabled }, writes, added, replaced, mobile }
}

const find = (node, predicate) => Array.isArray(node) ? node.map(value => find(value, predicate)).find(Boolean) : React.isValidElement(node) ? (predicate(node) ? node : find(node.props.children, predicate)) : null

test('selected product variant updates URL and adds one unit to the Colombian cart', async () => {
  const x = actionsSetup({ variants: [variant('v1', 'Tapa dura')] })
  const tree = x.ProductActions(x.props)
  const html = await renderHtml(tree)
  assert.match(html, /price-v1/)
  assert.match(html, /Añadir a la bolsa/)
  assert.match(html, /mobile-true/)
  assert.deepEqual(x.replaced, ['/co/producto/libro?v_id=v1'])
  const button = find(tree, node => node.props['data-testid'] === 'add-product-button')
  await button.props.onClick()
  assert.deepEqual(x.added, [{ variantId: 'v1', quantity: 1, countryCode: 'co' }])
  assert.ok(x.writes.includes(true) && x.writes.includes(false))
})

test('multiple variants render options, update choice and preserve disabled state', async () => {
  const x = actionsSetup({ variants: [variant('v1', 'Tapa dura'), variant('v2', 'Rústica')], options: {}, disabled: true })
  const tree = x.ProductActions(x.props)
  const html = await renderHtml(tree)
  assert.match(html, /Formato/)
  assert.match(html, /Agotado/)
  const selector = find(tree, node => node.props['data-testid'] === 'product-options')
  selector.props.updateOption('format', 'Tapa dura')
  assert.deepEqual(x.writes[0], { format: 'Tapa dura' })
  assert.equal(x.mobile[0].optionsDisabled, true)
})

test('stock policy permits unmanaged, backorder and positive inventory but blocks exhausted variants', async () => {
  for (const [extra, expected] of [[{ manage_inventory: false, inventory_quantity: 0 }, false], [{ allow_backorder: true, inventory_quantity: 0 }, false], [{ inventory_quantity: 1 }, false], [{ inventory_quantity: 0 }, true]]) {
    const value = variant('v', 'Tapa dura', extra)
    const x = actionsSetup({ variants: [value] })
    const tree = x.ProductActions(x.props)
    const button = find(tree, node => node.props['data-testid'] === 'add-product-button')
    assert.equal(button.props.disabled, expected)
    if (expected) assert.match(await renderHtml(tree), /Agotado/)
  }
  const x = actionsSetup({ variants: [], options: {} })
  const tree = x.ProductActions(x.props)
  assert.equal(find(tree, node => node.props['data-testid'] === 'add-product-button').props.disabled, true)
  await renderHtml(tree)
  assert.equal(await x.mobile[0].handleAddToCart(), null)
})

const mobileSetup = ({ simple = false, price = { variantPrice: { price_type: 'sale', original_price: 'COP 50', calculated_price: 'COP 40' }, cheapestPrice: null }, open = true } = {}) => {
  const toggles = [], added = [], optionCalls = []
  const Box = ({ children, ...props }) => h('div', props, children)
  const Dialog = Box
  Dialog.Panel = Box
  const Transition = ({ children, show }) => h('div', { 'data-show': show }, children)
  Transition.Child = Box
  const MobileActions = createLoader({
    react: { ...React, useMemo: fn => fn() },
    '@headlessui/react': { Dialog, Transition },
    '@modules/common/components/ui': { Button: ({ children, isLoading: _loading, ...props }) => h('button', props, children), clx },
    '@lib/hooks/use-toggle-state': { __esModule: true, default: () => ({ state: open, open: () => toggles.push('open'), close: () => toggles.push('close') }) },
    '@modules/common/icons/chevron-down': { __esModule: true, default: () => h('i', null, 'down') },
    '@modules/common/icons/x': { __esModule: true, default: () => h('i', null, 'x') },
    '@lib/util/get-product-price': { getProductPrice: () => price },
    './option-select': { __esModule: true, default: ({ title, updateOption }) => h('button', { onClick: () => updateOption('format', 'Rústica') }, title) },
    '@lib/util/product': { isSimpleProduct: () => simple },
  })('modules/products/components/product-actions/mobile-actions.tsx').default
  return { MobileActions, toggles, added, optionCalls }
}

test('mobile actions render sale price, variant options and all dialog controls', async () => {
  const x = mobileSetup()
  const props = { product: product([variant('v1', 'Tapa dura'), variant('v2', 'Rústica')]), variant: variant('v1', 'Tapa dura'), options: { format: 'Tapa dura' }, updateOptions: (...args) => x.optionCalls.push(args), inStock: true, handleAddToCart: () => x.added.push('add'), isAdding: false, show: true, optionsDisabled: false }
  const tree = x.MobileActions(props)
  const html = await renderHtml(tree)
  for (const value of ['Libro', 'COP 50', 'COP 40', 'Tapa dura', 'Formato', 'Añadir a la bolsa']) assert.match(html, new RegExp(value))
  find(tree, node => node.props['data-testid'] === 'mobile-actions-button').props.onClick()
  find(tree, node => node.props['data-testid'] === 'mobile-cart-button').props.onClick()
  find(tree, node => node.props['data-testid'] === 'close-modal-button').props.onClick()
  assert.deepEqual(x.toggles, ['open', 'close'])
  assert.deepEqual(x.added, ['add'])
})

test('simple mobile products omit selectors and handle missing or exhausted prices', async () => {
  let x = mobileSetup({ simple: true, price: null, open: false })
  let tree = x.MobileActions({ product: product([variant('v', 'Tapa dura')]), variant: undefined, options: {}, updateOptions() {}, inStock: false, handleAddToCart() {}, show: false, optionsDisabled: true })
  let html = await renderHtml(tree)
  assert.doesNotMatch(html, /mobile-actions-button|Formato/)
  assert.match(html, /Selecciona una variante/)
  assert.match(html, /pointer-events-none/)
  x = mobileSetup({ simple: true, price: { variantPrice: null, cheapestPrice: { price_type: 'regular', calculated_price: 'COP 30' } } })
  tree = x.MobileActions({ product: product([variant('v', 'Tapa dura')]), variant: variant('v', 'Tapa dura', { inventory_quantity: 0 }), options: {}, updateOptions() {}, inStock: false, handleAddToCart() {}, show: true, optionsDisabled: false })
  html = await renderHtml(tree)
  assert.match(html, /COP 30/)
  assert.match(html, /Agotado/)
})

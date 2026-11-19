import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const Box = ({ children, ...props }) => h('div', props, children)
const Table = Object.assign(Box, { Header: Box, Row: Box, HeaderCell: Box, Body: Box })
const ui = { Table, Heading: ({ children, ...props }) => h('h2', props, children), Text: ({ children, ...props }) => h('span', props, children), clx: (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, enabled]) => enabled).map(([name]) => name)).join(' ') }
const item = ({ item: value, type, currencyCode }) => h('article', { 'data-item': value.id, 'data-type': type || 'full', 'data-currency': currencyCode }, value.title)
const skeleton = () => h('i', { 'data-skeleton': true })

test('cart item tables sort newest first, mark previews and render loading placeholders', async () => {
  const loader = createLoader({
    '@modules/common/components/ui': ui,
    '@modules/cart/components/item': { __esModule: true, default: item },
    '@modules/skeletons/components/skeleton-line-item': { __esModule: true, default: skeleton },
  })
  const Items = loader('modules/cart/templates/items.tsx').default
  const Preview = loader('modules/cart/templates/preview.tsx').default
  const rows = [
    { id: 'old', title: 'Viejo', created_at: '2025-01-01' },
    { id: 'new', title: 'Nuevo', created_at: '2026-01-01' },
    { id: 'none', title: 'Sin fecha' },
  ]
  let html = await renderHtml(h(Items, { cart: { items: [...rows], currency_code: 'cop' } }))
  assert.ok(html.indexOf('data-item="new"') < html.indexOf('data-item="old"'))
  assert.match(html, /data-currency="cop"/); assert.match(html, />Bolsa</)
  html = await renderHtml(h(Preview, { cart: { items: [...rows, { id: '4' }, { id: '5' }], currency_code: 'usd' } }))
  assert.match(html, /overflow-y-scroll/); assert.equal((html.match(/data-type="preview"/g) || []).length, 5)
  html = await renderHtml(h(Items, { cart: { currency_code: 'cop' } }))
  assert.equal((html.match(/data-skeleton="true"/g) || []).length, 5)
  html = await renderHtml(h(Preview, { cart: { currency_code: 'cop' } }))
  assert.equal((html.match(/data-skeleton="true"/g) || []).length, 5)
})

test('cart template selects empty, guest and customer/region compositions', async () => {
  const loader = createLoader({
    './items': { __esModule: true, default: ({ cart }) => h('div', { 'data-items': cart.items.length }) },
    './summary': { __esModule: true, default: () => h('div', { 'data-summary': true }) },
    '../components/empty-cart-message': { __esModule: true, default: () => h('div', { 'data-empty': true }) },
    '../components/sign-in-prompt': { __esModule: true, default: () => h('div', { 'data-signin': true }) },
    '@modules/common/components/divider': { __esModule: true, default: () => h('hr') },
  })
  const Cart = loader('modules/cart/templates/index.tsx').default
  let html = await renderHtml(h(Cart, { cart: null, customer: null }))
  assert.match(html, /data-empty/)
  html = await renderHtml(h(Cart, { cart: { items: [{ id: '1' }], region: { id: 'co' } }, customer: null }))
  assert.match(html, /data-signin/); assert.match(html, /data-items="1"/); assert.match(html, /data-summary/)
  html = await renderHtml(h(Cart, { cart: { items: [{ id: '1' }] }, customer: { id: 'cus' } }))
  assert.doesNotMatch(html, /data-signin|data-summary/); assert.match(html, /data-items="1"/)
})

test('product preview links the adapted handle and conditionally renders cheapest price', async () => {
  const setup = cheapestPrice => createLoader({
    '@modules/literaria/lib/book-url': { productBookPath: product => `/producto/${product.handle}` },
    '@lib/util/get-product-price': { getProductPrice: () => ({ cheapestPrice }) },
    '@modules/common/components/ui': ui,
    '@modules/common/components/localized-client-link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '../thumbnail': { __esModule: true, default: props => h('i', { 'data-thumbnail': props.thumbnail, 'data-featured': props.isFeatured }) },
    './price': { __esModule: true, default: ({ price }) => h('b', { 'data-price': price.calculated_price }, 'Precio') },
  })('modules/products/components/product-preview/index.tsx').default
  const product = { id: 'p1', handle: 'libro', title: 'Libro', thumbnail: 'cover.jpg', images: [] }
  let Product = setup({ calculated_price: '$10' })
  let html = await renderHtml(await Product({ product, region: { id: 'co' }, isFeatured: true }))
  assert.match(html, /href="\/producto\/libro"/); assert.match(html, /data-thumbnail="cover.jpg"/); assert.match(html, /data-featured="true"/); assert.match(html, /data-price="\$10"/)
  Product = setup(null)
  html = await renderHtml(await Product({ product, region: { id: 'co' } }))
  assert.doesNotMatch(html, /data-price/)
})

test('trash and refresh icons forward defaults and custom SVG attributes', async () => {
  const loader = createLoader({})
  for (const [file, paths] of [['trash', 4], ['refresh', 4]]) {
    const Icon = loader(`modules/common/icons/${file}.tsx`).default
    let html = await renderHtml(h(Icon, { 'aria-label': file }))
    assert.match(html, /width="16"/); assert.match(html, /stroke="currentColor"/); assert.equal((html.match(/<path/g) || []).length, paths)
    html = await renderHtml(h(Icon, { size: 24, color: 'purple', className: file }))
    assert.match(html, /width="24"/); assert.match(html, /stroke="purple"/); assert.match(html, new RegExp(`class="${file}"`))
  }
})

const findAll = (node, type, out = []) => {
  if (!node || typeof node !== 'object') return out
  if (node.type === type) out.push(node)
  React.Children.forEach(node.props?.children, child => findAll(child, type, out))
  return out
}

test('option select highlights current values, disables actions and reports selections', async () => {
  const updates = []
  const Option = createLoader({ '@modules/common/components/ui': ui })('modules/products/components/product-actions/option-select.tsx').default
  const tree = Option({ option: { id: 'size', values: [{ value: 'S' }, { value: 'M' }] }, current: 'M', updateOption: (...args) => updates.push(args), title: 'Talla', disabled: false, 'data-testid': 'options' })
  const buttons = findAll(tree, 'button')
  assert.equal(buttons.length, 2); buttons[0].props.onClick(); assert.deepEqual(updates, [['size', 'S']])
  const html = (await renderHtml(tree)).replaceAll('<!-- -->', '')
  assert.match(html, /Seleccionar Talla/); assert.match(html, /data-testid="options"/); assert.match(html, /border-ui-border-interactive/)
  const disabled = Option({ option: { id: 'x', values: undefined }, current: undefined, updateOption() {}, title: 'Opción', disabled: true })
  assert.equal(findAll(disabled, 'button').length, 0)
})

test('cart mismatch banner hides for attached carts and retries failed transfers', async () => {
  const states = [], setters = []
  let shouldFail = true
  const Button = ({ children, ...props }) => h('button', props, children)
  const react = { ...React, useState: initial => { const index = states.length; states.push(initial); const setter = value => { setters.push([index, value]); states[index] = value }; return [initial, setter] } }
  const Banner = createLoader({
    react,
    '@lib/data/customer': { transferCart: async () => { if (shouldFail) throw new Error('failed') } },
    '@medusajs/icons': { ExclamationCircleSolid: props => h('i', props) },
    '@modules/common/components/ui': { Button },
  })('modules/layout/components/cart-mismatch-banner/index.tsx').default
  assert.equal(Banner({ customer: null, cart: {} }), undefined)
  assert.equal(Banner({ customer: { id: 'c' }, cart: { customer_id: 'c' } }), undefined)
  states.length = 0
  let tree = Banner({ customer: { id: 'c' }, cart: {} })
  let button = findAll(tree, Button)[0]
  await button.props.onClick()
  assert.deepEqual(setters, [[0, true], [1, 'Transferring..'], [1, 'Reintentar transferencia'], [0, false]])
  shouldFail = false
  states.length = 0; setters.length = 0
  tree = Banner({ customer: { id: 'c' }, cart: {} }); button = findAll(tree, Button)[0]
  await button.props.onClick()
  assert.deepEqual(setters, [[0, true], [1, 'Transferring..']])
})

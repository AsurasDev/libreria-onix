import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const link = ({ href, children, ...props }) => h('a', { href, ...props }, children)
const Box = ({ children, ...props }) => h('div', props, children)
const Table = Object.assign(Box, { Body: Box })
const CheckboxComponent = props => h('button', props)
const ui = {
  Button: ({ children, ...props }) => h('button', props, children), Heading: ({ children, ...props }) => h('h2', props, children), Text: ({ children, ...props }) => h('p', props, children),
  Checkbox: CheckboxComponent, Label: ({ children, ...props }) => h('label', props, children), Container: Box, Table,
  clx: (...values) => values.filter(Boolean).join(' '),
}
const part = name => props => h('section', { [`data-${name}`]: props.order?.id || true })

test('order details template composes every section and back navigation', async () => {
  const Order = createLoader({
    '@medusajs/icons': { XMark: () => h('i', { 'data-x': true }) },
    '@modules/common/components/localized-client-link': { __esModule: true, default: link },
    '@modules/order/components/help': { __esModule: true, default: part('help') }, '@modules/order/components/items': { __esModule: true, default: part('items') },
    '@modules/order/components/order-details': { __esModule: true, default: props => h('section', { 'data-details': props.order.id, 'data-status': props.showStatus }) },
    '@modules/order/components/order-summary': { __esModule: true, default: part('summary') }, '@modules/order/components/shipping-details': { __esModule: true, default: part('shipping') },
  })('modules/order/templates/order-details-template.tsx').default
  const html = await renderHtml(h(Order, { order: { id: 'ord' } }))
  assert.match(html, /Detalles del pedido/); assert.match(html, /href="\/account\/orders"/); assert.match(html, /data-status="true"/)
  for (const name of ['help', 'items', 'summary', 'shipping']) assert.match(html, new RegExp(`data-${name}`))
})

test('cart summary routes incomplete address, delivery and ready carts to their next step', async () => {
  const Summary = createLoader({
    '@modules/common/components/ui': ui, '@modules/common/components/cart-totals': { __esModule: true, default: part('totals') }, '@modules/common/components/divider': { __esModule: true, default: () => h('hr') },
    '@modules/checkout/components/discount-code': { __esModule: true, default: () => h('i', { 'data-discount': true }) }, '@modules/common/components/localized-client-link': { __esModule: true, default: link },
  })('modules/cart/templates/summary.tsx').default
  const carts = [
    [{ email: '', shipping_address: {} }, 'address'],
    [{ email: 'a@b.co', shipping_address: { address_1: 'Calle' }, shipping_methods: [] }, 'delivery'],
    [{ email: 'a@b.co', shipping_address: { address_1: 'Calle' }, shipping_methods: [{ id: 's' }] }, 'payment'],
  ]
  for (const [cart, step] of carts) {
    const html = await renderHtml(h(Summary, { cart }))
    assert.match(html, new RegExp(`href="/checkout\\?step=${step}"`)); assert.match(html, /Finalizar compra/); assert.match(html, /data-discount/)
  }
})

test('toggle hook returns matching array and object actions', () => {
  const writes = []
  const hook = createLoader({ react: { ...React, useState: initial => [initial, value => writes.push(value)] } })('lib/hooks/use-toggle-state.tsx').default
  const value = hook(true)
  assert.equal(value[0], true); assert.equal(value.state, true); assert.equal(value[1], value.open); assert.equal(value[2], value.close); assert.equal(value[3], value.toggle)
  value.open(); value.close(); value.toggle()
  assert.equal(writes[0], true); assert.equal(writes[1], false); assert.equal(writes[2](false), true); assert.equal(writes[2](true), false)
})

test('order overview renders cards or an empty catalog recovery', async () => {
  const Overview = createLoader({
    '@modules/common/components/ui': ui, '../order-card': { __esModule: true, default: ({ order }) => h('article', { 'data-card': order.id }) },
    '@modules/common/components/localized-client-link': { __esModule: true, default: link },
  })('modules/account/components/order-overview/index.tsx').default
  let html = await renderHtml(h(Overview, { orders: [{ id: '1' }, { id: '2' }] })); assert.equal((html.match(/data-card/g) || []).length, 2)
  html = await renderHtml(h(Overview, { orders: [] })); assert.match(html, /Aún no hay nada aquí/); assert.match(html, /href="\/"/); assert.match(html, /Seguir comprando/)
})

test('order items sort newest first and use five skeletons when empty', async () => {
  const Items = createLoader({
    '@modules/common/components/ui': ui, '@modules/common/components/divider': { __esModule: true, default: () => h('hr') },
    '@modules/order/components/item': { __esModule: true, default: ({ item, currencyCode }) => h('article', { 'data-item': item.id, 'data-currency': currencyCode }) },
    '@modules/skeletons/components/skeleton-line-item': { __esModule: true, default: () => h('i', { 'data-skeleton': true }) },
  })('modules/order/components/items/index.tsx').default
  let html = await renderHtml(h(Items, { order: { currency_code: 'cop', items: [{ id: 'old', created_at: '2020' }, { id: 'new', created_at: '2026' }] } }))
  assert.ok(html.indexOf('data-item="new"') < html.indexOf('data-item="old"')); assert.match(html, /data-currency="cop"/)
  html = await renderHtml(h(Items, { order: {} })); assert.equal((html.match(/data-skeleton/g) || []).length, 5)
})

test('package and placeholder icons forward default and custom attributes', async () => {
  const loader = createLoader({})
  for (const [name, count] of [['package', 3], ['placeholder-image', 3]]) {
    const Icon = loader(`modules/common/icons/${name}.tsx`).default
    let html = await renderHtml(h(Icon)); assert.match(html, /width="20"/); assert.match(html, /stroke="currentColor"/); assert.equal((html.match(/<path/g) || []).length, count)
    html = await renderHtml(h(Icon, { size: 30, color: 'blue', className: name })); assert.match(html, /width="30"/); assert.match(html, /stroke="blue"/); assert.match(html, new RegExp(`class="${name}"`))
  }
})

test('store template parses page/sort defaults and skeleton order items renders three rows', async () => {
  const loader = createLoader({
    '@modules/skeletons/templates/skeleton-product-grid': { __esModule: true, default: () => h('i') }, '@modules/store/components/refinement-list': { __esModule: true, default: props => h('aside', { 'data-sort': props.sortBy }) },
    './paginated-products': { __esModule: true, default: props => h('main', { 'data-page': props.page, 'data-sort-products': props.sortBy, 'data-country': props.countryCode }) },
  })
  const Store = loader('modules/store/templates/index.tsx').default
  let html = await renderHtml(h(Store, { page: '4', sortBy: 'price_asc', countryCode: 'co' })); assert.match(html, /data-page="4"/); assert.match(html, /data-sort="price_asc"/); assert.match(html, /Todos los libros/)
  html = await renderHtml(h(Store, { countryCode: 'co' })); assert.match(html, /data-page="1"/); assert.match(html, /data-sort="created_at"/)
  const Skeleton = loader('modules/skeletons/components/skeleton-order-items/index.tsx').default
  html = await renderHtml(h(Skeleton)); assert.equal((html.match(/grid-cols-\[122px_1fr\]/g) || []).length, 3)
})

const checkoutSetup = ({ account = true, cart = { id: 'cart' } } = {}) => {
  const calls = []
  const loader = createLoader({
    '@lib/store-brand': { storeName: 'Marca' }, '@lib/data/cart': { retrieveCart: async () => cart }, '@lib/data/customer': { retrieveCustomer: async () => ({ has_account: account, id: 'cus' }) },
    '@modules/checkout/components/payment-wrapper': { __esModule: true, default: ({ children }) => h('section', { 'data-payment': true }, children) },
    '@modules/checkout/templates/checkout-form': { __esModule: true, default: props => h('form', { 'data-form': props.cart.id, 'data-customer': props.customer.id }) },
    '@modules/checkout/templates/checkout-summary': { __esModule: true, default: props => h('aside', { 'data-summary': props.cart.id }) },
    '@modules/checkout/components/checkout-progress': { __esModule: true, default: props => h('nav', { 'data-progress': props.cart.id }) },
    'next/navigation': { redirect: value => { calls.push(['redirect', value]); throw Object.assign(new Error('redirect'), { digest: 'REDIRECT' }) }, notFound: () => { calls.push(['notFound']); throw Object.assign(new Error('notFound'), { digest: 'NOT_FOUND' }) } },
  })
  return { Page: loader('app/[countryCode]/(checkout)/checkout/page.tsx').default, calls }
}
test('checkout requires an account and cart before composing its columns', async () => {
  let x = checkoutSetup({ account: false }); await assert.rejects(x.Page({ params: Promise.resolve({ countryCode: 'co' }) }), e => e.digest === 'REDIRECT'); assert.deepEqual(x.calls, [['redirect', '/account?next=checkout']])
  x = checkoutSetup({ cart: null }); await assert.rejects(x.Page({ params: Promise.resolve({ countryCode: 'co' }) }), e => e.digest === 'NOT_FOUND')
  x = checkoutSetup(); const html = (await renderHtml(await x.Page({ params: Promise.resolve({ countryCode: 'co' }) }))).replaceAll('<!-- -->', ''); assert.match(html, /Tu pedido \/ Marca/); assert.match(html, /data-progress="cart"/); assert.match(html, /data-form="cart"/); assert.match(html, /data-summary="cart"/)
})

const find = (node, type) => {
  if (!node || typeof node !== 'object') return undefined
  if (node.type === type) return node
  let result
  React.Children.forEach(node.props?.children, child => { result ||= find(child, type) })
  return result
}
test('delete button invokes deletion and restores idle state only after failures', async () => {
  for (const fail of [false, true]) {
    const writes = [], calls = []
    const Button = createLoader({
      react: { ...React, useState: initial => [initial, value => writes.push(value)] }, '@lib/data/cart': { deleteLineItem: async id => { calls.push(id); if (fail) throw new Error('no') } },
      '@medusajs/icons': { Spinner: props => h('i', props), Trash: props => h('i', props) }, '@modules/common/components/ui': { clx: (...v) => v.filter(Boolean).join(' ') },
    })('modules/common/components/delete-button/index.tsx').default
    const tree = Button({ id: 'line', children: 'Borrar', className: 'extra' }); await find(tree, 'button').props.onClick()
    assert.deepEqual(calls, ['line']); assert.deepEqual(writes, fail ? [true, false] : [true]); const html = await renderHtml(tree); assert.match(html, /Borrar/); assert.match(html, /extra/)
  }
})

test('checkbox, refinement navigation and image gallery forward interaction state', async () => {
  const clicks = [], pushed = []
  const loader = createLoader({
    '@modules/common/components/ui': ui,
    './sort-products': { __esModule: true, default: props => { props.setQueryParams('sortBy', 'price_desc'); return h('i', { 'data-sort': props.sortBy, 'data-testid': props['data-testid'] }) } },
    'next/navigation': { useRouter: () => ({ push: value => pushed.push(value) }), usePathname: () => '/tienda', useSearchParams: () => new URLSearchParams('page=2') },
    'next/image': { __esModule: true, default: props => h('img', props) },
  })
  const Checkbox = loader('modules/common/components/checkbox/index.tsx').default
  let tree = h(Checkbox, { checked: false, label: 'Acepto', name: 'ok', onChange: () => clicks.push('yes'), 'data-testid': 'check' }); let html = await renderHtml(tree); assert.match(html, /aria-checked="false"/); assert.match(html, /Acepto/)
  find(Checkbox({ checked: false, label: 'Acepto', onChange: () => clicks.push('yes') }), CheckboxComponent).props.onClick(); assert.deepEqual(clicks, ['yes'])
  const Refine = loader('modules/store/components/refinement-list/index.tsx').default; html = await renderHtml(h(Refine, { sortBy: 'created_at', 'data-testid': 'refine' })); assert.match(html, /data-sort="created_at"/); assert.deepEqual(pushed, ['/tienda?page=2&sortBy=price_desc'])
  const Gallery = loader('modules/products/components/image-gallery/index.tsx').default; html = await renderHtml(h(Gallery, { images: [{ id: '1', url: 'a.jpg' }, { id: '2', url: '' }, { id: '3', url: 'c.jpg' }, { id: '4', url: 'd.jpg' }] })); assert.equal((html.match(/<img/g) || []).length, 3); assert.match(html, /alt="Product image 1"/); assert.equal((html.match(/rel="preload"/g) || []).length, 3)
})

test('transfer accept/decline pages render success and safe error outcomes', async () => {
  for (const [kind, action, successText, failureText] of [
    ['accept', 'acceptTransferRequest', 'Pedido transferido', 'No se pudo aceptar'], ['decline', 'declineTransferRequest', 'Transferencia de pedido rechazada', 'No se pudo rechazar'],
  ]) {
    for (const success of [true, false]) {
      const Page = createLoader({ '@lib/data/orders': { [action]: async (id, token) => ({ success, error: success ? undefined : `${id}:${token}` }) }, '@modules/common/components/ui': ui, '@modules/order/components/transfer-image': { __esModule: true, default: () => h('i', { 'data-image': true }) } })(`app/[countryCode]/(main)/order/[id]/transfer/[token]/${kind}/page.tsx`).default
      const html = await renderHtml(await Page({ params: { id: 'ord', token: 'tok' } }))
      assert.match(html, new RegExp(success ? successText : failureText)); if (!success) assert.match(html, /ord:tok/)
    }
  }
})

test('product info renders optional collection, title and description', async () => {
  const Info = createLoader({ '@modules/common/components/ui': ui, '@modules/common/components/localized-client-link': { __esModule: true, default: link } })('modules/products/templates/product-info/index.tsx').default
  let html = await renderHtml(h(Info, { product: { title: 'Libro', description: 'Texto', collection: { handle: 'poesia', title: 'Poesía' } } })); assert.match(html, /href="\/collections\/poesia"/); assert.match(html, /Libro/); assert.match(html, /Texto/)
  html = await renderHtml(h(Info, { product: { title: 'Solo', description: '' } })); assert.doesNotMatch(html, /href=/); assert.match(html, /Solo/)
})

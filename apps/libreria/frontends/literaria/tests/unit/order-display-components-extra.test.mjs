import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const basicUi = {
  Container: props => h('div', props), Heading: props => h('h2', props), Text: props => h('span', props),
  clx: (...args) => JSON.stringify(args), Label: props => h('label', props),
}

test('payment details covers absent, card and non-card payment presentations', async () => {
  const paymentInfoMap = { stripe: { title: 'Tarjeta', icon: h('i', null, 'card') }, manual: { title: 'Manual', icon: h('i', null, 'cash') } }
  const Payment = createLoader({
    '@lib/constants': { paymentInfoMap, isStripeLike: id => id === 'stripe' },
    '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code}:${amount}` },
    '@modules/common/components/ui': basicUi, '@modules/common/components/divider': { __esModule: true, default: props => h('hr', props) },
  })('modules/order/components/payment-details/index.tsx').default
  let html = await renderHtml(h(Payment, { order: { currency_code: 'cop', payment_collections: [] } }))
  assert.doesNotMatch(html, /payment-method/)
  html = await renderHtml(h(Payment, { order: { currency_code: 'cop', payment_collections: [{ payments: [{ provider_id: 'stripe', amount: 1000, data: { card_last4: '4242' } }] }] } }))
  assert.match(html, /Tarjeta/); assert.match(html, /4242/); assert.doesNotMatch(html, /cop:1000/)
  html = await renderHtml(h(Payment, { order: { currency_code: 'cop', payment_collections: [{ payments: [{ provider_id: 'manual', amount: 2500, created_at: '2026-01-02T12:00:00Z' }] }] } }))
  assert.match(html, /Manual/); assert.match(html, /cop:2500/); assert.match(html, /paid at/)
})

test('order details localizes every known status, unknown fallback and optional status section', async () => {
  const Details = createLoader({ '@modules/common/components/ui': { Text: props => h('span', props) } })('modules/order/components/order-details/index.tsx').default
  const labels = {
    not_fulfilled: 'Sin preparar', partially_fulfilled: 'Preparado parcialmente', fulfilled: 'Preparado', partially_shipped: 'Enviado parcialmente', shipped: 'Enviado', partially_delivered: 'Entregado parcialmente', delivered: 'Entregado', canceled: 'Cancelado', not_paid: 'Pendiente de pago', awaiting: 'En espera', captured: 'Pagado', partially_captured: 'Pagado parcialmente', authorized: 'Autorizado', partially_authorized: 'Autorizado parcialmente', refunded: 'Reembolsado', partially_refunded: 'Reembolsado parcialmente', requires_action: 'Requiere acción', pending: 'Pendiente', completed: 'Completado', mystery: 'En proceso',
  }
  for (const [status, label] of Object.entries(labels)) {
    const html = await renderHtml(h(Details, { order: { email: 'ana@example.com', created_at: '2026-01-02T12:00:00Z', display_id: 42, fulfillment_status: status, payment_status: status }, showStatus: true }))
    assert.match(html, new RegExp(label)); assert.match(html, /ana@example.com/); assert.match(html, />42</)
  }
  const html = await renderHtml(h(Details, { order: { email: 'x', created_at: '2026-01-02', display_id: 1 }, showStatus: false }))
  assert.doesNotMatch(html, /Estado del pedido/)
})

test('order summary formats positive adjustments and safely omits zero amounts', async () => {
  const Summary = createLoader({ '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code}:${amount}` } })('modules/order/components/order-summary/index.tsx').default
  let html = await renderHtml(h(Summary, { order: { currency_code: 'cop', subtotal: 100, discount_total: 10, gift_card_total: 5, shipping_total: 20, tax_total: 19, total: 124 } }))
  for (const value of [100, 10, 5, 20, 19, 124]) assert.match(html, new RegExp(`cop:${value}`))
  assert.equal((html.match(/Descuento/g) || []).length, 2)
  html = await renderHtml(h(Summary, { order: { currency_code: 'cop', subtotal: 0, discount_total: 0, gift_card_total: 0, shipping_total: null, tax_total: null, total: 0 } }))
  assert.doesNotMatch(html, /cop:/); assert.doesNotMatch(html, /Descuento/)
})

test('order item composes thumbnail, options, quantity, unit and total prices', async () => {
  const Cell = props => h('td', props), Row = props => h('tr', props)
  const Item = createLoader({
    '@modules/common/components/ui': { Table: { Row, Cell }, Text: props => h('span', props) },
    '@modules/common/components/line-item-options': { __esModule: true, default: ({ variant }) => h('i', { 'data-variant': variant?.title }) },
    '@modules/common/components/line-item-price': { __esModule: true, default: ({ style, currencyCode }) => h('i', { 'data-total': style, 'data-currency': currencyCode }) },
    '@modules/common/components/line-item-unit-price': { __esModule: true, default: ({ style, currencyCode }) => h('i', { 'data-unit': style, 'data-currency': currencyCode }) },
    '@modules/products/components/thumbnail': { __esModule: true, default: ({ thumbnail, size }) => h('img', { src: thumbnail, 'data-size': size }) },
  })('modules/order/components/item/index.tsx').default
  const html = await renderHtml(h('table', null, h('tbody', null, h(Item, { item: { thumbnail: '/cover.jpg', product_title: 'Libro', variant: { title: 'Rústica' }, quantity: 3 }, currencyCode: 'cop' }))))
  assert.match(html, /Libro/); assert.match(html, /data-variant="Rústica"/); assert.match(html, />3</); assert.match(html, /data-unit="tight"/); assert.match(html, /data-total="tight"/)
})

test('product price covers loading, cheapest prefix, selected variant and sale facts', async () => {
  for (const [variant, selected] of [[undefined, null], [{ id: 'v1' }, { calculated_price_number: 800, calculated_price: 'COP 800', original_price_number: 1000, original_price: 'COP 1000', price_type: 'sale', percentage_diff: 20 }], [{ id: 'v2' }, { calculated_price_number: 1000, calculated_price: 'COP 1000', original_price_number: 1000, original_price: 'COP 1000', price_type: 'default', percentage_diff: 0 }]]) {
    const Price = createLoader({
      '@lib/util/get-product-price': { getProductPrice: () => ({ cheapestPrice: variant ? null : selected, variantPrice: variant ? selected : null }) },
      '@modules/common/components/ui': { clx: (...args) => JSON.stringify(args) },
    })('modules/products/components/product-price/index.tsx').default
    const html = await renderHtml(h(Price, { product: { id: 'p' }, variant }))
    if (!selected) assert.match(html, /animate-pulse/)
    else { assert.match(html, new RegExp(selected.calculated_price)); if (selected.price_type === 'sale') { assert.match(html, /COP 1000/); assert.match(html, /20.*%/) } else assert.doesNotMatch(html, /original-product-price/) }
  }
  const Price = createLoader({ '@lib/util/get-product-price': { getProductPrice: () => ({ cheapestPrice: { calculated_price_number: 500, calculated_price: 'COP 500', price_type: 'default' }, variantPrice: null }) }, '@modules/common/components/ui': { clx: () => '' } })('modules/products/components/product-price/index.tsx').default
  assert.match(await renderHtml(h(Price, { product: { id: 'p' } })), /Desde/)
})

test('filter radio group marks active item and dispatches every change', async () => {
  const calls = []
  const Item = ({ onChange, checked, id, value }) => h('input', { type: 'radio', onChange, checked, id, value })
  const RadioGroup = props => h('div', props); RadioGroup.Item = Item
  const Filter = createLoader({
    '@medusajs/icons': { EllipseMiniSolid: () => h('i', null, 'selected') },
    '@modules/common/components/ui': { ...basicUi, RadioGroup },
  })('modules/common/components/filter-radio-group/index.tsx').default
  const tree = Filter({ title: 'Orden', items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], value: 'b', handleChange: value => calls.push(value), 'data-testid': 'filters' })
  const html = await renderHtml(tree)
  assert.match(html, /data-testid="filters"/); assert.match(html, /data-active="true"/); assert.match(html, /selected/)
  const visit = node => { if (Array.isArray(node)) return node.forEach(visit); if (!React.isValidElement(node)) return; if (node.props.onChange) node.props.onChange(); visit(node.props.children) }; visit(tree)
  assert.deepEqual(calls, ['a', 'b'])
})

test('cart page skeleton renders four item placeholders and both sidebar skeletons', async () => {
  const table = tag => props => h(tag, props)
  const Table = table('table'); Table.Header = table('thead'); Table.Row = table('tr'); Table.HeaderCell = table('th'); Table.Body = table('tbody')
  const Skeleton = createLoader({
    '@modules/common/components/ui': { Table }, '@lib/util/repeat': { __esModule: true, default: count => Array.from({ length: count }, (_, i) => i) },
    '@modules/skeletons/components/skeleton-cart-item': { __esModule: true, default: () => h('tr', { 'data-cart-item': true }) },
    '@modules/skeletons/components/skeleton-code-form': { __esModule: true, default: () => h('i', { 'data-code': true }) },
    '@modules/skeletons/components/skeleton-order-summary': { __esModule: true, default: () => h('i', { 'data-summary': true }) },
  })('modules/skeletons/templates/skeleton-cart-page/index.tsx').default
  const html = await renderHtml(h(Skeleton))
  assert.equal((html.match(/data-cart-item/g) || []).length, 4); assert.match(html, /data-code/); assert.match(html, /data-summary/)
})

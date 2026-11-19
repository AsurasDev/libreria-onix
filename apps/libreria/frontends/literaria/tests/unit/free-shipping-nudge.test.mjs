import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

const h = React.createElement
const load = createLoader({
  '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code} ${amount}` },
  '@medusajs/icons': { CheckCircleSolid: () => h('i', null, 'ok'), XMark: () => h('i', null, 'x') },
  '@modules/common/components/localized-client-link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
})
const ShippingPriceNudge = load('modules/shipping/components/free-shipping-price-nudge/index.tsx').default

const cart = (item_total) => ({ item_total, currency_code: 'cop' })
const option = (operator, value = '100') => ({ id: 'ship', calculated_price: { calculated_amount: 0 }, prices: [
  { amount: 0, currency_code: 'cop', price_rules: [{ attribute: 'item_total', operator, value }] },
] })

test('free-shipping thresholds support every price-rule operator', async () => {
  for (const [operator, current, remaining] of [['gt', 80, 21], ['gte', 80, 20], ['lt', 120, 21], ['lte', 120, 20], ['eq', 80, 0]]) {
    const html = await renderHtml(h(ShippingPriceNudge, { cart: cart(current), shippingOptions: [option(operator)] }))
    assert.match(html, /Obtén envío gratis/)
    assert.match(html, new RegExp(`cop ${remaining}`), operator)
    assert.match(html, new RegExp(`width:${current}%`))
  }
})

test('reached inline and popup variants render their distinct actions and progress', async () => {
  const reached = await renderHtml(h(ShippingPriceNudge, { cart: cart(120), shippingOptions: [option('gt')] }))
  assert.match(reached, /Envío gratis disponible/)
  assert.match(reached, /from-green-400/)
  const popup = await renderHtml(h(ShippingPriceNudge, { variant: 'popup', cart: cart(50), shippingOptions: [option('gte')] }))
  assert.match(popup, /href="\/bolsa"/); assert.match(popup, /href="\/coleccion\/todos"/)
  assert.match(popup, /cop 50/)
})

test('nudge stays absent without a cart, options, calculated price or matching free price', async () => {
  for (const props of [
    { cart: null, shippingOptions: [] },
    { cart: cart(10), shippingOptions: [] },
    { cart: cart(10), shippingOptions: [{ id: 'x', calculated_price: null, prices: [] }] },
    { cart: cart(10), shippingOptions: [{ id: 'x', calculated_price: {}, prices: [{ amount: 10, currency_code: 'usd', price_rules: [] }] }] },
  ]) assert.equal(await renderHtml(h(ShippingPriceNudge, props)), '')
})

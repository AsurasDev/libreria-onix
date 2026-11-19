import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const readyCart = (provider, data = {}) => ({
  email: 'ana@example.test',
  shipping_address: { address_1: 'Calle 1' },
  billing_address: { first_name: 'Ana', last_name: 'López', address_1: 'Calle 1', address_2: '2', city: 'Bogotá', province: 'DC', postal_code: '110111', country_code: 'co', phone: '300' },
  shipping_methods: [{}],
  payment_collection: { payment_sessions: [{ provider_id: provider, status: 'pending', data }] },
})

const setup = ({ stripe = null, elements = null, placeError = null } = {}) => {
  const buttons = [], states = [], orders = []
  const useState = initial => {
    let value = initial
    return [value, next => { value = next; states.push(next) }]
  }
  const placeOrder = async () => { orders.push('placed'); if (placeError) throw new Error(placeError) }
  const PaymentButton = createLoader({
    react: { ...React, useState },
    '@lib/constants': { isManual: id => id === 'manual', isStripeLike: id => id === 'stripe' },
    '@lib/data/cart': { placeOrder },
    '@modules/common/components/ui': { Button: ({ children, ...props }) => { buttons.push(props); return React.createElement('button', props, children) } },
    '@stripe/react-stripe-js': { useStripe: () => stripe, useElements: () => elements },
    '../error-message': { __esModule: true, default: ({ error }) => React.createElement('span', null, error || '') },
  })('modules/checkout/components/payment-button/index.tsx').default
  return { PaymentButton, buttons, states, orders }
}

test('manual payment places ready orders, reports failures and disables incomplete carts', async () => {
  let x = setup()
  let html = await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('manual'), 'data-testid': 'pay' }))
  assert.match(html, /Realizar pedido/)
  assert.equal(x.buttons[0].disabled, false)
  await x.buttons[0].onClick()
  await Promise.resolve()
  assert.deepEqual(x.orders, ['placed'])

  x = setup({ placeError: 'rechazado' })
  await renderHtml(React.createElement(x.PaymentButton, { cart: { ...readyCart('manual'), email: '' }, 'data-testid': 'pay' }))
  assert.equal(x.buttons[0].disabled, true)
  await x.buttons[0].onClick()
  await Promise.resolve()
  assert.ok(x.states.some(value => value === 'rechazado'))
})

test('Mercado Pago accepts only current trusted checkout links', async () => {
  const previousWindow = globalThis.window
  const assigned = []
  globalThis.window = { location: { assign: value => assigned.push(value) } }
  try {
    let x = setup()
    const future = new Date(Date.now() + 60_000).toISOString()
    let html = await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('pp_mercadopago_mercadopago', { checkout_url: 'https://www.mercadopago.com.co/checkout/1', expires_at: future, mode: 'test' }), 'data-testid': 'pay' }))
    assert.match(html, /Modo prueba/)
    x.buttons[0].onClick()
    assert.deepEqual(assigned, ['https://www.mercadopago.com.co/checkout/1'])

    x = setup()
    await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('pp_mercadopago_mercadopago', { checkout_url: 'http://malicious.test', expires_at: future }), 'data-testid': 'pay' }))
    x.buttons[0].onClick()
    assert.ok(x.states.includes('No pudimos abrir el pago. Vuelve a seleccionar Mercado Pago.'))

    x = setup()
    await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('pp_mercadopago_mercadopago', { checkout_url: 'https://www.mercadopago.com/checkout/2', expires_at: '2020-01-01' }), 'data-testid': 'pay' }))
    x.buttons[0].onClick()
    assert.ok(x.states.some(value => String(value).includes('venció')))
  } finally { globalThis.window = previousWindow }
})

test('Stripe submits billing details and completes captured or successful intents', async () => {
  const confirmations = []
  const stripe = { confirmCardPayment: async (...args) => { confirmations.push(args); return { paymentIntent: { status: 'succeeded' } } } }
  const elements = { getElement: kind => kind === 'card' ? { id: 'card' } : null }
  let x = setup({ stripe, elements })
  await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('stripe', { client_secret: 'secret' }), 'data-testid': 'pay' }))
  await x.buttons[0].onClick()
  assert.equal(confirmations[0][0], 'secret')
  assert.equal(confirmations[0][1].payment_method.billing_details.name, 'Ana López')
  assert.deepEqual(x.orders, ['placed'])

  x = setup({ stripe: { confirmCardPayment: async () => ({ error: { message: 'falló', payment_intent: { status: 'requires_capture' } } }) }, elements })
  await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('stripe', { client_secret: 'secret' }), 'data-testid': 'pay' }))
  await x.buttons[0].onClick()
  assert.deepEqual(x.orders, ['placed'])
  assert.ok(x.states.includes('falló'))
})

test('Stripe and unknown providers preserve safe disabled fallbacks', async () => {
  let x = setup()
  let html = await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('stripe'), 'data-testid': 'pay' }))
  assert.match(html, /Realizar pedido/)
  assert.equal(x.buttons[0].disabled, true)
  await x.buttons[0].onClick()

  x = setup()
  html = await renderHtml(React.createElement(x.PaymentButton, { cart: readyCart('other'), 'data-testid': 'pay' }))
  assert.match(html, /Selecciona un método de pago/)
  assert.equal(x.buttons[0].disabled, true)
})

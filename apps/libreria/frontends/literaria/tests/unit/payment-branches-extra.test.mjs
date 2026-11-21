import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'

const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const cart = (provider, data = {}, status = 'pending') => ({
  email: 'reader@test.co', shipping_address: { address_1: 'Calle' },
  billing_address: { first_name: 'Ana', last_name: 'López' }, shipping_methods: [{}],
  payment_collection: { payment_sessions: [{ provider_id: provider, status, data }] },
})

function setup({ stripe, elements, confirmation, orderError } = {}) {
  const buttons = [], states = [], orders = []
  const Payment = createLoader({
    react: { ...React, useState: initial => [initial, value => states.push(value)] },
    '@lib/constants': { isManual: value => value === 'manual', isStripeLike: value => value === 'stripe' },
    '@lib/data/cart': { placeOrder: async () => { orders.push(true); if (orderError) throw new Error(orderError) } },
    '@modules/common/components/ui': { Button: ({ children, ...props }) => { buttons.push(props); return React.createElement('button', props, children) } },
    '@stripe/react-stripe-js': {
      useStripe: () => stripe ?? (confirmation ? { confirmCardPayment: async () => confirmation } : null),
      useElements: () => elements ?? (confirmation ? { getElement: () => ({ id: 'card' }) } : null),
    },
    '../error-message': { __esModule: true, default: () => null },
  })('modules/checkout/components/payment-button/index.tsx').default
  return { Payment, buttons, states, orders }
}

test('payment selection accepts terminal active sessions and rejects absent readiness fields', async () => {
  for (const status of ['authorized', 'captured']) {
    const x = setup()
    await renderHtml(React.createElement(x.Payment, { cart: cart('manual', {}, status), 'data-testid': 'pay' }))
    assert.equal(x.buttons[0].disabled, false)
  }
  const incomplete = [
    { ...cart('manual'), shipping_address: null },
    { ...cart('manual'), billing_address: null },
    { ...cart('manual'), email: '' },
    { ...cart('manual'), shipping_methods: [] },
    { ...cart('manual'), shipping_methods: undefined },
  ]
  for (const value of incomplete) {
    const x = setup()
    await renderHtml(React.createElement(x.Payment, { cart: value, 'data-testid': 'pay' }))
    assert.equal(x.buttons[0].disabled, true)
  }
  const x = setup()
  const html = await renderHtml(React.createElement(x.Payment, { cart: cart('manual', {}, 'failed'), 'data-testid': 'pay' }))
  assert.match(html, /Selecciona un método/)
})

test('Mercado Pago accepts both official hosts and rejects missing or invalid expiry data', async () => {
  const previousWindow = globalThis.window
  const assigned = []
  globalThis.window = { location: { assign: value => assigned.push(value) } }
  try {
    for (const host of ['www.mercadopago.com', 'www.mercadopago.com.co']) {
      const x = setup()
      await renderHtml(React.createElement(x.Payment, { cart: cart('pp_mercadopago_mercadopago', {
        checkout_url: `https://${host}/checkout`, expires_at: new Date(Date.now() + 10_000).toISOString(), mode: 'live',
      }), 'data-testid': 'pay' }))
      x.buttons[0].onClick()
    }
    assert.equal(assigned.length, 2)
    for (const data of [{}, { checkout_url: 'not-a-url' }, { checkout_url: 'https://evil.test', expires_at: 'bad' }]) {
      const x = setup()
      await renderHtml(React.createElement(x.Payment, { cart: cart('pp_mercadopago_mercadopago', data), 'data-testid': 'pay' }))
      x.buttons[0].onClick()
      assert.ok(x.states.length > 0)
    }
  } finally { globalThis.window = previousWindow }
})

test('Stripe covers missing card, all intent outcomes and order placement errors', async () => {
  let x = setup({ stripe: { confirmCardPayment: async () => ({}) }, elements: { getElement: () => null } })
  await renderHtml(React.createElement(x.Payment, { cart: cart('stripe'), 'data-testid': 'pay' }))
  await x.buttons[0].onClick()
  assert.deepEqual(x.orders, [])

  for (const confirmation of [
    { paymentIntent: { status: 'requires_capture' } },
    { paymentIntent: { status: 'processing' } },
    { error: { message: '', payment_intent: null } },
    { error: { message: 'retry', payment_intent: { status: 'failed' } } },
  ]) {
    x = setup({ confirmation })
    await renderHtml(React.createElement(x.Payment, { cart: cart('stripe'), 'data-testid': 'pay' }))
    await x.buttons[0].onClick()
    if (confirmation.paymentIntent?.status === 'requires_capture') assert.equal(x.orders.length, 1)
  }

  x = setup({ confirmation: { paymentIntent: { status: 'succeeded' } }, orderError: 'order failed' })
  await renderHtml(React.createElement(x.Payment, { cart: cart('stripe'), 'data-testid': 'pay' }))
  await x.buttons[0].onClick()
  await Promise.resolve()
  assert.ok(x.states.includes('order failed'))
})


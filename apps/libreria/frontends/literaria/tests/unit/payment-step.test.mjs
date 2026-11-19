import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const session = (provider = 'manual', data = {}) => ({ provider_id: provider, status: 'pending', data })
const cart = active => ({ total: 45000, shipping_methods: [{}], payment_collection: active ? { payment_sessions: [active] } : undefined })

const setup = ({ step = 'payment', active = null, selected, complete = false, fail = false } = {}) => {
  let stateIndex = 0
  const writes = [], initiated = [], pushes = [], buttons = [], groups = []
  const defaults = [false, null, null, complete, selected === undefined ? (active?.provider_id || '') : selected]
  const useState = initial => {
    const value = stateIndex < defaults.length ? defaults[stateIndex++] : initial
    return [value, next => writes.push(next)]
  }
  const Box = ({ children, ...props }) => h('div', props, children)
  const Payment = createLoader({
    react: { ...React, useState, useEffect: fn => fn(), useCallback: fn => fn },
    '@headlessui/react': { RadioGroup: ({ children, ...props }) => { groups.push(props); return h('div', props, children) } },
    '@lib/constants': { isStripeLike: id => id === 'stripe', paymentInfoMap: { manual: { title: 'Manual', icon: h('b', null, 'M') }, stripe: { title: 'Tarjeta' }, pp_mercadopago_mercadopago: { title: 'Mercado Pago' } } },
    '@lib/data/cart': { initiatePaymentSession: async (_cart, payload) => { initiated.push(payload.provider_id); if (fail) throw new Error('sesión fallida') } },
    '@medusajs/icons': { CheckCircleSolid: () => h('i', null, 'ok'), CreditCard: () => h('i', null, 'card') },
    '@modules/checkout/components/error-message': { __esModule: true, default: ({ error }) => h('span', null, error || '') },
    '@modules/checkout/components/payment-container': { __esModule: true, default: ({ paymentProviderId }) => h('span', null, `option-${paymentProviderId}`), StripeCardContainer: ({ paymentProviderId }) => h('span', null, `stripe-${paymentProviderId}`) },
    '@modules/common/components/ui': { Button: ({ children, ...props }) => { buttons.push(props); return h('button', props, children) }, Container: Box, Heading: Box, Text: Box, clx: (...values) => values.filter(Boolean).join(' ') },
    'next/navigation': { useSearchParams: () => new URLSearchParams(`step=${step}`), useRouter: () => ({ push: (...args) => pushes.push(args) }), usePathname: () => '/co/checkout' },
  })('modules/checkout/components/payment/index.tsx').default
  return { Payment, writes, initiated, pushes, buttons, groups }
}

test('open payment lists standard and Stripe choices and initializes selection', async () => {
  const x = setup()
  const html = await renderHtml(h(x.Payment, { cart: cart(), availablePaymentMethods: [{ id: 'manual' }, { id: 'stripe' }] }))
  assert.match(html, /option-manual/)
  assert.match(html, /stripe-stripe/)
  assert.equal(x.buttons[0].disabled, true)
  await x.groups[0].onChange('stripe')
  await x.groups[0].onChange('manual')
  assert.deepEqual(x.initiated, ['stripe'])
  assert.ok(x.writes.includes('manual'))
})

test('closed ready payment shows summary and edit route', async () => {
  const active = session('manual')
  const x = setup({ step: 'review', active })
  const tree = x.Payment({ cart: cart(active), availablePaymentMethods: [{ id: 'manual' }] })
  const html = await renderHtml(tree)
  assert.match(html, /Método de pago/)
  assert.match(html, /Manual/)
  assert.match(html, /Aparecerá un paso adicional/)
  const find = node => {
    if (Array.isArray(node)) return node.map(find).find(Boolean)
    if (!React.isValidElement(node)) return null
    if (node.props['data-testid'] === 'edit-payment-button') return node
    return find(node.props.children)
  }
  find(tree).props.onClick()
  assert.equal(x.pushes[0][0], '/co/checkout?step=payment')
})

test('submit refreshes expired Mercado Pago sessions and advances to review', async () => {
  const active = session('pp_mercadopago_mercadopago', { expires_at: '2020-01-01' })
  const x = setup({ active })
  await renderHtml(h(x.Payment, { cart: cart(active), availablePaymentMethods: [{ id: active.provider_id }] }))
  await x.buttons.find(button => button['data-testid'] === 'submit-payment-button').onClick()
  assert.deepEqual(x.initiated, ['pp_mercadopago_mercadopago'])
  assert.equal(x.pushes[0][0], '/co/checkout?step=review')
})

test('new Stripe card waits for entry and surfaces initialization failures', async () => {
  let x = setup({ selected: 'stripe', complete: true })
  let html = await renderHtml(h(x.Payment, { cart: cart(), availablePaymentMethods: [{ id: 'stripe' }] }))
  assert.match(html, /Ingresa los datos de la tarjeta/)
  await x.buttons[0].onClick()
  assert.deepEqual(x.initiated, ['stripe'])
  assert.equal(x.pushes.length, 0)

  x = setup({ selected: 'manual', fail: true })
  await renderHtml(h(x.Payment, { cart: cart(), availablePaymentMethods: [{ id: 'manual' }] }))
  await x.buttons[0].onClick()
  assert.ok(x.writes.includes('sesión fallida'))
})

test('gift card-only carts render their payment summary without providers', async () => {
  const giftCart = { total: 0, gift_cards: [{}], shipping_methods: [] }
  const x = setup({ step: 'review' })
  const html = await renderHtml(h(x.Payment, { cart: giftCart, availablePaymentMethods: [] }))
  assert.match(html, /Tarjeta de regalo/)
  assert.doesNotMatch(html, /option-/)
})

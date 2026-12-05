import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const methods = [
  { id: 'flat', name: 'Mensajería', price_type: 'flat', amount: 12000, service_zone: { fulfillment_set: { type: 'shipping' } } },
  { id: 'calc', name: 'Calculado', price_type: 'calculated', service_zone: { fulfillment_set: { type: 'shipping' } } },
  { id: 'pickup_bad', name: 'Sin stock', price_type: 'flat', amount: 0, insufficient_inventory: true, service_zone: { fulfillment_set: { type: 'pickup', location: { address: null } } } },
  { id: 'pickup', name: 'Chapinero', price_type: 'flat', amount: 5000, service_zone: { fulfillment_set: { type: 'pickup', location: { address: { address_1: 'Calle 1', address_2: 'Local 2', postal_code: '11001', city: 'Bogotá', country_code: 'co' } } } } },
]
const cart = { id: 'cart', currency_code: 'cop', shipping_methods: [{ shipping_option_id: 'flat', name: 'Mensajería', amount: 12000 }], shipping_address: {}, billing_address: {}, email: 'reader@example.test' }

const nodes = (node, predicate, out = []) => {
  if (Array.isArray(node)) { for (const child of node) nodes(child, predicate, out); return out }
  if (!React.isValidElement(node)) return out
  if (predicate(node)) out.push(node)
  nodes(node.props.children, predicate, out)
  return out
}

const setup = ({ step = 'delivery', overrides = {}, fail = false, calculated = { id: 'calc', amount: 9000 } } = {}) => {
  let stateIndex = 0
  const writes = [], pushes = [], selections = [], calculations = []
  const mockReact = {
    ...React,
    useState: initial => {
      const index = stateIndex++
      let value = Object.hasOwn(overrides, index) ? overrides[index] : initial
      return [value, update => { value = typeof update === 'function' ? update(value) : update; writes.push([index, value]) }]
    },
    useEffect: effect => effect(),
  }
  const RadioGroup = props => h('group', props, props.children)
  const Radio = props => h('choice', props, props.children)
  const Shipping = createLoader({
    react: mockReact,
    '@headlessui/react': { Radio, RadioGroup },
    '@lib/data/cart': { setShippingMethod: async value => { selections.push(value); if (fail) throw new Error('No disponible') } },
    '@lib/data/fulfillment': { calculatePriceForShippingOption: async (...args) => { calculations.push(args); return calculated } },
    '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code} ${amount}` },
    '@medusajs/icons': { CheckCircleSolid: () => h('i', null, 'ok'), Loader: () => h('i', null, 'loading') },
    '@modules/checkout/components/error-message': { __esModule: true, default: ({ error }) => error ? h('p', null, error) : null },
    '@modules/common/components/radio': { __esModule: true, default: ({ checked }) => h('i', { 'data-checked': checked }) },
    '@modules/common/components/ui': {
      Button: ({ children, ...props }) => h('button', props, children), Heading: ({ children, level: Tag = 'h2', ...props }) => h(Tag, props, children), Text: props => h('span', props),
      clx: (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, active]) => active).map(([key]) => key)).join(' '),
    },
    'next/navigation': { useSearchParams: () => new URLSearchParams({ step }), useRouter: () => ({ push: (...args) => pushes.push(args) }), usePathname: () => '/checkout' },
  })('modules/checkout/components/shipping/index.tsx').default
  return { Shipping, writes, pushes, selections, calculations }
}

test('shipping effects calculate prices and selecting shipping advances or rolls back safely', async () => {
  let x = setup()
  let tree = x.Shipping({ cart, availableShippingMethods: methods })
  await Promise.resolve(); await Promise.resolve()
  assert.deepEqual(x.calculations, [['calc', 'cart']])
  assert.ok(x.writes.some(([index, value]) => index === 3 && value.calc === 9000))
  const groups = nodes(tree, node => node.type === 'group' || node.type?.name === 'RadioGroup')
  await groups[1].props.onChange('calc')
  assert.deepEqual(x.selections, [{ cartId: 'cart', shippingMethodId: 'calc' }])
  assert.ok(x.writes.some(([index, value]) => index === 5 && value === 'calc'))
  const submit = nodes(tree, node => node.props['data-testid'] === 'submit-delivery-option-button')[0]
  submit.props.onClick()
  assert.deepEqual(x.pushes, [['/checkout?step=payment', { scroll: false }]])

  x = setup({ fail: true })
  tree = x.Shipping({ cart, availableShippingMethods: methods })
  await nodes(tree, node => node.type === 'group' || node.type?.name === 'RadioGroup')[1].props.onChange('calc')
  assert.ok(x.writes.some(([index, value]) => index === 4 && value === 'No disponible'))
  assert.ok(x.writes.some(([index, value]) => index === 5 && value === 'flat'))
})

test('pickup selection chooses an available store and expanded list formats its address', async () => {
  let x = setup()
  let tree = x.Shipping({ cart, availableShippingMethods: methods })
  nodes(tree, node => node.type === 'group' || node.type?.name === 'RadioGroup')[0].props.onChange('__PICKUP_ON')
  await Promise.resolve(); await Promise.resolve()
  assert.deepEqual(x.selections, [{ cartId: 'cart', shippingMethodId: 'pickup' }])
  assert.ok(x.writes.some(([index, value]) => index === 2 && value === '__PICKUP_ON'))

  x = setup({ overrides: { 1: false, 2: '__PICKUP_ON', 3: { calc: 9000 }, 4: 'Aviso' } })
  tree = x.Shipping({ cart: { ...cart, shipping_methods: [{ shipping_option_id: 'pickup', name: 'Chapinero', amount: 5000 }] }, availableShippingMethods: methods })
  const html = await renderHtml(tree)
  assert.match(html, /Elige una tienda cercana/)
  assert.match(html, /Calle 1, Local 2, 11001 Bogotá, CO/)
  assert.match(html, /cop 9000/)
  assert.match(html, /Aviso/)
  const choices = nodes(tree, node => node.type === 'choice' || node.type?.name === 'Radio')
  assert.ok(choices.some(node => node.props.value === 'pickup_bad' && node.props.disabled))
  const pickupGroup = nodes(tree, node => node.type === 'group' || node.type?.name === 'RadioGroup').at(-1)
  await pickupGroup.props.onChange('pickup')
  await pickupGroup.props.onChange(null)
})

test('closed delivery summarizes selection, edits the step and handles incomplete methods', async () => {
  let x = setup({ step: 'payment' })
  let tree = x.Shipping({ cart, availableShippingMethods: methods })
  let html = await renderHtml(tree)
  assert.match(html, /Mensajería/)
  assert.match(html, /cop 12000/)
  assert.match(html, /ok/)
  nodes(tree, node => node.props['data-testid'] === 'edit-delivery-button')[0].props.onClick()
  assert.deepEqual(x.pushes, [['/checkout?step=delivery', { scroll: false }]])

  x = setup({ step: 'payment' })
  tree = x.Shipping({ cart: { ...cart, shipping_methods: [], shipping_address: null, billing_address: null, email: null }, availableShippingMethods: null })
  html = await renderHtml(tree)
  assert.doesNotMatch(html, /Editar/)
  assert.match(html, /opacity-50/)
})

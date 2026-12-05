import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  if (typeof node.type === 'function') return walk(node.type(node.props), visit)
  visit(node); walk(node.props.children, visit)
}

const controlReact = ({ state = false, value = '' } = {}) => {
  const writes = [], effects = [], calls = []
  let stateIndex = 0
  const element = { value, focus: () => calls.push('focus'), blur: () => calls.push('blur') }
  const react = {
    ...React,
    forwardRef: fn => fn,
    useRef: () => ({ current: element }),
    useState: initial => {
      const configured = Array.isArray(state) ? state[stateIndex] : stateIndex === 0 ? state : initial
      stateIndex += 1
      return [configured === undefined ? initial : configured, next => writes.push(next)]
    },
    useEffect: fn => effects.push(fn),
    useImperativeHandle: (ref, factory) => { if (ref) ref.current = factory() },
  }
  return { react, writes, effects, calls, element }
}

test('input covers labels, forwarded refs, password visibility and ordinary fields', async () => {
  for (const show of [false, true]) {
    const x = controlReact({ state: [show, 'password'] })
    const Input = createLoader({
      react: x.react,
      '@modules/common/components/ui': { Label: props => h('label', props) },
      '@modules/common/icons/eye': { __esModule: true, default: () => h('i', null, 'eye') },
      '@modules/common/icons/eye-off': { __esModule: true, default: () => h('i', null, 'eye-off') },
    })('modules/common/components/input/index.tsx').default
    const ref = { current: null }
    const tree = Input({ type: 'password', name: 'secret', label: 'Clave', topLabel: 'Seguridad', required: true }, ref)
    x.effects.forEach(fn => fn())
    const html = await renderHtml(tree)
    assert.match(html, /Seguridad/); assert.match(html, /Clave/); assert.match(html, /required=""/)
    assert.match(html, show ? />eye</ : />eye-off</)
    const clicks = []; walk(tree, node => { if (node.props.onClick) clicks.push(node.props.onClick) }); clicks.forEach(fn => fn())
    assert.ok(x.calls.includes('focus')); assert.ok(x.writes.includes(!show)); assert.equal(ref.current, x.element)
    assert.ok(x.writes.includes(show ? 'text' : 'password'))
  }
  const x = controlReact({ state: [false, 'email'] })
  const Input = createLoader({ react: x.react, '@modules/common/components/ui': { Label: props => h('label', props) }, '@modules/common/icons/eye': { __esModule: true, default: () => null }, '@modules/common/icons/eye-off': { __esModule: true, default: () => null } })('modules/common/components/input/index.tsx').default
  const html = await renderHtml(Input({ type: 'email', name: 'email', label: 'Correo' }, null))
  assert.doesNotMatch(html, /type="button"/)
})

test('native and cart selects expose placeholders, class states, refs and focus delegation', async () => {
  for (const [file, placeholder] of [
    ['modules/common/components/native-select/index.tsx', 'Elige'],
    ['modules/cart/components/cart-item-select/index.tsx', 'Cantidad'],
  ]) {
    for (const value of ['', '2']) {
      const x = controlReact({ state: value === '', value })
      const mocks = {
        react: x.react,
        '@medusajs/icons': { ChevronUpDown: () => h('i', null, 'chevron') },
        '@modules/common/icons/chevron-down': { __esModule: true, default: () => h('i', null, 'down') },
        '@modules/common/components/ui': { clx: (...args) => JSON.stringify(args), IconBadge: props => h('div', props) },
      }
      const Select = createLoader(mocks)(file).default
      const ref = { current: null }
      const tree = Select({ placeholder, defaultValue: value, className: 'extra', children: h('option', { value: '2' }, 'Dos') }, ref)
      x.effects.forEach(fn => fn())
      const html = await renderHtml(tree)
      assert.match(html, new RegExp(placeholder)); assert.match(html, /Dos/)
      const focusable = []; walk(tree, node => { if (node.props.onFocus) focusable.push(node) })
      focusable[0].props.onFocus(); focusable[0].props.onBlur()
      assert.deepEqual(x.calls, ['focus', 'blur']); assert.equal(ref.current, x.element)
      assert.ok(x.writes.includes(value === ''))
    }
  }
})

test('shipping details renders complete and missing delivery information safely', async () => {
  const Details = createLoader({
    '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code}:${amount}` },
    '@modules/common/components/ui': { Heading: props => h('h2', props), Text: props => h('span', props) },
    '@modules/common/components/divider': { __esModule: true, default: props => h('hr', props) },
  })('modules/order/components/shipping-details/index.tsx').default
  const order = { currency_code: 'cop', email: 'ana@example.com', shipping_address: { first_name: 'Ana', last_name: 'Ríos', address_1: 'Calle 1', address_2: 'Apto 2', postal_code: '110111', city: 'Bogotá', country_code: 'co', phone: '300' }, shipping_methods: [{ name: 'Express', total: 5000 }] }
  let html = await renderHtml(h(Details, { order }))
  for (const value of ['Ana', 'Ríos', 'Calle 1', 'Bogotá', 'CO', '300', 'ana@example.com', 'Express', 'cop:5000']) assert.match(html, new RegExp(value))
  html = await renderHtml(h(Details, { order: { currency_code: 'cop', shipping_methods: [] } }))
  assert.match(html, /cop:0/)
})

test('line item prices cover reduced, regular, tight, null and unit calculations', async () => {
  const mocks = {
    '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code}:${amount}` },
    '@lib/util/get-percentage-diff': { getPercentageDiff: (original, current) => Math.round((original - current) / original * 100) },
    '@modules/common/components/ui': { clx: (...args) => JSON.stringify(args) },
  }
  const Price = createLoader(mocks)('modules/common/components/line-item-price/index.tsx').default
  const Unit = createLoader(mocks)('modules/common/components/line-item-unit-price/index.tsx').default
  for (const style of ['default', 'tight']) {
    let html = await renderHtml(h(Price, { item: { total: 8000, original_total: 10000 }, style, currencyCode: 'cop' }))
    assert.match(html, /cop:10000/); assert.match(html, /cop:8000/)
    if (style === 'default') assert.match(html, /20.*%/); else assert.doesNotMatch(html, /Original:/)
    html = await renderHtml(h(Unit, { item: { total: 8000, original_total: 10000, quantity: 2 }, style, currencyCode: 'cop' }))
    assert.match(html, /cop:5000/); assert.match(html, /cop:4000/)
  }
  let html = await renderHtml(h(Price, { item: { total: null, original_total: null }, currencyCode: 'cop' }))
  assert.doesNotMatch(html, /product-original-price/); assert.match(html, /cop:0/)
  html = await renderHtml(h(Unit, { item: { total: 1000, original_total: 1000, quantity: 1 }, currencyCode: 'cop' }))
  assert.doesNotMatch(html, /product-unit-original-price/)
})

const fulfillmentSetup = ({ fail = false } = {}) => {
  const calls = []
  const data = createLoader({
    '@lib/config': { sdk: { client: { fetch: async (url, options) => { calls.push([url, options]); if (fail) throw Error('offline'); return url.endsWith('/calculate') ? { shipping_option: { id: 'calculated' } } : { shipping_options: [{ id: 'standard' }] } } } } },
    './cookies': { getAuthHeaders: async () => ({ authorization: 'Bearer test' }), getCacheOptions: async key => ({ tags: [key] }) },
  })('lib/data/fulfillment.ts')
  return { data, calls }
}

test('fulfillment data lists and calculates shipping with cache/auth and absorbs failures', async () => {
  let x = fulfillmentSetup()
  assert.deepEqual(await x.data.listCartShippingMethods('cart/1'), [{ id: 'standard' }])
  assert.deepEqual(await x.data.calculatePriceForShippingOption('opt 1', 'cart/1', { zip: '110111' }), { id: 'calculated' })
  assert.deepEqual(await x.data.calculatePriceForShippingOption('opt2', 'cart2'), { id: 'calculated' })
  assert.deepEqual(x.calls[0][1], { method: 'GET', query: { cart_id: 'cart/1' }, headers: { authorization: 'Bearer test' }, next: { tags: ['fulfillment'] }, cache: 'force-cache' })
  assert.deepEqual(x.calls[1][1].body, { cart_id: 'cart/1', data: { zip: '110111' } })
  assert.deepEqual(x.calls[2][1].body, { cart_id: 'cart2', data: undefined })
  x = fulfillmentSetup({ fail: true })
  assert.equal(await x.data.listCartShippingMethods('cart'), null)
  assert.equal(await x.data.calculatePriceForShippingOption('opt', 'cart'), null)
})

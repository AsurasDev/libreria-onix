import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const saved = { id: 'addr_1', first_name: 'Ana', last_name: 'López', company: 'Libros SAS', address_1: 'Calle 1', address_2: 'Apto 2', postal_code: '110111', city: 'Bogotá', province: 'DC', country_code: 'co', phone: '300' }
const completeCart = { id: 'cart_1', email: 'ana@example.test', region: { countries: [{ iso_2: 'co' }] }, shipping_address: saved, billing_address: { ...saved, first_name: 'Luis', address_1: 'Carrera 2' } }
const ui = { Container: ({ children, ...props }) => h('div', props, children), Heading: ({ children, ...props }) => h('h2', props, children), Text: ({ children, ...props }) => h('p', props, children), clx: (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, enabled]) => enabled).map(([key]) => key)).join(' ') }
const Input = ({ label, ...props }) => h('label', null, label, h('input', props))

const shippingSetup = ({ cart = completeCart, customer = { first_name: 'Ana', email: 'customer@example.test', addresses: [saved, { ...saved, id: 'mx', country_code: 'mx' }] } } = {}) => {
  const writes = [], selected = []
  let current
  const useState = initial => { current = initial; return [initial, value => { current = typeof value === 'function' ? value(current) : value; writes.push(current) }] }
  const AddressSelect = ({ onSelect, addresses }) => { selected.push(onSelect); return h('div', null, `saved-${addresses.length}`) }
  const ShippingAddress = createLoader({
    react: { ...React, useState, useEffect: fn => fn(), useMemo: fn => fn() },
    '@modules/common/components/ui': ui,
    '@modules/common/components/checkbox': { __esModule: true, default: ({ label, ...props }) => h('label', null, label, h('input', { type: 'checkbox', ...props })) },
    '@modules/common/components/input': { __esModule: true, default: Input },
    lodash: { mapKeys: (object, iteratee) => Object.fromEntries(Object.entries(object).map(([key, value]) => [iteratee(value, key), value])) },
    '../address-select': { __esModule: true, default: AddressSelect },
  })('modules/checkout/components/shipping-address/index.tsx').default
  return { ShippingAddress, cart, customer, writes, selected }
}

test('shipping address hydrates cart fields, filters saved addresses and wires every input', async () => {
  const x = shippingSetup()
  const tree = x.ShippingAddress({ customer: x.customer, cart: x.cart, checked: true, onChange() {} })
  const html = await renderHtml(tree)
  for (const value of ['Hola Ana', 'saved-2', 'Nombre', 'Apellidos', 'Dirección', 'Empresa', 'Código postal', 'Ciudad', 'País', 'Colombia', 'Departamento', 'Correo electrónico', 'Teléfono']) assert.match(html, new RegExp(value))
  assert.match(html, /value="Calle 1"/)
  const inputs = []
  const walk = node => { if (Array.isArray(node)) return node.forEach(walk); if (!React.isValidElement(node)) return; if (node.props.name) inputs.push(node); walk(node.props.children) }
  walk(tree)
  const city = inputs.find(node => node.props.name === 'shipping_address.city')
  city.props.onChange({ target: { name: city.props.name, value: 'Cali' } })
  x.selected[0]({ ...saved, city: 'Medellín' }, 'new@example.test')
  assert.ok(x.writes.some(value => value['shipping_address.city'] === 'Cali'))
  assert.ok(x.writes.some(value => value.email === 'new@example.test'))
})

test('shipping address supports anonymous empty carts and customer-email fallback', async () => {
  let x = shippingSetup({ cart: null, customer: null })
  let html = await renderHtml(x.ShippingAddress({ customer: null, cart: null, checked: false, onChange() {} }))
  assert.doesNotMatch(html, /Hola|saved-/)
  assert.match(html, /value="Colombia"/)
  x = shippingSetup({ cart: { ...completeCart, email: '', shipping_address: null }, customer: { first_name: 'Ana', email: 'fallback@example.test', addresses: [] } })
  html = await renderHtml(x.ShippingAddress({ customer: x.customer, cart: x.cart, checked: false, onChange() {} }))
  assert.ok(x.writes.some(value => value.email === 'fallback@example.test'))
})

const addressesSetup = ({ step = 'address', same = true, message = null } = {}) => {
  const pushes = [], toggles = []
  const Addresses = createLoader({
    react: { ...React, useActionState: action => [message, action] },
    '@lib/data/cart': { setAddresses: async () => {} },
    '@lib/hooks/use-toggle-state': { __esModule: true, default: () => ({ state: same, toggle: () => toggles.push('toggle') }) },
    '@lib/util/compare-addresses': { __esModule: true, default: () => same },
    '@medusajs/icons': { CheckCircleSolid: () => h('i', null, 'complete') },
    '@modules/common/components/ui': ui,
    'next/navigation': { useSearchParams: () => new URLSearchParams(`step=${step}`), useRouter: () => ({ push: value => pushes.push(value) }), usePathname: () => '/co/checkout' },
    '../billing_address': { __esModule: true, default: () => h('div', null, 'billing-form') },
    '../error-message': { __esModule: true, default: ({ error }) => h('span', null, error || '') },
    '../shipping-address': { __esModule: true, default: ({ checked }) => h('div', null, `shipping-form-${checked}`) },
    '../submit-button': { SubmitButton: ({ children, ...props }) => h('button', props, children) },
  })('modules/checkout/components/addresses/index.tsx').default
  return { Addresses, pushes, toggles }
}

test('open checkout address step renders shipping, optional billing and form errors', async () => {
  let x = addressesSetup({ same: false, message: 'Revisa tus datos' })
  let html = await renderHtml(h(x.Addresses, { cart: completeCart, customer: { id: 'cus' } }))
  assert.match(html, /shipping-form-false/)
  assert.match(html, /Dirección de facturación/)
  assert.match(html, /billing-form/)
  assert.match(html, /Continuar al envío/)
  assert.match(html, /Guardaremos esta dirección/)
  assert.match(html, /Revisa tus datos/)
  x = addressesSetup({ same: true })
  html = await renderHtml(h(x.Addresses, { cart: completeCart, customer: null }))
  assert.doesNotMatch(html, /billing-form/)
})

test('closed address step summarizes complete, separate and incomplete carts and edits route', async () => {
  let x = addressesSetup({ step: 'delivery', same: true })
  let tree = x.Addresses({ cart: completeCart, customer: null })
  let html = await renderHtml(tree)
  assert.match(html, /complete/)
  assert.match(html, /La dirección de facturación es la misma/)
  const findEdit = node => Array.isArray(node) ? node.map(findEdit).find(Boolean) : React.isValidElement(node) ? (node.props['data-testid'] === 'edit-address-button' ? node : findEdit(node.props.children)) : null
  findEdit(tree).props.onClick()
  assert.deepEqual(x.pushes, ['/co/checkout?step=address'])
  x = addressesSetup({ step: 'delivery', same: false })
  html = await renderHtml(h(x.Addresses, { cart: completeCart, customer: null }))
  assert.match(html, /Luis/)
  assert.match(html, /Carrera 2/)
  x = addressesSetup({ step: 'delivery' })
  html = await renderHtml(h(x.Addresses, { cart: { ...completeCart, email: '' }, customer: null }))
  assert.match(html, /Pendiente de completar/)
})

const selectSetup = ({ match = true } = {}) => {
  const changes = [], chosen = []
  const Listbox = ({ children, onChange }) => { changes.push(onChange); return h('div', null, children) }
  Listbox.Button = ({ children, ...props }) => h('button', props, typeof children === 'function' ? children({ open: true }) : children)
  Listbox.Options = ({ children, ...props }) => h('div', props, children)
  Listbox.Option = ({ children, value, ...props }) => h('div', { ...props, 'data-value': value }, children)
  const AddressSelect = createLoader({
    react: { ...React, useMemo: fn => fn() },
    '@headlessui/react': { Listbox, Transition: ({ children }) => h(React.Fragment, null, children) },
    '@medusajs/icons': { ChevronUpDown: props => h('i', props, 'chevron') },
    '@modules/common/components/ui': ui,
    '@lib/util/compare-addresses': { __esModule: true, default: () => match },
    '@modules/common/components/radio': { __esModule: true, default: ({ checked }) => h('i', { 'data-checked': checked }, 'radio') },
  })('modules/checkout/components/address-select/index.tsx').default
  return { AddressSelect, changes, chosen }
}

test('saved-address selector shows details, selection and ignores unknown ids', async () => {
  let x = selectSetup({ match: true })
  let html = await renderHtml(h(x.AddressSelect, { addresses: [saved], addressInput: saved, onSelect: value => x.chosen.push(value) }))
  for (const value of ['Calle 1', 'Ana', 'López', 'Libros SAS', 'Apto 2', '110111', 'Bogotá', 'DC', 'CO']) assert.match(html, new RegExp(value))
  assert.match(html, /rotate-180/)
  x.changes[0]('addr_1')
  x.changes[0]('missing')
  assert.equal(x.chosen.length, 1)
  x = selectSetup({ match: false })
  html = await renderHtml(h(x.AddressSelect, { addresses: [saved], addressInput: null, onSelect() {} }))
  assert.match(html, /Elige una dirección/)
})

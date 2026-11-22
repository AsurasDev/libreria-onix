import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'

const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const Input = ({ label, ...props }) => h('label', null, label, h('input', props))

const formSetup = module => {
  const writes = []
  let value
  const loaded = createLoader({
    react: {
      ...React,
      useState: initial => {
        value = initial
        return [value, next => {
          value = typeof next === 'function' ? next(value) : next
          writes.push(value)
        }]
      },
      useEffect: effect => effect(),
      useMemo: factory => factory(),
    },
    '@modules/common/components/ui': { Container: ({ children }) => h('section', null, children) },
    '@modules/common/components/checkbox': { __esModule: true, default: props => h('input', { type: 'checkbox', ...props }) },
    '@modules/common/components/input': { __esModule: true, default: Input },
    '../address-select': { __esModule: true, default: ({ onSelect }) => h('button', { onClick: () => onSelect({}, '') }, 'saved') },
    lodash: { mapKeys: object => object },
  })(module).default
  return { loaded, writes }
}

test('shipping and billing forms normalize every absent optional address field', async () => {
  let state = formSetup('modules/checkout/components/shipping-address/index.tsx')
  let tree = state.loaded({
    customer: { first_name: '', email: '', addresses: [] },
    cart: { shipping_address: {}, region: {}, email: '' },
    checked: false,
    onChange() {},
  })
  let html = await renderHtml(tree)
  assert.match(html, /value="Colombia"/)
  assert.ok(state.writes.some(value => value.email === ''))
  assert.ok(state.writes.some(value => value['shipping_address.first_name'] === ''))

  state = formSetup('modules/checkout/components/billing_address/index.tsx')
  tree = state.loaded({ cart: { billing_address: {} } })
  html = await renderHtml(tree)
  assert.match(html, /value="Colombia"/)
  const city = []
  const visit = node => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!React.isValidElement(node)) return
    if (node.props.name === 'billing_address.city') city.push(node)
    visit(node.props.children)
  }
  visit(tree)
  city[0].props.onChange({ target: { name: 'billing_address.city', value: 'Cali' } })
  assert.ok(state.writes.some(value => value['billing_address.city'] === 'Cali'))
})

const profileSetup = ({ state, fail = false } = {}) => {
  const actions = [], writes = [], infos = [], updates = []
  const loader = createLoader({
    react: {
      ...React,
      useState: initial => [initial, value => writes.push(value)],
      useActionState: action => { actions.push(action); return [state ?? { success: false, error: null }, action] },
      useEffect: effect => effect(),
      useMemo: factory => factory(),
    },
    '@lib/data/customer': {
      addCustomerAddress: async () => ({ success: true, error: null }),
      updateCustomerAddress: async () => ({ success: true, error: null }),
      updateCustomer: async value => { updates.push(value); if (fail) throw new Error('offline') },
    },
    '@modules/common/components/input': { __esModule: true, default: Input },
    '../account-info': { __esModule: true, default: ({ children, ...props }) => { infos.push(props); return h('section', null, children) } },
  })
  return { loader, actions, writes, infos, updates }
}

test('profile editors keep null customer fields bounded and expose success/error actions', async () => {
  let state = profileSetup({ state: { success: true, error: null } })
  const Name = state.loader('modules/account/components/profile-name/index.tsx').default
  let tree = Name({ customer: { first_name: null, last_name: null } })
  let html = await renderHtml(tree)
  assert.match(html, /value=""/)
  const name = new FormData(); name.set('first_name', 'Ana'); name.set('last_name', 'Ríos')
  assert.deepEqual(await state.actions[0]({}, name), { success: true, error: null })
  assert.deepEqual(state.updates[0], { first_name: 'Ana', last_name: 'Ríos' })
  state.infos[0].clearState()
  assert.ok(state.writes.includes(false) && state.writes.includes(true))

  state = profileSetup({ state: { success: false, error: 'offline' }, fail: true })
  const Phone = state.loader('modules/account/components/profile-phone/index.tsx').default
  tree = Phone({ customer: { phone: null } })
  html = await renderHtml(tree)
  assert.match(html, /value=""/)
  const phone = new FormData(); phone.set('phone', '300')
  const result = await state.actions[0]({}, phone)
  assert.equal(result.success, false)
  assert.match(result.error, /offline/)
  assert.equal(state.infos[0].isError, true)

  state = profileSetup({ state: { success: false, error: 'correo' } })
  const Email = state.loader('modules/account/components/profile-email/index.tsx').default
  tree = Email({ customer: { email: '' } })
  await renderHtml(tree)
  assert.deepEqual(state.actions[0]({}, new FormData()), { success: true, error: null })
  assert.equal(state.infos[0].errorMessage, 'correo')
})

test('billing profile maps an entirely sparse saved address without inventing values', async () => {
  const state = profileSetup({ state: { success: false, error: null } })
  const Billing = state.loader('modules/account/components/profile-billing-address/index.tsx').default
  const tree = Billing({
    customer: { phone: null, addresses: [{ id: 'billing', is_default_billing: true }] },
    regions: [],
  })
  const html = await renderHtml(tree)
  assert.match(html, /value="billing"/)
  assert.match(html, /Sin dirección de facturación|Colombia/)
  assert.equal(state.infos[0].isError, false)
  tree.props.onReset()
  assert.ok(state.writes.includes(false))
})

test('edit-address renders sparse values and preserves delete/edit controls', async () => {
  const writes = [], toggles = [], deleted = []
  let stateIndex = 0
  const Modal = Object.assign(({ children }) => h('section', null, children), {
    Title: ({ children }) => h('header', null, children),
    Body: ({ children }) => h('main', null, children),
    Footer: ({ children }) => h('footer', null, children),
  })
  const Edit = createLoader({
    react: { ...React, useState: initial => [stateIndex++ === 0 ? true : initial, value => writes.push(value)], useActionState: action => [{ success: false, error: null }, action], useEffect: effect => effect() },
    '@lib/data/customer': { deleteCustomerAddress: async id => deleted.push(id), updateCustomerAddress: async () => ({ success: true, error: null }) },
    '@lib/hooks/use-toggle-state': { __esModule: true, default: () => ({ state: true, open: () => toggles.push('open'), close: () => toggles.push('close') }) },
    '@medusajs/icons': { PencilSquare: () => h('i'), Trash: () => h('i') },
    '@modules/checkout/components/country-select': { __esModule: true, default: props => h('select', props) },
    '@modules/checkout/components/submit-button': { SubmitButton: props => h('button', props) },
    '@modules/common/components/input': { __esModule: true, default: Input },
    '@modules/common/components/modal': { __esModule: true, default: Modal },
    '@modules/common/components/ui': { Button: props => h('button', props), Heading: props => h('h2', props), Text: props => h('p', props), clx: (...values) => values.filter(Boolean).join(' ') },
    '@modules/common/icons/spinner': { __esModule: true, default: () => h('i', null, 'spinner') },
  })('modules/account/components/address-card/edit-address-modal.tsx').default
  const tree = Edit({ region: { countries: [] }, address: { id: 'sparse', first_name: '', last_name: '', address_1: '', postal_code: '', city: '', country_code: '' }, isActive: false })
  const html = await renderHtml(tree)
  assert.match(html, /spinner/)
  assert.doesNotMatch(html, /border-gray-900/)
  const buttons = []
  const visit = node => { if (Array.isArray(node)) return node.forEach(visit); if (!React.isValidElement(node)) return; if (node.type === 'button') buttons.push(node); visit(node.props.children) }
  visit(tree)
  buttons.find(button => button.props['data-testid'] === 'address-edit-button').props.onClick()
  await buttons.find(button => button.props['data-testid'] === 'address-delete-button').props.onClick()
  assert.deepEqual(deleted, ['sparse'])
  assert.ok(toggles.includes('open'))
  assert.ok(writes.includes(false))
})

test('input covers password visibility and an imperative focus target', async () => {
  const focus = [], writes = []
  const InputComponent = createLoader({
    react: {
      ...React,
      useRef: () => ({ current: { focus: () => focus.push(true) } }),
      useState: initial => [initial === false ? true : initial, value => writes.push(value)],
      useEffect: effect => effect(),
      useImperativeHandle: (_ref, factory) => factory(),
    },
    '@modules/common/components/ui': { Label: props => h('label', props) },
    '@modules/common/icons/eye': { __esModule: true, default: () => h('i', null, 'eye') },
    '@modules/common/icons/eye-off': { __esModule: true, default: () => h('i', null, 'eye-off') },
  })('modules/common/components/input/index.tsx').default
  const tree = InputComponent.render({ name: 'secret', label: 'Clave', type: 'password', required: true, topLabel: 'Seguridad' }, null)
  const html = await renderHtml(tree)
  assert.match(html, /type="password"/)
  assert.match(html, /Seguridad/)
  const elements = []
  const visit = node => { if (Array.isArray(node)) return node.forEach(visit); if (!React.isValidElement(node)) return; elements.push(node); visit(node.props.children) }
  visit(tree)
  elements.find(node => node.type === 'label' && node.props.htmlFor === 'secret').props.onClick()
  elements.find(node => node.type === 'button').props.onClick()
  assert.deepEqual(focus, [true])
  assert.ok(writes.includes('text'))
  assert.ok(writes.includes(false))
})

test('Stripe card callbacks normalize empty brands, optional errors and completion', async () => {
  const changes = [], brands = [], errors = [], complete = []
  const StripeContext = React.createContext(true)
  const module = createLoader({
    '@headlessui/react': { Radio: ({ children, ...props }) => h('div', props, children) },
    '@lib/constants': { isManual: () => false },
    '@modules/common/components/radio': { __esModule: true, default: () => h('i') },
    '@modules/common/components/ui': { Text: props => h('span', props), clx: (...values) => values.filter(Boolean).join(' ') },
    '@modules/skeletons/components/skeleton-card-details': { __esModule: true, default: () => h('i', null, 'skeleton') },
    '@stripe/react-stripe-js': { CardElement: props => { changes.push(props.onChange); return h('i', null, 'card') } },
    '../payment-test': { __esModule: true, default: () => null },
    '../payment-wrapper/stripe-wrapper': { StripeContext },
  })('modules/checkout/components/payment-container/index.tsx')
  const props = {
    paymentProviderId: 'stripe', selectedPaymentOptionId: 'stripe', paymentInfoMap: {},
    setCardBrand: value => brands.push(value), setError: value => errors.push(value), setCardComplete: value => complete.push(value),
  }
  const html = await renderHtml(h(module.StripeCardContainer, props))
  assert.match(html, /card/)
  changes[0]({ brand: '', complete: false })
  changes[0]({ brand: 'visa', error: { message: 'rechazada' }, complete: true })
  assert.deepEqual(brands, ['', 'Visa'])
  assert.deepEqual(errors, [null, 'rechazada'])
  assert.deepEqual(complete, [false, true])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const clx = (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, enabled]) => enabled).map(([key]) => key)).join(' ')
const customer = { first_name: 'Ana', last_name: 'López', email: 'ana@example.test', phone: '300', addresses: [{ id: 'billing', is_default_billing: true, first_name: 'Ana', last_name: 'López', company: 'Libros SAS', address_1: 'Calle 1', address_2: 'Apto 2', postal_code: '110111', city: 'Bogotá', province: 'DC', country_code: 'co', phone: '301' }] }

const infoSetup = ({ open = true, pending = false } = {}) => {
  const toggles = [], clears = [], closes = []
  const Panel = ({ children, static: _static, ...props }) => h('div', props, children)
  const Disclosure = ({ children }) => h('section', null, children); Disclosure.Panel = Panel
  const AccountInfo = createLoader({
    react: { ...React, useEffect: fn => fn() },
    '@lib/util/storefront-error': { storefrontError: value => `safe:${value}` },
    '@headlessui/react': { Disclosure },
    '@modules/common/components/ui': { Badge: ({ children, ...props }) => h('span', props, children), Button: ({ children, isLoading: _loading, ...props }) => h('button', props, children), clx },
    '@lib/hooks/use-toggle-state': { __esModule: true, default: () => ({ state: open, close: () => closes.push('close'), toggle: () => toggles.push('toggle') }) },
    'react-dom': { useFormStatus: () => ({ pending }) },
  })('modules/account/components/account-info/index.tsx').default
  return { AccountInfo, toggles, clears, closes }
}

const find = (node, predicate) => Array.isArray(node) ? node.map(value => find(value, predicate)).find(Boolean) : React.isValidElement(node) ? (predicate(node) ? node : find(node.props.children, predicate)) : null

test('account info renders editable success/error states and delayed toggle', async () => {
  const previousTimeout = globalThis.setTimeout
  const timers = []
  globalThis.setTimeout = (fn, delay) => { timers.push({ fn, delay }); return {} }
  try {
    const x = infoSetup({ open: true, pending: true })
    const tree = x.AccountInfo({ label: 'Nombre', currentInfo: 'Ana López', isSuccess: true, isError: true, errorMessage: 'falló', clearState: () => x.clears.push('clear'), children: h('input', { name: 'first_name' }), 'data-testid': 'editor' })
    const html = await renderHtml(tree)
    assert.match(html, /Ana López/)
    assert.match(html, /Nombre.*se actualizó correctamente/)
    assert.match(html, /safe:falló/)
    assert.match(html, /Cancelar/)
    assert.match(html, /max-h-\[1000px\]/)
    assert.deepEqual(x.closes, ['close'])
    find(tree, node => node.props['data-testid'] === 'edit-button').props.onClick()
    assert.deepEqual(x.clears, ['clear'])
    assert.equal(timers[0].delay, 100)
    timers[0].fn()
    assert.deepEqual(x.toggles, ['toggle'])
  } finally { globalThis.setTimeout = previousTimeout }
})

test('closed account info supports React-node summaries and hidden messages', async () => {
  const x = infoSetup({ open: false })
  const html = await renderHtml(h(x.AccountInfo, { label: 'Dirección', currentInfo: h('b', null, 'Casa'), clearState() {} }, h('input')))
  assert.match(html, /Casa/)
  assert.match(html, /Editar/)
  assert.match(html, /max-h-0 opacity-0/)
})

const billingSetup = ({ state = { success: false, error: null } } = {}) => {
  const actions = [], writes = [], infoProps = []
  const Input = ({ label, ...props }) => h('label', null, label, h('input', props))
  const ProfileBillingAddress = createLoader({
    react: { ...React, useState: initial => [initial, value => writes.push(value)], useActionState: (action, initial) => { actions.push(action); return [state ?? initial, action] }, useEffect: fn => fn(), useMemo: fn => fn() },
    '@modules/common/components/input': { __esModule: true, default: Input },
    '@lib/data/customer': { addCustomerAddress: async () => ({ success: true, error: null }), updateCustomerAddress: async () => ({ success: true, error: null }) },
    '../account-info': { __esModule: true, default: ({ children, ...props }) => { infoProps.push(props); return h('section', null, props.currentInfo, children) } },
  })('modules/account/components/profile-billing-address/index.tsx').default
  return { ProfileBillingAddress, actions, writes, infoProps }
}

test('billing profile edits the default address and renders all Colombian fields', async () => {
  const x = billingSetup({ state: { success: true, error: null } })
  const tree = x.ProfileBillingAddress({ customer, regions: [] })
  const html = await renderHtml(tree)
  for (const value of ['Ana', 'López', 'Libros SAS', 'Calle 1', 'Apto 2', '110111', 'Bogotá', 'Colombia', 'Teléfono', 'Departamento']) assert.match(html, new RegExp(value))
  assert.match(html, /value="billing"/)
  assert.equal(x.infoProps[0].isSuccess, false)
  assert.ok(x.writes.includes(true))
  tree.props.onReset()
  x.infoProps[0].clearState()
  assert.ok(x.writes.filter(value => value === false).length >= 2)
})

test('billing profile creates the first address and falls back to customer phone', async () => {
  const x = billingSetup({ state: { success: false, error: 'invalid' } })
  const noAddress = { ...customer, addresses: [] }
  const html = await renderHtml(x.ProfileBillingAddress({ customer: noAddress, regions: [] }))
  assert.match(html, /Sin dirección de facturación/)
  assert.match(html, /value="300"/)
  assert.equal(x.infoProps[0].isError, true)
})

const profileSetup = ({ state = null, pending = false, fail = false } = {}) => {
  const actions = [], updates = []
  const AccountProfile = createLoader({
    react: { ...React, useId: () => 'profile', useActionState: action => { actions.push(action); return [state, action, pending] } },
    '@lib/data/customer': { updateCustomer: async payload => { updates.push(payload); if (fail) throw new Error('offline') } },
  })('modules/literaria/templates/account/AccountProfile.tsx').AccountProfile
  return { AccountProfile, actions, updates }
}

test('editorial account profile submits fields and renders success, pending and error results', async () => {
  let x = profileSetup({ state: { success: true, error: null }, pending: true })
  let html = await renderHtml(x.AccountProfile({ customer }))
  assert.match(html, /Cambios guardados/)
  assert.match(html, /Guardando…/)
  assert.match(html, /id="profile-first_name"/)
  assert.match(html, /disabled=""/)
  const form = new FormData(); form.set('first_name', 'Luisa'); form.set('last_name', 'Pérez'); form.set('phone', '555')
  assert.deepEqual(await x.actions[0](null, form), { success: true, error: null })
  assert.deepEqual(x.updates[0], { first_name: 'Luisa', last_name: 'Pérez', phone: '555' })

  x = profileSetup({ state: { success: false, error: 'offline' }, fail: true })
  html = await renderHtml(x.AccountProfile({ customer: { ...customer, first_name: null, last_name: null, phone: null } }))
  assert.match(html, /offline/)
  const result = await x.actions[0](null, form)
  assert.equal(result.success, false)
  assert.match(result.error, /offline/)
})

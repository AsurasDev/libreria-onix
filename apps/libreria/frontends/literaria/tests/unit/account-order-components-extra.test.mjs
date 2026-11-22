import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const isSegundazo = process.cwd().endsWith('/segundazo')

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  if (typeof node.type === 'function') return walk(node.type(node.props), visit)
  visit(node); walk(node.props.children, visit)
}

test('account layout renders anonymous/authenticated navigation, counts, active route and logout', async () => {
  const calls = []
  const Layout = createLoader({
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    'next/navigation': { useParams: () => ({ countryCode: 'co' }), usePathname: () => '/account/saved' },
    '@lib/data/customer': { signout: async code => calls.push(code) },
    '@lib/wishlist-config': { INTEREST_ENABLED: !isSegundazo },
    '@modules/literaria/lib/wishlist-store': { useWishlist: () => ({ state: { saved: new Set(['p1', 'p2']), interest: new Map([['p3', true]]) } }) },
  })('modules/account/templates/account-layout.tsx').default
  let html = await renderHtml(h(Layout, { customer: null, children: h('span', null, 'Entrar') }))
  assert.match(html, /Entrar/); assert.doesNotMatch(html, /Cerrar sesión/)
  const tree = Layout({ customer: { first_name: 'Ana' }, children: h('span', null, 'Panel') })
  html = await renderHtml(tree)
  assert.match(html, /Hola, <em>Ana<\/em>/)
  assert.match(html, /href="\/account\/saved" class="is-active"/)
  assert.match(html, />2<\/span>/)
  if (isSegundazo) assert.doesNotMatch(html, /Quiero que lo traigan/)
  else assert.match(html, /Quiero que lo traigan/)
  const logout = []; walk(tree, node => { if (node.props['data-testid'] === 'logout-button') logout.push(node.props.onClick) })
  await logout[0](); assert.deepEqual(calls, ['co'])
})

const ui = {
  Heading: props => h('h3', props), Text: props => h('span', props), IconButton: props => h('button', props),
  Input: props => h('input', props), Button: ({ isLoading, ...props }) => h('button', { ...props, 'data-loading': String(Boolean(isLoading)) }),
}

test('transfer request form renders pending error/success states, effect and dismiss action', async () => {
  const states = [
    { success: false, error: 'raw failure', order: null },
    { success: true, error: null, order: { id: 'ord_1', email: 'ana@example.com' } },
  ]
  for (const state of states) {
    const writes = [], actions = []
    const react = { ...React, useState: initial => [state.success || initial, value => writes.push(value)], useActionState: action => { actions.push(action); return [state, action] }, useEffect: fn => fn() }
    const Form = createLoader({
      react, '@lib/data/orders': { createTransferRequest: async () => state }, '@lib/util/storefront-error': { storefrontError: value => `safe:${value}` },
      '@medusajs/icons': { CheckCircleMiniSolid: () => h('i', null, 'ok'), XCircleSolid: () => h('i', null, 'x') },
      '@modules/common/components/ui': ui, '@modules/checkout/components/submit-button': { SubmitButton: props => h('button', props) },
    })('modules/account/components/transfer-request-form/index.tsx').default
    const tree = Form(); const html = await renderHtml(tree)
    if (state.success) { assert.match(html, /ord_1/); assert.match(html, /ana@example.com/); assert.ok(writes.includes(true)) }
    else assert.match(html, /safe:raw failure/)
    const clicks = []; walk(tree, node => { if (node.props.onClick) clicks.push(node.props.onClick) })
    clicks.forEach(fn => fn()); if (state.success) assert.ok(writes.includes(false))
    assert.equal(actions.length, 1)
  }
})

test('transfer actions execute accept/decline success and error transitions and terminal messages', async () => {
  for (const terminal of ['accept-success', 'decline-success', 'open']) {
    const writes = [], calls = []
    const initial = terminal === 'accept-success' ? { accept: 'success', decline: null } : terminal === 'decline-success' ? { accept: null, decline: 'success' } : { accept: null, decline: null }
    let index = 0
    const react = { ...React, useState: value => { const current = index++ === 0 ? null : initial; return [current, next => writes.push(next)] } }
    const Actions = createLoader({
      react,
      '@lib/data/orders': { acceptTransferRequest: async (...args) => { calls.push(['accept', ...args]); return { success: true } }, declineTransferRequest: async (...args) => { calls.push(['decline', ...args]); return { success: false, error: 'No permitido' } } },
      '@modules/common/components/ui': ui,
    })('modules/order/components/transfer-actions/index.tsx').default
    const tree = Actions({ id: 'ord_1', token: 'tok' }); const html = await renderHtml(tree)
    if (terminal === 'accept-success') assert.match(html, /transferido correctamente/)
    if (terminal === 'decline-success') assert.match(html, /rechazada/)
    if (terminal === 'open') {
      const clicks = []; walk(tree, node => { if (node.props.onClick) clicks.push(node.props.onClick) })
      await Promise.all(clicks.map(fn => fn()))
      assert.deepEqual(calls, [['accept', 'ord_1', 'tok'], ['decline', 'ord_1', 'tok']])
      assert.ok(writes.some(value => value?.accept === 'pending'))
      assert.ok(writes.some(value => value?.decline === 'error'))
      assert.ok(writes.includes('No permitido'))
    }
  }
})

test('cart totals formats optional values, discount and zero fallbacks', async () => {
  const Totals = createLoader({ '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code}:${amount}` } })('modules/common/components/cart-totals/index.tsx').default
  let html = await renderHtml(h(Totals, { totals: { currency_code: 'cop', total: 120, item_subtotal: 100, shipping_subtotal: 30, tax_total: 10, discount_subtotal: 20 } }))
  for (const value of ['cop:100', 'cop:30', 'cop:10', 'cop:20', 'cop:120']) assert.match(html, new RegExp(value))
  assert.match(html, /cart-discount/)
  html = await renderHtml(h(Totals, { totals: { currency_code: 'cop', total: null } }))
  assert.doesNotMatch(html, /cart-discount/)
  assert.equal((html.match(/cop:0/g) || []).length, 4)
})

const profileSetup = ({ fail = false, actionState = { success: true, error: null } } = {}) => {
  const calls = [], writes = [], actions = []
  const react = { ...React, useState: initial => [initial, value => writes.push(value)], useActionState: (action, initial) => { actions.push(action); return [actionState ?? initial, action] }, useEffect: fn => fn() }
  const mocks = {
    react, '@lib/data/customer': { updateCustomer: async value => { calls.push(value); if (fail) throw Error('offline') } },
    '@modules/common/components/input': { __esModule: true, default: props => h('input', props) },
    '../account-info': { __esModule: true, default: ({ children, currentInfo, clearState, isSuccess: _success, isError: _error, errorMessage: _message, ...props }) => h('section', props, currentInfo, children, h('button', { onClick: clearState }, 'clear')) },
  }
  const load = createLoader(mocks)
  return { load, calls, writes, actions }
}

test('profile editors submit name/phone/email, expose errors, clear state and keep password safe', async () => {
  const customer = { first_name: 'Ana', last_name: 'Ríos', email: 'ana@example.com', phone: '300' }
  for (const [file, values, expected] of [
    ['profile-name/index.tsx', { first_name: 'Luz', last_name: 'Sur' }, { first_name: 'Luz', last_name: 'Sur' }],
    ['profile-phone/index.tsx', { phone: '301' }, { phone: '301' }],
    ['profile-email/index.tsx', { email: 'new@example.com' }, null],
  ]) {
    for (const fail of [false, true]) {
      const x = profileSetup({ fail, actionState: { success: !fail, error: fail ? 'falló' : null } })
      const Component = x.load(`modules/account/components/${file}`).default
      const tree = Component({ customer }); const html = await renderHtml(tree)
      assert.match(html, /account-(name|phone|email)-editor/)
      const form = new FormData(); for (const [key, value] of Object.entries(values)) form.set(key, value)
      const result = await x.actions[0]({}, form)
      assert.equal(result.success, !fail || expected === null)
      if (expected) assert.deepEqual(x.calls[0], expected)
      const clicks = []; walk(tree, node => { if (node.props.onClick) clicks.push(node.props.onClick) }); clicks.forEach(fn => fn())
      assert.ok(x.writes.includes(false))
    }
  }
  const x = profileSetup()
  const Password = x.load('modules/account/components/profile-password/index.tsx').default
  const tree = Password({ customer }); const html = await renderHtml(tree)
  assert.match(html, /La contraseña no se muestra por seguridad/)
  const forms = []; walk(tree, node => { if (node.type === 'form') forms.push(node) })
  forms[0].props.onReset(); await forms[0].props.action()
  assert.ok(x.writes.includes(false))
})

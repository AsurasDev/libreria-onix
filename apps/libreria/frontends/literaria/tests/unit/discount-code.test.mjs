import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const setup = ({ fail = false, states = [true, ''] } = {}) => {
  let index = 0
  const writes = [], applied = []
  const useState = initial => [index < states.length ? states[index++] : initial, value => writes.push(value)]
  const Box = ({ children, ...props }) => h('div', props, children)
  const DiscountCode = createLoader({
    react: { ...React, useState },
    '@modules/common/components/ui': { Badge: Box, Heading: ({ children, ...props }) => h('h3', props, children), Input: props => h('input', props), Label: ({ children, ...props }) => h('label', props, children), Text: ({ children, ...props }) => h('p', props, children) },
    '@lib/data/cart': { applyPromotions: async codes => { applied.push(codes); if (fail) throw new Error('Código inválido') } },
    '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code} ${amount}` },
    '@modules/common/icons/trash': { __esModule: true, default: () => h('i', null, 'trash') },
    '../error-message': { __esModule: true, default: ({ error }) => h('span', null, error || '') },
    '../submit-button': { SubmitButton: ({ children, ...props }) => h('button', props, children) },
  })('modules/checkout/components/discount-code/index.tsx').default
  return { DiscountCode, writes, applied }
}
const findAll = (node, predicate, out = []) => { if (Array.isArray(node)) node.forEach(value => findAll(value, predicate, out)); else if (React.isValidElement(node)) { if (predicate(node)) out.push(node); findAll(node.props.children, predicate, out) } return out }

test('discount panel renders percentage, fixed and automatic promotions and removes manual codes', async () => {
  const promotions = [
    { id: 'p1', code: 'DIEZ', is_automatic: false, application_method: { type: 'percentage', value: 10, currency_code: 'cop' } },
    { id: 'p2', code: 'FIJO', is_automatic: false, application_method: { type: 'fixed', value: 5000, currency_code: 'cop' } },
    { id: 'p3', code: 'AUTO', is_automatic: true, application_method: { type: 'percentage', value: 5, currency_code: 'cop' } },
    { id: 'p4', code: undefined, is_automatic: false, application_method: {} },
  ]
  const x = setup({ states: [true, 'Mensaje previo'] })
  const tree = x.DiscountCode({ cart: { promotions } })
  const html = await renderHtml(tree)
  for (const value of ['Añadir código', 'Promociones aplicadas', 'DIEZ', '10%', 'FIJO', 'cop 5000', 'AUTO', 'Mensaje previo']) assert.match(html, new RegExp(value))
  const removes = findAll(tree, node => node.props['data-testid'] === 'remove-discount-button')
  assert.equal(removes.length, 3)
  await removes[0].props.onClick()
  await removes[2].props.onClick()
  assert.deepEqual(x.applied, [['FIJO', 'AUTO']])
  findAll(tree, node => node.props['data-testid'] === 'add-discount-button')[0].props.onClick()
  assert.ok(x.writes.includes(false))
})

test('promotion form adds codes, clears input, ignores empty values and reports failures', async () => {
  const previousDocument = globalThis.document
  const input = { value: 'PROMO' }
  globalThis.document = { getElementById: id => id === 'promotion-input' ? input : null }
  try {
    let x = setup()
    let tree = x.DiscountCode({ cart: { promotions: [{ id: 'p', code: 'BASE' }] } })
    let form = findAll(tree, node => node.type === 'form')[0]
    const data = new FormData(); data.set('code', 'NUEVO')
    await form.props.action(data)
    assert.deepEqual(x.applied, [['BASE', 'NUEVO']])
    assert.equal(input.value, '')
    await form.props.action(new FormData())
    assert.equal(x.applied.length, 1)

    x = setup({ fail: true })
    tree = x.DiscountCode({ cart: { promotions: [] } })
    form = findAll(tree, node => node.type === 'form')[0]
    const bad = new FormData(); bad.set('code', 'MALO')
    await form.props.action(bad)
    assert.ok(x.writes.includes('Código inválido'))
  } finally { globalThis.document = previousDocument }
})

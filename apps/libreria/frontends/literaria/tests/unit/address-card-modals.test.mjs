import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const address = { id: 'addr_1', first_name: 'Ana', last_name: 'López', company: 'Libros SAS', address_1: 'Calle 1', address_2: 'Apto 2', postal_code: '110111', city: 'Bogotá', province: 'DC', country_code: 'co', phone: '300' }
const region = { id: 'reg_co', countries: [{ iso_2: 'co', display_name: 'Colombia' }] }

const setup = ({ stateValues = [], formState = { success: false, error: null }, modalOpen = true } = {}) => {
  let stateIndex = 0
  const writes = [], toggles = [], deleted = [], added = [], updated = []
  const useState = initial => [stateIndex < stateValues.length ? stateValues[stateIndex++] : initial, value => writes.push(value)]
  const useActionState = action => [formState, action]
  const Modal = ({ children, isOpen, close: _close, ...props }) => h('section', { ...props, 'data-open': isOpen }, children)
  Modal.Title = ({ children }) => h('header', null, children)
  Modal.Body = ({ children }) => h('main', null, children)
  Modal.Footer = ({ children }) => h('footer', null, children)
  const Input = ({ label, ...props }) => h('label', null, label, h('input', props))
  const mocks = {
    react: { ...React, useState, useActionState, useEffect: fn => fn() },
    '@lib/data/customer': { addCustomerAddress: async (...args) => { added.push(args); return { success: true, error: null } }, deleteCustomerAddress: async id => deleted.push(id), updateCustomerAddress: async (...args) => { updated.push(args); return { success: true, error: null } } },
    '@lib/hooks/use-toggle-state': { __esModule: true, default: () => ({ state: modalOpen, open: () => toggles.push('open'), close: () => toggles.push('close') }) },
    '@medusajs/icons': { Plus: () => h('i', null, 'plus'), PencilSquare: () => h('i', null, 'edit-icon'), Trash: () => h('i', null, 'trash') },
    '@modules/checkout/components/country-select': { __esModule: true, default: ({ region: _region, ...props }) => h('select', props, h('option', { value: 'co' }, 'Colombia')) },
    '@modules/checkout/components/submit-button': { SubmitButton: ({ children, ...props }) => h('button', props, children) },
    '@modules/common/components/input': { __esModule: true, default: Input },
    '@modules/common/components/modal': { __esModule: true, default: Modal },
    '@modules/common/components/ui': { Button: ({ children, ...props }) => h('button', props, children), Heading: ({ children, ...props }) => h('h2', props, children), Text: ({ children, ...props }) => h('p', props, children), clx: (...values) => values.map(value => typeof value === 'string' ? value : Object.entries(value || {}).filter(([, enabled]) => enabled).map(([key]) => key).join(' ')).join(' ') },
    '@modules/common/icons/spinner': { __esModule: true, default: () => h('i', null, 'spinner') },
  }
  const load = createLoader(mocks)
  return { AddAddress: load('modules/account/components/address-card/add-address.tsx').default, EditAddress: load('modules/account/components/address-card/edit-address-modal.tsx').default, writes, toggles, deleted, added, updated }
}

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(item => walk(item, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  walk(node.props.children, visit)
}

test('add-address modal renders every field, error state and wired actions', async () => {
  const x = setup({ formState: { success: false, error: 'Dirección inválida' } })
  const tree = x.AddAddress({ region, addresses: [] })
  const html = await renderHtml(tree)
  for (const value of ['Nueva dirección', 'Añadir dirección', 'Nombre', 'Apellidos', 'Empresa', 'Dirección', 'Código postal', 'Ciudad', 'Departamento', 'Teléfono', 'Colombia', 'Dirección inválida']) assert.match(html, new RegExp(value))
  const buttons = [], forms = []
  walk(tree, node => { if (node.type === 'button' || node.props['data-testid']?.includes('button')) buttons.push(node); if (node.type === 'form') forms.push(node) })
  buttons.find(node => node.props['data-testid'] === 'add-address-button').props.onClick()
  buttons.find(node => node.props['data-testid'] === 'cancel-button').props.onClick()
  await forms[0].props.action({}, new FormData())
  assert.deepEqual(x.toggles, ['open', 'close'])
  assert.equal(x.added.length, 1)
  assert.ok(x.writes.includes(false))
})

test('successful add-address action triggers the modal completion effect', async () => {
  const x = setup({ stateValues: [true], formState: { success: true, error: null }, modalOpen: false })
  const html = await renderHtml(x.AddAddress({ region, addresses: [] }))
  assert.doesNotMatch(html, /Dirección inválida/)
  assert.ok(x.writes.includes(false) && x.writes.includes(true))
  assert.ok(x.toggles.includes('close'))
})

test('edit-address card renders details and wires edit, delete, cancel and save', async () => {
  const x = setup({ stateValues: [false, false], formState: { success: false, error: 'No guardada' } })
  const tree = x.EditAddress({ region, address, isActive: true })
  const html = await renderHtml(tree)
  for (const value of ['Ana', 'López', 'Libros SAS', 'Calle 1', 'Apto 2', '110111', 'Bogotá', 'DC', 'CO', 'Editar dirección', 'No guardada']) assert.match(html, new RegExp(value))
  assert.match(html, /border-gray-900/)
  const buttons = [], forms = []
  walk(tree, node => { if (node.type === 'button' || node.props['data-testid']?.includes('button')) buttons.push(node); if (node.type === 'form') forms.push(node) })
  buttons.find(node => node.props['data-testid'] === 'address-edit-button').props.onClick()
  await buttons.find(node => node.props['data-testid'] === 'address-delete-button').props.onClick()
  buttons.find(node => node.props['data-testid'] === 'cancel-button').props.onClick()
  await forms[0].props.action({ addressId: 'addr_1' }, new FormData())
  assert.deepEqual(x.deleted, ['addr_1'])
  assert.equal(x.updated.length, 1)
  assert.ok(x.toggles.includes('open') && x.toggles.includes('close'))
  assert.ok(x.writes.includes(true) && x.writes.includes(false))
})

test('edit-address pending and success states close safely and show a spinner', async () => {
  const x = setup({ stateValues: [true, true], formState: { success: true, error: null } })
  const html = await renderHtml(x.EditAddress({ region, address: { ...address, company: '', address_2: '', province: '' } }))
  assert.match(html, /spinner/)
  assert.doesNotMatch(html, /Libros SAS|Apto 2|DC,/)
  assert.ok(x.toggles.includes('close'))
  assert.ok(x.writes.includes(false) && x.writes.includes(true))
})

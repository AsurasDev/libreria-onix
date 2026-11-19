import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const addresses = [{ id: 'addr_1', address_name: 'Casa', first_name: 'Ana', last_name: 'López', address_1: 'Calle 1', address_2: 'Apto 2', city: 'Bogotá', province: 'DC', postal_code: '110111', phone: '300', country_code: 'co', is_default_shipping: true }, { id: 'addr_2', address_name: '', first_name: 'Luis', last_name: 'Pérez', address_1: 'Carrera 2', address_2: '', city: 'Cali', province: '', country_code: 'co' }]

const setup = ({ editing = null, showNew = false, actionState = { success: false, error: null }, pending = false } = {}) => {
  let stateIndex = 0
  const stateValues = [editing, showNew], writes = [], deleted = [], added = [], updated = [], actions = []
  const useState = initial => [stateIndex < stateValues.length ? stateValues[stateIndex++] : initial, value => writes.push(value)]
  const useActionState = (action, initial) => { actions.push(action); return [actionState || initial, action, pending] }
  const AccountAddresses = createLoader({
    react: { ...React, useState, useActionState, useId: (() => { let id = 0; return () => `address-${++id}` })() },
    '@lib/data/customer': {
      addCustomerAddress: async (state, form) => { added.push([state, form]); return { success: true, error: null } },
      deleteCustomerAddress: async id => deleted.push(id),
      updateCustomerAddress: async (state, form) => { updated.push([state, form.get('addressId')]); return { success: true, error: null } },
    },
  })('modules/literaria/templates/account/AccountAddresses.tsx').AccountAddresses
  return { AccountAddresses, writes, deleted, added, updated, actions }
}

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(item => walk(item, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  walk(node.props.children, visit)
}
const text = node => React.Children.toArray(node.props.children).filter(value => typeof value === 'string').join('')

test('address list renders labels, defaults and complete Colombian address details', async () => {
  const x = setup()
  const tree = x.AccountAddresses({ addresses })
  const html = await renderHtml(tree)
  for (const value of ['Casa', 'Dirección', 'Predeterminada', 'Ana', 'Calle 1', 'Apto 2', 'Bogotá', 'DC', 'Agregar dirección']) assert.match(html, new RegExp(value))
  const buttons = []
  walk(tree, node => { if (node.type === 'button') buttons.push(node) })
  await buttons.find(node => text(node) === 'Eliminar').props.onClick()
  buttons.find(node => text(node) === 'Editar').props.onClick()
  buttons.find(node => node.props.className?.includes('address-card--new')).props.onClick()
  assert.deepEqual(x.deleted, ['addr_1'])
  assert.ok(x.writes.includes('addr_1') && x.writes.includes(true))
})

test('editing and creation forms use unique ids, surface errors and invoke their actions', async () => {
  const x = setup({ editing: 'addr_1', showNew: true, actionState: { success: false, error: 'Revisa la dirección' }, pending: true })
  const tree = x.AccountAddresses({ addresses })
  const html = await renderHtml(tree)
  assert.match(html, /address-card--editing/)
  assert.match(html, /Revisa la dirección/)
  assert.match(html, /Guardando…/)
  assert.equal((html.match(/Guardar dirección/g) || []).length, 0)
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  assert.match(html, /value="addr_1"/)
  assert.match(html, /value="co"/)

  const updateForm = new FormData()
  await x.actions[0]({ success: false, error: null }, updateForm)
  await x.actions[1]({ success: false, error: null }, new FormData())
  assert.deepEqual(x.updated, [[{ addressId: 'addr_1' }, 'addr_1']])
  assert.equal(x.added[0][0].isDefaultBilling, false)

  const forms = []
  walk(tree, node => { if (typeof node.type === 'function' && node.props.onCancel) forms.push(node) })
  forms.forEach(node => node.props.onCancel())
  assert.ok(x.writes.includes(null) && x.writes.includes(false))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'
const brand = { isSegundazo: true, storeName: 'Segundazo Libros', storeSalesChannelId: 'sc_segundazo' }
const load = createLoader({ ...nextMocks, '@lib/store-brand': brand })
test('separate storefront presents Segundazo in navigation and checkout', async () => {
  const { default: Nav } = load('modules/literaria/components/Nav.tsx')
  const nav = await renderHtml(React.createElement(Nav, { cartCount: 0, onSearch() {} }))
  assert.match(nav, /Segundazo Libros/)
  assert.doesNotMatch(nav, /Literaria/)
  const { default: Checkout } = load('app/[countryCode]/(checkout)/layout.tsx')
  const checkout = await renderHtml(React.createElement(Checkout, null, 'Compra'))
  assert.match(checkout, /Segundazo Libros/)
  assert.doesNotMatch(checkout, /Literaria/)
})

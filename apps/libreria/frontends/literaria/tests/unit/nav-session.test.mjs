import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'

const render = (wishlist) => {
  const Nav = createLoader({
    ...nextMocks,
    '@lib/store-brand': { storeName: 'Tienda' },
    '../lib/wishlist-store': { useWishlist: () => wishlist },
  })('modules/literaria/components/Nav.tsx').default
  return renderHtml(React.createElement(Nav, { cartCount: 2, onSearch() {} }))
}

test('without a session the nav shows no saved count and the generic account link', async () => {
  const html = await render({ signedIn: false, customerName: null, state: { saved: new Set(['a']) } })
  assert.doesNotMatch(html, /nav__saved-count/)
  assert.match(html, /aria-label="Guardados"/)
  assert.match(html, /class="nav__account"[^>]*>Cuenta</)
})

test('with a session the nav counts saved books and names the reader', async () => {
  const html = await render({ signedIn: true, customerName: 'María', state: { saved: new Set(['a', 'b', 'c']) } })
  assert.match(html, /class="nav__saved-count" aria-hidden="true">3</)
  assert.match(html, /aria-label="Guardados, 3 libros"/)
  assert.match(html, /aria-label="Tu cuenta, María"[^>]*>María</)
  const unnamed = await render({ signedIn: true, customerName: '', state: { saved: new Set(['a']) } })
  assert.match(unnamed, />Cuenta</)
  assert.match(unnamed, /Guardados, 1 libro"/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'

const NAV = 'modules/literaria/components/Nav.tsx'
const baseMocks = {
  ...nextMocks,
  '@lib/store-brand': { storeName: 'Tienda' },
  '../lib/wishlist-store': { useWishlist: () => ({ signedIn: false, state: { saved: new Set() } }) },
}

// Tiny hook runtime that keeps the order that matters after SSR:
// hydration commit -> (a tap can land here) -> passive effects flush.
function mountNav(initialPath) {
  const route = { path: initialPath }
  const slots = []
  let cursor = 0, dirty = false, pending = [], tree
  const hooks = {
    useState(init) {
      const k = cursor++
      if (!(k in slots)) slots[k] = { v: typeof init === 'function' ? init() : init }
      const s = slots[k]
      return [s.v, (next) => { s.v = typeof next === 'function' ? next(s.v) : next; dirty = true }]
    },
    useRef(init) { const k = cursor++; if (!(k in slots)) slots[k] = { current: init }; return slots[k] },
    useEffect(fn, deps) {
      const k = cursor++, prev = slots[k]
      if (prev && deps && deps.every((d, j) => Object.is(d, prev.deps[j]))) return
      pending.push(() => { prev?.cleanup?.(); const cleanup = fn(); slots[k] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : null } })
    },
  }
  const load = createLoader({
    ...baseMocks,
    react: { ...React, ...hooks },
    'next/navigation': { ...nextMocks['next/navigation'], usePathname: () => route.path },
  })
  const Nav = load(NAV).default
  const render = () => { do { dirty = false; cursor = 0; pending = []; tree = Nav({ cartCount: 0, onSearch() {} }) } while (dirty) }
  const flush = () => { while (pending.length) { const run = pending; pending = []; run.forEach((f) => f()); if (dirty) render() } }
  const find = (node) => {
    if (!node || typeof node !== 'object') return null
    if (Array.isArray(node)) { for (const n of node) { const r = find(n); if (r) return r } return null }
    if (node.props?.className === 'nav__menu') return node
    return find(node.props?.children)
  }
  const button = () => find(tree)
  const links = () => { const stack = [tree]; while (stack.length) { const n = stack.pop(); if (Array.isArray(n)) stack.push(...n); else if (n?.props) { if (n.props.id === 'nav-links') return n; stack.push(n.props.children) } } }
  const api = {
    button, flush,
    open: () => button().props['aria-expanded'],
    label: () => button().props.children,
    panelOpen: () => links().props.className.includes('is-open'),
    tap: () => { button().props.onClick(); render() },
    navigate: (path) => { route.path = path; render(); flush() },
  }
  render()
  return api
}

const withDocument = (fn) => () => {
  const had = 'document' in globalThis, prev = globalThis.document
  globalThis.document = { addEventListener() {}, removeEventListener() {} }
  try { return fn() } finally { if (had) globalThis.document = prev; else delete globalThis.document }
}

test('SSR menu button is not operable before hydration and starts closed', async () => {
  const Nav = createLoader(baseMocks)(NAV).default
  const html = await renderHtml(React.createElement(Nav, { cartCount: 0, onSearch() {} }))
  const tag = html.match(/<button(?=[^>]*class="nav__menu")[^>]*>[^<]*/)?.[0]
  assert.ok(tag, 'menu button rendered')
  assert.match(tag, /\sdisabled=""/)
  assert.match(tag, /aria-expanded="false"/)
  assert.match(tag, />Menú$/)
})

test('menu becomes operable after mount and a tap is not reverted by mount effects', withDocument(() => {
  const nav = mountNav('/')
  assert.equal(nav.button().props.disabled, true)
  // A tap delivered between the hydration commit and the passive effects flush.
  nav.tap()
  nav.flush()
  assert.equal(nav.button().props.disabled, false)
  assert.equal(nav.open(), true)
  assert.equal(nav.label(), 'Cerrar')
  assert.equal(nav.panelOpen(), true)
}))

test('menu stays open on re-render and closes only on a real route change', withDocument(() => {
  const nav = mountNav('/')
  nav.flush()
  nav.tap()
  nav.flush()
  assert.equal(nav.open(), true)
  nav.navigate('/')
  assert.equal(nav.open(), true, 'same pathname keeps it open')
  nav.navigate('/autor')
  assert.equal(nav.open(), false)
  assert.equal(nav.label(), 'Menú')
  assert.equal(nav.panelOpen(), false)
  nav.tap()
  assert.equal(nav.open(), true)
  nav.tap()
  assert.equal(nav.open(), false, 'the button still toggles closed')
}))

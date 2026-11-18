import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

// Minimal DOM, same surface as search-focus.test.mjs, plus shiftKey on key presses.
function makeDom() {
  const listeners = {}
  const document = { activeElement: null, listeners }
  const el = (name, parent) => {
    const attrs = new Map()
    const node = {
      name, parentElement: parent ?? null, children: [], tagName: name.toUpperCase(), isConnected: true,
      setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k),
      hasAttribute: (k) => attrs.has(k), getAttribute: (k) => attrs.get(k) ?? null,
      querySelectorAll: () => node.focusables ?? [],
      contains: (other) => other === node || (node.focusables ?? []).includes(other),
      focus: () => { if (node.isConnected) document.activeElement = node },
    }
    parent?.children.push(node)
    return node
  }
  document.body = el('body')
  document.body.style = { overflow: 'auto' }
  document.addEventListener = (t, fn) => { (listeners[t] ??= new Set()).add(fn) }
  document.removeEventListener = (t, fn) => listeners[t]?.delete(fn)
  document.press = (key, shiftKey = false) => listeners.keydown?.forEach((fn) => fn({ key, shiftKey, preventDefault() {} }))
  const detach = (node) => {
    node.isConnected = false
    const siblings = node.parentElement.children
    siblings.splice(siblings.indexOf(node), 1)
  }
  return { document, el, detach }
}

// One loader = one module instance, shared by every dialog of a page (as in the browser).
function harness() {
  const dom = makeDom()
  globalThis.document = dom.document
  const mod = createLoader({ react: { useEffect: (fn) => pending.push(fn) } })('modules/literaria/lib/use-modal.ts')
  let pending = []
  const mount = (root, onClose) => {
    pending = []
    mod.useModal({ current: root }, onClose)
    const cleanups = pending.map((fn) => fn()).filter(Boolean)
    return () => cleanups.reverse().forEach((c) => c())
  }
  return { ...dom, mod, mount }
}

const page = () => {
  const t = harness()
  const nav = t.el('nav', t.document.body)
  const main = t.el('main', t.document.body)
  const toast = t.el('div', t.document.body)
  toast.setAttribute('aria-hidden', 'false') // a pre-existing value must survive
  return { ...t, nav, main, toast }
}

test('#4 nested dialogs: only the top one handles Tab/Escape; closing it keeps the search', () => {
  const t = page()
  const search = t.el('div', t.document.body)
  const input = t.el('input', search); const heart = t.el('button', search)
  search.focusables = [input, heart]
  let searchOpen = true
  const unmountSearch = t.mount(search, () => { searchOpen = false })
  heart.focus()

  // Heart opens the sign-in gate as a sibling dialog.
  const wish = t.el('div', t.document.body)
  const close = t.el('button', wish); const google = t.el('button', wish); const later = t.el('button', wish)
  wish.focusables = [close, google, later]
  let wishOpen = true
  const unmountWish = t.mount(wish, () => { wishOpen = false })
  close.focus()
  assert.ok(search.hasAttribute('inert'), 'lower dialog is background of the top one')
  assert.ok(!wish.hasAttribute('inert'))
  assert.equal(t.document.listeners.keydown.size, 1, 'one shared key listener')

  // Tab walks the top dialog instead of being stuck on "Cerrar".
  google.focus(); t.document.press('Tab')
  assert.equal(t.document.activeElement, google, 'Tab inside the top dialog is left to the browser, not pulled back to Cerrar')
  later.focus(); t.document.press('Tab')
  assert.equal(t.document.activeElement, close, 'Tab on the last item wraps to the first of the top dialog')
  t.document.press('Tab', true)
  assert.equal(t.document.activeElement, later, 'Shift+Tab on the first wraps to the last')

  // Escape closes only the top dialog.
  t.document.press('Escape')
  assert.equal(wishOpen, false); assert.equal(searchOpen, true)
  unmountWish(); t.detach(wish)
  assert.ok(!search.hasAttribute('inert') && search.getAttribute('aria-hidden') === null, 'search usable again')
  assert.ok(t.nav.hasAttribute('inert') && t.main.hasAttribute('inert'), 'page stays behind the search')
  assert.equal(t.document.body.style.overflow, 'hidden', 'scroll still locked by the search')
  heart.focus() // owner (wishlist store) returns focus to the heart
  t.document.press('Tab')
  assert.equal(t.document.activeElement, input, 'search traps Tab again')

  // Last dialog closes: everything restored as before.
  t.document.press('Escape')
  assert.equal(searchOpen, false)
  unmountSearch(); t.detach(search)
  for (const n of [t.nav, t.main]) assert.ok(!n.hasAttribute('inert') && n.getAttribute('aria-hidden') === null)
  assert.equal(t.toast.getAttribute('aria-hidden'), 'false')
  assert.equal(t.document.body.style.overflow, 'auto')
  assert.equal(t.document.listeners.keydown.size, 0, 'no listener leaks')
  assert.equal(t.mod.__modalStackSize(), 0)
})

test('#4 StrictMode mount/cleanup/mount and onClose changes keep one entry per dialog', () => {
  const t = page()
  const dialog = t.el('div', t.document.body)
  dialog.focusables = [t.el('button', dialog)]
  t.mount(dialog, () => {})() // StrictMode's first, discarded pass
  assert.equal(t.mod.__modalStackSize(), 0)
  assert.equal(t.document.body.style.overflow, 'auto')
  let calls = 0
  const unmount = t.mount(dialog, () => { calls++ })
  assert.equal(t.mod.__modalStackSize(), 1)
  t.document.press('Escape')
  assert.equal(calls, 1)
  unmount()
  assert.equal(t.mod.__modalStackSize(), 0)
  assert.equal(t.document.listeners.keydown.size, 0)
  assert.ok(!t.nav.hasAttribute('inert'))
})

test('#4 closing a lower dialog first does not leave the page inert or scroll-locked', () => {
  const t = page()
  const a = t.el('div', t.document.body); a.focusables = [t.el('button', a)]
  const unmountA = t.mount(a, () => {})
  const b = t.el('div', t.document.body); b.focusables = [t.el('button', b)]
  const unmountB = t.mount(b, () => {})
  unmountA(); t.detach(a) // e.g. route change unmounts the search under the gate
  assert.ok(t.nav.hasAttribute('inert'), 'top dialog still modal')
  unmountB(); t.detach(b)
  assert.ok(![t.nav, t.main].some((n) => n.hasAttribute('inert') || n.getAttribute('aria-hidden')))
  assert.equal(t.document.body.style.overflow, 'auto')
})

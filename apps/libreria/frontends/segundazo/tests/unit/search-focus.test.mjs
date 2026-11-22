import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

// Minimal DOM: just enough surface for useModal and the opener tracker.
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
      inert: () => attrs.has('inert'),
    }
    parent?.children.push(node)
    return node
  }
  document.body = el('body')
  document.body.style = { overflow: '' }
  document.addEventListener = (t, fn) => { (listeners[t] ??= new Set()).add(fn) }
  document.removeEventListener = (t, fn) => listeners[t]?.delete(fn)
  document.contains = (n) => n.isConnected
  document.press = (key) => listeners.keydown?.forEach((fn) => fn({ key, preventDefault() {}, shiftKey: false }))
  return { document, el }
}

// Runs the hook's effects like React would: mount() runs them, unmount() runs cleanups.
function mountModal(useModal, root, onClose) {
  const effects = []
  const cleanups = []
  const react = { useEffect: (fn) => effects.push(fn) }
  const hook = createLoader({ react })('modules/literaria/lib/use-modal.ts').useModal
  hook({ current: root }, onClose)
  for (const fn of effects) { const c = fn(); if (c) cleanups.push(c) }
  return () => cleanups.reverse().forEach((c) => c())
}

const setup = () => {
  const dom = makeDom()
  globalThis.document = dom.document
  const main = dom.el('main', dom.document.body)
  const nav = dom.el('nav', main)
  const opener = dom.el('button', nav)
  const content = dom.el('div', main)
  const outside = dom.el('div', dom.document.body)
  return { ...dom, main, nav, opener, content, outside }
}

test('R1: first lazy open (fallback -> real dialog) returns focus to the real opener on Escape', () => {
  const t = setup()
  const { createOpenerTracker } = createLoader({})('modules/literaria/lib/opener-tracker.ts')
  const tracker = createOpenerTracker()
  t.opener.focus()
  tracker.capture(t.opener, t.document.activeElement, t.document.body) // before any lazy UI mounts

  // Fallback dialog mounts and autofocuses its own close button.
  const fallback = t.el('div', t.main)
  const fallbackClose = t.el('button', fallback)
  fallback.focusables = [fallbackClose]
  let open = true
  const closeSearch = () => { open = false }
  const unmountFallback = mountModal(null, fallback, closeSearch)
  fallbackClose.focus()
  assert.ok(t.nav.hasAttribute('inert'))
  assert.equal(t.document.body.style.overflow, 'hidden')

  // Real dialog replaces the fallback: no focus restore may happen in between.
  unmountFallback(); fallback.isConnected = false
  assert.ok(!t.nav.hasAttribute('inert'), 'transition does not leave the page inert')
  assert.equal(tracker.isOpen, true, 'tracker still holds the opener')
  const dialog = t.el('div', t.main)
  const input = t.el('input', dialog)
  dialog.focusables = [input]
  const unmountReal = mountModal(null, dialog, closeSearch)
  input.focus()
  assert.ok(t.nav.hasAttribute('inert') && t.outside.hasAttribute('inert'))

  // Escape -> close -> unmount cleanup -> Shell effect restores.
  t.document.press('Escape')
  assert.equal(open, false)
  unmountReal(); dialog.isConnected = false
  assert.equal(tracker.restore(), true)
  assert.equal(t.document.activeElement, t.opener)
  assert.ok(![t.nav, t.content, t.main, t.outside].some((n) => n.hasAttribute('inert') || n.getAttribute('aria-hidden')))
  assert.equal(t.document.body.style.overflow, '')
  assert.equal(t.document.listeners.keydown.size, 0, 'no key listeners leak')
})

test('R1: the error fallback and the close button also restore the opener', () => {
  const t = setup()
  const { createOpenerTracker } = createLoader({})('modules/literaria/lib/opener-tracker.ts')
  const tracker = createOpenerTracker()
  tracker.capture(t.opener, null, t.document.body)
  const notice = t.el('div', t.main)
  const close = t.el('button', notice)
  notice.focusables = [close]
  const unmount = mountModal(null, notice, () => {})
  close.focus() // user clicks "Cerrar" in the failure notice
  unmount(); notice.isConnected = false
  assert.equal(tracker.restore(), true)
  assert.equal(t.document.activeElement, t.opener)
})

test('R1: every entry point records its opener; repeated Ctrl/Cmd+K keeps the first one', () => {
  const { createOpenerTracker } = createLoader({})('modules/literaria/lib/opener-tracker.ts')
  const body = {}
  const focusable = (name) => ({ name, isConnected: true, focus() { this.focused = true } })
  // Toolbar button (explicit element, e.g. Safari where click does not focus buttons).
  let tracker = createOpenerTracker(); let toolbar = focusable('toolbar')
  tracker.capture(toolbar, body, body); tracker.restore(); assert.ok(toolbar.focused)
  // FooterSearch event / Ctrl+K: fall back to document.activeElement.
  tracker = createOpenerTracker(); const footer = focusable('footer')
  tracker.capture(undefined, footer, body); tracker.capture(undefined, focusable('dialog-input'), body)
  tracker.restore(); assert.ok(footer.focused, 'second open while open does not overwrite the opener')
  // Keyboard shortcut with nothing focused (body): nothing to restore, and no crash.
  tracker = createOpenerTracker(); tracker.capture(undefined, body, body)
  assert.equal(tracker.restore(), false)
  // Opener removed from the page meanwhile: skipped.
  tracker = createOpenerTracker(); const gone = focusable('gone'); gone.isConnected = false
  tracker.capture(gone, null, body); assert.equal(tracker.restore(), false); assert.ok(!gone.focused)
  // Restore is one-shot.
  tracker = createOpenerTracker(); const once = focusable('once'); tracker.capture(once, null, body)
  assert.equal(tracker.restore(), true); assert.equal(tracker.restore(), false)
})

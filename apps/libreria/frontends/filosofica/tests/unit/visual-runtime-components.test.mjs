// Filosófica's own copy of the visual runtime checks. It used to re-export
// Literaria's file; Filosófica now mounts its own nav (#57), so the shell test differs.
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

test('product accordion renders default and custom triggers with optional copy and content mounting', async () => {
  const primitive = {}
  const contentProps = []
  for (const [name, tag] of [['Root', 'section'], ['Item', 'article'], ['Header', 'header'], ['Trigger', 'button'], ['Content', 'div']]) {
    primitive[name] = ({ children, ...props }) => { if (name === 'Content') contentProps.push(props); const { forceMount, ...domProps } = props; return h(tag, { ...domProps, [`data-radix-${name.toLowerCase()}`]: true }, children) }
  }
  const Accordion = createLoader({
    '@radix-ui/react-accordion': primitive,
    '@modules/common/components/ui': { Text: ({ as: Tag = 'p', children, ...props }) => h(Tag, props, children), clx: (...values) => values.filter(Boolean).join(' ') },
  })('modules/products/components/product-tabs/accordion.tsx').default
  const html = await renderHtml(h(Accordion, { type: 'multiple' },
    h(Accordion.Item, { value: 'one', title: 'Ficha', subtitle: 'Edición', description: 'Descripción', className: 'extra', forceMountContent: true }, h('b', null, 'Contenido')),
    h(Accordion.Item, { value: 'two', title: 'Envío', customTrigger: h('i', null, 'personalizado') }, h('b', null, 'Otro')),
  ))
  assert.match(html, /data-radix-root/)
  assert.match(html, /Ficha/)
  assert.match(html, /Edición/)
  assert.match(html, /Descripción/)
  assert.match(html, /Contenido/)
  assert.equal(contentProps[0].forceMount, true)
  assert.equal(contentProps[1].forceMount, undefined)
  assert.match(html, /personalizado/)
  assert.match(html, /group-radix-state-open:rotate-90/)
  assert.match(html, /extra/)
})

test('search notice renders loading and recovery states, wires close, and boundary derives failure UI', async () => {
  const calls = []
  const module = createLoader({
    react: { ...React, useRef: () => ({ current: null }) },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '../lib/use-modal': { useModal: (ref, close) => calls.push(['modal', ref, close]) },
  })('modules/literaria/components/SearchNotice.tsx')
  const close = () => calls.push(['close'])
  let tree = module.SearchNotice({ message: 'Cargando buscador…', onClose: close })
  let html = await renderHtml(tree)
  assert.match(html, /role="dialog"/)
  assert.match(html, /Cargando buscador/)
  assert.doesNotMatch(html, /página de búsqueda/)
  tree.props.onClick()
  const inner = tree.props.children
  inner.props.onClick({ stopPropagation: () => calls.push(['stop']) })
  assert.ok(calls.some(call => call[0] === 'close'))
  assert.ok(calls.some(call => call[0] === 'stop'))

  const derived = module.SearchBoundary.getDerivedStateFromError(new Error('chunk'))
  assert.deepEqual(derived, { failed: true })
  const boundary = new module.SearchBoundary({ onClose: close, children: h('b', null, 'real') })
  assert.match(await renderHtml(boundary.render()), /real/)
  boundary.state = derived
  html = await renderHtml(boundary.render())
  assert.match(html, /No pudimos cargar el buscador/)
  assert.match(html, /href="\/busqueda"/)
})

const cursorSetup = ({ enabled = true, shown = false } = {}) => {
  const writes = [], listeners = new Map(), removed = [], frames = [], cancelled = []
  const cursor = { style: {} }
  let refIndex = 0, stateIndex = 0, cleanup
  const refs = [{ current: cursor }, { current: {} }]
  const mockReact = {
    ...React,
    useRef: () => refs[refIndex++],
    useState: initial => {
      const index = stateIndex++
      const value = index === 0 && shown ? true : index === 1 && shown ? 'Abrir' : index === 2 && shown ? true : initial
      return [value, next => writes.push([index, next])]
    },
    useEffect: fn => { cleanup = fn() },
  }
  const previous = { document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame }
  globalThis.document = {
    body: { classList: { contains: value => enabled && value === 'has-cursor' } },
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => removed.push([name, fn]),
  }
  globalThis.requestAnimationFrame = fn => { frames.push(fn); return frames.length }
  globalThis.cancelAnimationFrame = value => cancelled.push(value)
  const Cursor = createLoader({ react: mockReact })('modules/literaria/components/CustomCursor.tsx').default
  const tree = Cursor()
  return { tree, writes, listeners, removed, frames, cancelled, cursor, cleanup: () => cleanup?.(), restore: () => Object.assign(globalThis, previous) }
}

test('custom cursor stays inert when disabled and tracks hover, motion and cleanup when enabled', async () => {
  let x = cursorSetup({ enabled: false })
  assert.equal(x.listeners.size, 0)
  assert.equal(x.tree.props.children[1].props.style.display, 'none')
  x.restore()

  x = cursorSetup({ shown: true })
  try {
    assert.equal(x.tree.props.children[1].props.className, 'cursor is-hover')
    assert.equal(x.tree.props.children[1].props.style.display, 'block')
    assert.equal(x.listeners.size, 3)
    x.listeners.get('mousemove')({ clientX: 100, clientY: 50 })
    x.frames[0]()
    assert.equal(x.cursor.style.transform, 'translate(20px, 10px)')
    x.listeners.get('mouseover')({ target: { closest: () => ({ getAttribute: () => 'Ver libro' }) } })
    x.listeners.get('mouseover')({ target: { closest: () => null } })
    x.listeners.get('mouseout')()
    assert.ok(x.writes.some(([index, value]) => index === 1 && value === 'Ver libro'))
    assert.ok(x.writes.some(([index, value]) => index === 2 && value === true))
    assert.ok(x.writes.some(([index, value]) => index === 0 && value === true))
    assert.ok(x.writes.some(([index, value]) => index === 2 && value === false))
    x.cleanup()
    assert.deepEqual(x.cancelled, [2])
    assert.equal(x.removed.length, 3)
  } finally { x.restore() }
})

test('shell mounts the Filosófica nav, opens search from keyboard and custom events and observes regular and eager reveals', async () => {
  const writes = [], captures = [], restores = [], listeners = new Map(), removed = [], observers = [], cleanups = []
  let stateIndex = 0, refIndex = 0
  const tracker = { capture: (...args) => captures.push(args) }
  const refs = [{ current: tracker }, { current: false }]
  const mockReact = {
    ...React,
    lazy: () => props => h('aside', { 'data-overlay': props.initialQuery, 'data-open': props.open }, 'overlay'),
    Suspense: ({ children }) => h(React.Fragment, null, children),
    useState: initial => { const index = stateIndex++; const value = index === 0 ? true : index === 1 ? 'semilla' : initial; return [value, next => writes.push([index, next])] },
    useCallback: fn => fn,
    useRef: () => refs[refIndex++],
    useEffect: fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup) },
  }
  const reveal = value => ({ getAttribute: name => name === 'data-reveal' ? value : null, classList: { add: name => writes.push(['class', value, name]) } })
  const regular = reveal(null), eager = reveal('eager')
  const previous = { window: globalThis.window, document: globalThis.document, IntersectionObserver: globalThis.IntersectionObserver }
  globalThis.window = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: (name, fn) => removed.push([name, fn]) }
  globalThis.document = { activeElement: { id: 'active' }, body: { id: 'body' }, querySelectorAll: () => [regular, eager] }
  globalThis.IntersectionObserver = class {
    constructor(callback, options) { this.callback = callback; this.options = options; this.observed = []; this.unobserved = []; this.disconnected = false; observers.push(this) }
    observe(value) { this.observed.push(value) }
    unobserve(value) { this.unobserved.push(value) }
    disconnect() { this.disconnected = true }
  }
  try {
    const Shell = createLoader({
      react: mockReact,
      'next/navigation': { usePathname: () => '/ruta' },
      '../lib/opener-tracker': { createOpenerTracker: () => tracker, restoreOnClose: (...args) => restores.push(args) },
      // #57: the Filosófica nav has no search button; it gets the reader name instead.
      '@modules/filosofica/components/Nav': { __esModule: true, default: props => h('nav', { 'data-cart': props.cartCount, 'data-account': props.accountName, 'data-search': typeof props.onSearch }, 'nav') },
      './SearchNotice': { SearchBoundary: ({ children, onClose }) => h('section', { 'data-boundary': true, onClick: onClose }, children), SearchNotice: ({ message }) => h('p', null, message) },
      './CustomCursor': { __esModule: true, default: () => h('i', null, 'cursor') },
      '../lib/wishlist-store': { WishlistProvider: ({ children, customer, ids }) => h('main', { 'data-customer': customer?.firstName, 'data-ids': ids ? 'yes' : 'no' }, children) },
    })('modules/literaria/components/Shell.tsx').default
    const tree = Shell({ cartCount: 3, customer: { firstName: 'Ana' }, wishlistIds: { saved: [] }, children: h('b', null, 'contenido') })
    const html = await renderHtml(tree)
    assert.match(html, /data-cart="3"/)
    assert.match(html, /data-account="Ana"/)
    assert.match(html, /data-search="undefined"/)
    assert.match(html, /data-overlay="semilla"/)
    assert.match(html, /contenido/)
    assert.equal(restores.length, 1)
    const key = { metaKey: true, ctrlKey: false, key: 'K', preventDefault: () => writes.push(['prevent']) }
    listeners.get('keydown')(key)
    listeners.get('literaria:open-search')({ detail: 'autor' })
    listeners.get('literaria:open-search')({ detail: { invalid: true } })
    assert.equal(captures.length, 3)
    assert.ok(writes.some(([index, value]) => index === 1 && value === 'autor'))
    assert.ok(writes.some(([index, value]) => index === 0 && value === true))
    assert.deepEqual(observers[0].observed, [regular])
    assert.deepEqual(observers[1].observed, [eager])
    observers[0].callback([{ isIntersecting: true, target: regular }, { isIntersecting: false, target: eager }])
    observers[1].callback([{ isIntersecting: true, target: eager }])
    assert.ok(writes.some(call => call[0] === 'class' && call[1] === null))
    for (const cleanup of cleanups) cleanup()
    assert.equal(removed.length, 2)
    assert.ok(observers.every(observer => observer.disconnected))
  } finally { Object.assign(globalThis, previous) }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader } from '../support/load.mjs'

const h = React.createElement
const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  if (typeof node.type === 'function') return walk(node.type(node.props), visit)
  visit(node)
  walk(node.props.children, visit)
}

const rich = {
  books: [{ id: 'p', slug: 'libro', title: 'Libro Ana', isbn: '978', author: 'Ana', publisher: 'Casa', genre: 'Ensayo', year: 2026, price: 5 }],
  authors: [{ slug: 'ana', name: 'Ana', country: '', born: 1980, died: 2020 }],
  publishers: [{ slug: 'casa', name: 'Casa', city: '' }],
}

const setup = ({ data = rich, failed = false, query = 'ana', fetchResponse = { ok: true, json: async () => rich } } = {}) => {
  let stateIndex = 0, refIndex = 0
  const values = [data, failed, query, 0]
  const writes = [], effects = [], pushes = [], closes = [], records = [], timers = [], intervals = [], clears = [], focuses = []
  const refs = [{ current: { focus: () => focuses.push(true) } }, { current: null }]
  const previous = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
  globalThis.fetch = async () => fetchResponse
  globalThis.setTimeout = (fn, ms) => { timers.push([fn, ms]); return 7 }
  globalThis.clearTimeout = id => clears.push(['timeout', id])
  globalThis.setInterval = (fn, ms) => { intervals.push([fn, ms]); return 8 }
  globalThis.clearInterval = id => clears.push(['interval', id])
  const Overlay = createLoader({
    react: { ...React,
      useState: initial => { const index = stateIndex++; const value = values[index] ?? initial; return [value, next => writes.push([index, typeof next === 'function' ? next(value) : next])] },
      useMemo: fn => fn(), useRef: initial => refs[refIndex++] ?? { current: initial }, useEffect: fn => effects.push(fn),
    },
    'next/link': { __esModule: true, default: ({ children, ...props }) => h('a', props, children) },
    'next/navigation': { useRouter: () => ({ push: value => pushes.push(value) }) },
    './FrequentSearches': { __esModule: true, default: ({ onSearch }) => h('button', { onClick: () => onSearch('popular') }, 'Frecuentes'), recordSearch: value => records.push(value) },
    './CoverArtwork': { __esModule: true, default: ({ children }) => h('span', null, children) },
    '../lib/util': { fmtCOP: value => String(value), isbnScore: () => 0, norm: value => String(value || '').toLowerCase() },
    '../lib/use-modal': { useModal: () => {} }, '../lib/wishlist-store': { toWishBook: value => value },
    './SaveButton': { __esModule: true, default: () => h('button', null, 'Guardar') },
  })('modules/literaria/components/SearchOverlay.tsx').default
  const tree = Overlay({ open: true, initialQuery: query, onClose: () => closes.push(true) })
  return { tree, writes, effects, pushes, closes, records, timers, intervals, clears, focuses,
    restore: () => Object.assign(globalThis, previous) }
}

test('overlay effects load, seed, rotate and focus while disposing their resources', async () => {
  const x = setup({ data: null, query: '' })
  try {
    const cleanups = x.effects.map(effect => effect()).filter(value => typeof value === 'function')
    for (let index = 0; index < 6; index++) await Promise.resolve()
    assert.ok(x.writes.some(([index, value]) => index === 0 && value === rich))
    assert.equal(x.intervals[0][1], 2200)
    x.intervals[0][0]()
    assert.ok(x.writes.some(([index, value]) => index === 3 && value === 1))
    assert.equal(x.timers[0][1], 50)
    x.timers[0][0](); assert.equal(x.focuses.length, 1)
    cleanups.forEach(cleanup => cleanup())
    assert.ok(x.clears.some(call => call[0] === 'interval'))
    assert.ok(x.clears.some(call => call[0] === 'timeout'))
  } finally { x.restore() }
})

test('failed and aborted loads distinguish user-visible errors', async () => {
  let x = setup({ data: null, fetchResponse: { ok: false } })
  try {
    x.effects[0](); await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    assert.ok(x.writes.some(([index, value]) => index === 1 && value === true))
  } finally { x.restore() }
  x = setup({ data: null, fetchResponse: { ok: true, json: async () => { throw Object.assign(new Error('stop'), { name: 'AbortError' }) } } })
  try {
    x.effects[0](); await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    assert.equal(x.writes.some(([index]) => index === 1), false)
  } finally { x.restore() }
})

test('overlay actions clear, submit, select results and keep sparse metadata bounded', () => {
  const x = setup()
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    const form = nodes.find(node => node.type === 'form')
    form.props.onSubmit({ preventDefault() {} })
    assert.deepEqual(x.pushes, ['/busqueda?q=ana'])
    const clear = nodes.find(node => node.props['aria-label'] === 'Limpiar búsqueda')
    clear.props.onClick()
    assert.ok(x.writes.some(([index, value]) => index === 2 && value === ''))
    assert.equal(x.focuses.length, 1)
    const result = nodes.find(node => node.props.href === '/autor/ana')
    result.props.onClick()
    assert.deepEqual(x.records, ['ana'])
    assert.ok(x.closes.length >= 2)
    const inner = nodes.find(node => node.props.className === 'search__inner')
    let stopped = false; inner.props.onClick({ stopPropagation: () => { stopped = true } }); assert.equal(stopped, true)
  } finally { x.restore() }
})

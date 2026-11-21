import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

const h = React.createElement
const findAll = (node, predicate, out = []) => {
  if (Array.isArray(node)) { node.forEach(child => findAll(child, predicate, out)); return out }
  if (!React.isValidElement(node)) return out
  if (typeof node.type === 'function') return findAll(node.type(node.props), predicate, out)
  if (predicate(node)) out.push(node)
  findAll(node.props.children, predicate, out)
  return out
}

test('footer search covers blank navigation, ordinary mode and rotating hint cleanup', () => {
  const pushed = [], effects = [], writes = [], timers = [], cleared = []
  const previous = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
  globalThis.setInterval = (fn, ms) => { timers.push([fn, ms]); return 11 }
  globalThis.clearInterval = id => cleared.push(id)
  try {
    const Footer = createLoader({
      react: { ...React, useState: initial => [initial, value => writes.push(typeof value === 'function' ? value(0) : value)], useEffect: fn => effects.push(fn) },
      'next/navigation': { useRouter: () => ({ push: value => pushed.push(value) }) },
      './FrequentSearches': { __esModule: true, default: ({ onSearch }) => h('button', { 'data-frequent': true, onClick: () => onSearch('') }) },
    })('modules/literaria/components/FooterSearch.tsx').default
    const tree = Footer({})
    const cleanup = effects[0]()
    assert.equal(timers[0][1], 2200)
    timers[0][0](); assert.deepEqual(writes, [1])
    cleanup(); assert.deepEqual(cleared, [11])
    const form = findAll(tree, node => node.type === 'form')[0]
    form.props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: () => null } })
    assert.equal(pushed[0], '/busqueda')
    findAll(tree, node => node.props['data-frequent'])[0].props.onClick()
    assert.equal(pushed[1], '/busqueda')
    assert.ok(findAll(tree, node => node.props.className === 'footer-find__eyebrow-hint').length)
  } finally { Object.assign(globalThis, previous) }
})

test('image slots cover absent, failed, labelled, sized and successful image shapes', async () => {
  const load = failed => createLoader({ react: { ...React, useState: () => [failed, () => {}] } })('modules/literaria/components/ImageSlot.tsx').default
  let html = await renderHtml(h(load(false), { alt: 'Autora', shape: 'circle' }))
  assert.match(html, /Foto/)
  assert.doesNotMatch(html, /style=/)
  html = await renderHtml(h(load(false), { alt: 'Editorial', shape: 'rounded', label: 'Sello', size: 48, className: 'extra' }))
  assert.match(html, /Sello/)
  assert.match(html, /width:48px/)
  assert.match(html, /extra/)
  html = await renderHtml(h(load(true), { src: '/logo.png', alt: 'Editorial', shape: 'rounded' }))
  assert.match(html, /Logo/)
  html = await renderHtml(h(load(false), { src: '/logo.png', alt: 'Editorial', shape: 'rounded' }))
  assert.match(html, /<img/)
})

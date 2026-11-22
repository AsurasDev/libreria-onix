import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader } from '../support/load.mjs'

const book = { id: 'p1', title: 'Libro', origin: 'import', interestAllowed: true }

const setup = ({ enabled = true, display = 'always', interested = false, pending = false, count = null } = {}) => {
  const calls = [], effects = []
  const wishlist = {
    isInterested: () => interested,
    isPending: () => pending,
    countFor: () => count,
    toggleInterest: (...args) => calls.push(['toggle', ...args]),
    requestCounts: (...args) => calls.push(['counts', ...args]),
    register: (...args) => calls.push(['register', ...args]),
  }
  const module = createLoader({
    react: { ...React, useEffect: fn => effects.push(fn), useId: () => 'count-id' },
    '@lib/wishlist-config': { INTEREST_COUNT_DISPLAY: display, INTEREST_ENABLED: enabled },
    '../lib/wishlist-store': { useWishlist: () => wishlist },
  })('modules/literaria/components/InterestButton.tsx')
  return { module, calls, effects }
}

test('interest is absent when globally disabled or the backend-owned book is not eligible', () => {
  let x = setup({ enabled: false })
  assert.equal(x.module.default({ book }), null)
  x.effects.forEach(effect => effect())
  assert.deepEqual(x.calls, [])

  x = setup()
  assert.equal(x.module.default({ book: { ...book, origin: 'local' } }), null)
  x.effects.forEach(effect => effect())
  assert.deepEqual(x.calls, [])
})

test('eligible rows register, request counts and toggle without navigating the card', () => {
  const x = setup({ count: null })
  const tree = x.module.default({ book })
  x.effects.forEach(effect => effect())
  assert.deepEqual(x.calls.slice(0, 2).map(call => call[0]), ['register', 'counts'])
  assert.equal(tree.props['aria-describedby'], undefined)
  assert.equal(tree.props['aria-pressed'], false)
  assert.match(tree.props.className, /--row/)
  const events = []
  const target = { id: 'button' }
  tree.props.onClick({ preventDefault: () => events.push('prevent'), stopPropagation: () => events.push('stop'), currentTarget: target })
  assert.deepEqual(events, ['prevent', 'stop'])
  assert.equal(x.calls.at(-1)[0], 'toggle')
  assert.equal(x.calls.at(-1)[2], target)
})

test('card and large variants expose known counts, pending state and stable accessible names', () => {
  let x = setup({ interested: true, pending: true, count: 0, display: 'hover' })
  let tree = x.module.default({ book, variant: 'card' })
  assert.equal(tree.props['aria-describedby'], 'count-id')
  assert.equal(tree.props['aria-busy'], true)
  assert.match(tree.props.className, /is-on/)
  assert.equal(tree.props['data-cursor'], 'Te interesa')
  assert.equal(tree.props.children[1].props.children[1], '0')

  x = setup({ count: 1 })
  tree = x.module.default({ book, variant: 'lg' })
  assert.equal(tree.props['aria-label'], 'Me interesa que lo traigan')
  assert.equal(tree.props.children[1].props.children[1], '1 lector')
  assert.equal(x.module.readers(2), '2 lectores')

  x = setup({ interested: true, count: 3, display: 'never' })
  tree = x.module.default({ book, variant: 'lg' })
  assert.equal(tree.props['aria-describedby'], undefined)
  assert.equal(tree.props.children[1], false)
})

test('save button covers default, saved large and pending interaction states', () => {
  const calls = [], effects = []
  const load = values => createLoader({
    react: { ...React, useEffect: fn => effects.push(fn) },
    '../lib/wishlist-store': { useWishlist: () => ({
      isSaved: () => values.saved, isPending: () => values.pending,
      register: value => calls.push(['register', value]), toggleSave: (...args) => calls.push(['toggle', ...args]),
    }) },
  })('modules/literaria/components/SaveButton.tsx').default
  let Save = load({ saved: false, pending: false })
  let tree = Save({ book })
  assert.match(tree.props.className, /--card/)
  assert.equal(tree.props['aria-label'], 'Guardar Libro')
  assert.equal(tree.props.children[1], false)

  Save = load({ saved: true, pending: true })
  tree = Save({ book, variant: 'lg' })
  assert.match(tree.props.className, /is-on/)
  assert.equal(tree.props['aria-busy'], true)
  assert.equal(tree.props['data-cursor'], 'Guardado')
  assert.equal(tree.props.children[1].props.children, 'Guardado')
  effects.forEach(effect => effect())
  assert.ok(calls.some(call => call[0] === 'register'))
})

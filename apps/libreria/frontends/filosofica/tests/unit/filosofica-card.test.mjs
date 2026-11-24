import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const book = (over = {}) => ({
  id: 'prod_1', slug: 'filosofica-9788437604947', title: 'La república', author: 'Platón', publisher: 'Gredos',
  price: 89000, color: '#C2914F', fg: '#1E1A16', stock: 3, variantId: 'variant_1', allowBackorder: false, ...over,
})
const saveMock = { __esModule: true, default: ({ book: wish, variant }) => h('button', { 'data-save': wish.id, 'data-variant': variant }, '♡') }

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  React.Children.forEach(node.props.children, child => walk(child, visit))
}
const find = (tree, predicate) => { let hit; walk(tree, n => { if (!hit && predicate(n)) hit = n }); return hit }

test('#58: card helpers keep only card fields and decide between adding and linking', () => {
  const { toCardBook, bookHref, canAddToBag, coverNumber, cardLabel, addButtonText } = createLoader(nextMocks)('modules/filosofica/lib/card.ts')
  const full = { ...book(), description: 'Larga', subjects: ['QD'], isbn: '978', year: 2019, origin: undefined, interestAllowed: undefined }
  const card = toCardBook(full)
  assert.equal(card.description, undefined)
  assert.equal(card.subjects, undefined)
  assert.equal(card.origin, null)
  assert.equal(card.interestAllowed, false)
  assert.equal(card.year, 2019)
  assert.equal(bookHref(card), '/producto/filosofica-9788437604947')
  assert.equal(canAddToBag(book()), true)
  assert.equal(canAddToBag(book({ stock: 0 })), false)
  assert.equal(canAddToBag(book({ stock: 0, allowBackorder: true })), true)
  assert.equal(canAddToBag(book({ variantId: undefined })), false)
  assert.equal(coverNumber(0), '№ 01')
  assert.equal(coverNumber(11), '№ 12')
  for (const bad of [undefined, -1, 1.5]) assert.equal(coverNumber(bad), '')
  assert.equal(cardLabel(book()), 'La república, de Platón')
  assert.equal(cardLabel(book({ author: '' })), 'La república')
  assert.deepEqual(['idle', 'pending', 'added', 'error'].map(addButtonText), ['+ Añadir', 'Añadiendo…', '✓ En la bolsa', '+ Añadir'])
})

test('#58: the card renders the faceted 2:3 cover, the heart and the short sheet', async () => {
  const { default: BookCard } = createLoader({ ...nextMocks, '@modules/literaria/components/SaveButton': saveMock, '@lib/data/cart': { addToCart: async () => {} } })('modules/filosofica/components/BookCard.tsx')
  const html = await renderHtml(h(BookCard, { book: book(), countryCode: 'co', index: 0 }))
  assert.match(html, /<a href="\/producto\/filosofica-9788437604947" class="vt-card__cover fi-plate" style="--surface:#C2914F;color:#1E1A16" aria-label="La república, de Platón"/)
  for (const text of ['Gredos', 'La república', 'Platón', '№ 01']) assert.ok(html.includes(text), text)
  assert.match(html, /data-save="prod_1" data-variant="card"/)
  assert.match(html, /class="vt-card__ficha"/)
  assert.match(html, /\$\s?89\.000/)
  assert.match(html, /aria-label="Añadir La república a la bolsa"[^>]*>\+ Añadir</)
})

test('#58: without a purchasable variant the sheet links to the product page', async () => {
  const { default: BookCard } = createLoader({ ...nextMocks, '@modules/literaria/components/SaveButton': saveMock, '@lib/data/cart': { addToCart: async () => {} } })('modules/filosofica/components/BookCard.tsx')
  for (const over of [{ variantId: undefined }, { stock: 0 }]) {
    const html = await renderHtml(h(BookCard, { book: book(over), countryCode: 'co' }))
    assert.doesNotMatch(html, /\+ Añadir/)
    assert.match(html, /href="\/producto\/filosofica-9788437604947" class="vt-card__add" aria-label="Ver La república"[^>]*>Ver libro →/)
    assert.doesNotMatch(html, /№/)
  }
})

test('#58: "+ Añadir" adds one copy to the Medusa bag and reports success or failure', async () => {
  const calls = []
  for (const outcome of ['ok', 'fail']) {
    const writes = []
    let transition
    const mockReact = {
      ...React,
      useState: initial => [initial, value => writes.push(value)],
      useTransition: () => [false, fn => { transition = fn() }],
      useMemo: fn => fn(),
      useEffect() {},
    }
    const { default: BookCard } = createLoader({
      ...nextMocks, react: mockReact, '@modules/literaria/components/SaveButton': saveMock,
      '@lib/data/cart': { addToCart: async input => { calls.push(input); if (outcome === 'fail') throw new Error('down') } },
    })('modules/filosofica/components/BookCard.tsx')
    const tree = BookCard({ book: book(), countryCode: 'co' })
    const button = find(tree, n => n.type === 'button' && n.props.className === 'vt-card__add')
    button.props.onClick()
    await transition
    assert.deepEqual(writes, ['pending', outcome === 'ok' ? 'added' : 'error'])
  }
  assert.deepEqual(calls, [
    { variantId: 'variant_1', quantity: 1, countryCode: 'co' },
    { variantId: 'variant_1', quantity: 1, countryCode: 'co' },
  ])
})

test('#58: the added and error states are announced and the added state clears itself', async () => {
  const cleanups = []
  for (const state of ['added', 'error', 'pending']) {
    const timers = []
    const mockReact = {
      ...React,
      useState: () => [state, () => {}],
      useTransition: () => [false, () => {}],
      useMemo: fn => fn(),
      useEffect: fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup) },
    }
    const prev = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
    globalThis.setTimeout = (fn, ms) => { timers.push(ms); return 7 }
    globalThis.clearTimeout = () => timers.push('cleared')
    try {
      const { default: BookCard } = createLoader({ ...nextMocks, react: mockReact, '@modules/literaria/components/SaveButton': saveMock, '@lib/data/cart': { addToCart: async () => {} } })('modules/filosofica/components/BookCard.tsx')
      const tree = BookCard({ book: book(), countryCode: 'co' })
      const status = find(tree, n => n.props?.role === 'status')
      const button = find(tree, n => n.type === 'button' && n.props.className === 'vt-card__add')
      if (state === 'added') {
        assert.equal(status.props.children, 'Añadido a la bolsa.')
        assert.equal(button.props.children, '✓ En la bolsa')
        assert.deepEqual(timers, [1600])
        cleanups.pop()()
        assert.deepEqual(timers, [1600, 'cleared'])
      } else if (state === 'error') {
        assert.equal(status.props.children, 'No se pudo añadir. Inténtalo de nuevo.')
        assert.deepEqual(timers, [])
      } else {
        assert.equal(button.props.disabled, true)
        assert.equal(button.props['aria-busy'], true)
        assert.equal(button.props.children, 'Añadiendo…')
      }
    } finally { Object.assign(globalThis, prev) }
  }
})

test('#58: the card grows 1.14 on hover and focus, the sheet can be turned off and motion respects the user', () => {
  const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')
  assert.match(css, /\.vt-card:hover,\s*\.vt-card:focus-within \{\s*transform: scale\(1\.14\)/)
  assert.match(css, /aspect-ratio: 2 \/ 3/)
  assert.match(css, /\.vt-card:hover \.vt-card__ficha,\s*\.vt-card:focus-within \.vt-card__ficha \{ opacity: 1/)
  assert.match(css, /\.mn-hover-zoom \.vt-card__ficha \{ display: none; \}/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.vt-card[^@]*transform: none/)
  // The book color fills the faceted title block; the cover keeps the textures.
  assert.match(css, /\.vt-card__body \{[^}]*background: var\(--facet-shade\), var\(--surface, var\(--accent\)\);\s*clip-path: var\(--facet-clip-tile\)/)
  // The textures come from .fi-plate: plate-cover and facets over the paper.
  assert.match(css, /\.fi-plate \{[^}]*background-color: var\(--surface, var\(--paper\)\);\s*background-image: var\(--plate-cover\), var\(--facets\)/)
})

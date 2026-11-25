import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const load = createLoader(nextMocks)
const book = (id, over = {}) => ({
  id, slug: `libro-${id}`, title: `Libro ${id}`, author: 'Autora', publisher: 'Gredos', price: 50000,
  color: '#C2914F', fg: '#1E1A16', stock: 2, variantId: `variant_${id}`, ...over,
})
const cardMock = { __esModule: true, default: ({ book: b, index }) => h('article', { 'data-card': b.id, 'data-index': index }) }
const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  if (typeof node.type === 'function') return walk(node.type(node.props), visit)
  React.Children.forEach(node.props.children, child => walk(child, visit))
}

test('#62: author initials skip parentheses, particles and co-authors', () => {
  const { initials } = load('modules/filosofica/lib/groups.ts')
  assert.equal(initials('Simone de Beauvoir'), 'SB')
  assert.equal(initials('Ludwig van Beethoven'), 'LB')
  assert.equal(initials('Gilles Deleuze y Félix Guattari'), 'GD')
  assert.equal(initials('Platón'), 'P')
  assert.equal(initials('Aristóteles (trad. Gredos)'), 'A')
  assert.equal(initials('  maría   zambrano  '), 'MZ')
  assert.equal(initials('Bartolomé de las Casas'), 'BC')
  assert.equal(initials('de'), '')
  assert.equal(initials(''), '')
})

test('#62: publisher initials keep acronyms and take the first two meaningful words', () => {
  const { pubInitials } = load('modules/filosofica/lib/groups.ts')
  assert.equal(pubInitials('FCE'), 'FCE')
  assert.equal(pubInitials(' UNAM '), 'UNAM')
  assert.equal(pubInitials('Fondo de Cultura Económica'), 'FC')
  assert.equal(pubInitials('Siglo XXI'), 'SX')
  assert.equal(pubInitials('Herder & Herder'), 'HH')
  assert.equal(pubInitials('Gredos'), 'G')
  assert.equal(pubInitials('trotta'), 'T')
  assert.equal(pubInitials('Editorial y'), 'E')
  assert.equal(pubInitials('de'), 'D')
  assert.equal(pubInitials(''), '')
})

test('#62: groups go from more books to fewer, then alphabetically in Spanish', () => {
  const { groupBooks, groupField, compareGroups } = load('modules/filosofica/lib/groups.ts')
  assert.equal(groupField('autores'), 'author')
  assert.equal(groupField('editoriales'), 'publisher')
  const books = [
    book('1', { author: 'Zambrano' }), book('2', { author: 'Ávila' }), book('3', { author: 'Zambrano' }),
    book('4', { author: 'Bergson' }), book('5', { author: ' Ávila ' }), book('6', { author: 'Ética anónima' }),
    book('7', { author: '' }), book('8', { author: undefined }), book('9', { author: 'Eco' }),
  ]
  const groups = groupBooks(books, 'author')
  // «Ávila» sorts before «Bergson» and «Ética» after «Eco» with the Spanish collation.
  assert.deepEqual(groups.map(g => [g.name, g.books.map(b => b.id)]), [
    ['Ávila', ['2', '5']], ['Zambrano', ['1', '3']], ['Bergson', ['4']], ['Eco', ['9']], ['Ética anónima', ['6']],
  ])
  assert.deepEqual(groupBooks(books, 'publisher').map(g => [g.name, g.books.length]), [['Gredos', 9]])
  assert.deepEqual(groupBooks([], 'author'), [])
  assert.ok(compareGroups({ name: 'a', books: [1] }, { name: 'b', books: [1, 2] }) > 0)
  // Pure: the input is untouched.
  assert.deepEqual(books.map(b => b.id), ['1', '2', '3', '4', '5', '6', '7', '8', '9'])
})

test('#62: «Ver autor/editorial →» resolves only to a page that exists', () => {
  const { groupPage, selectedGroup, groupTilt, bookCount, GROUP_TEXT } = load('modules/filosofica/lib/groups.ts')
  const authors = [{ slug: 'simone-de-beauvoir', name: 'Simone de Beauvoir' }, { slug: 'zambrano', name: 'María Zambrano' }]
  assert.equal(groupPage('autores', 'Simone de Beauvoir', authors), '/autor/simone-de-beauvoir')
  // A page whose slug differs is found by its name.
  assert.equal(groupPage('autores', 'María Zambrano', authors), '/autor/zambrano')
  assert.equal(groupPage('autores', 'Henri Bergson', authors), null)
  assert.equal(groupPage('autores', '¿?', authors), null)
  assert.equal(groupPage('autores', 'Zambrano', []), null)
  assert.equal(groupPage('editoriales', 'Fondo de Cultura Económica', [{ slug: 'fondo-de-cultura-economica', name: 'FCE' }]),
    '/editorial/fondo-de-cultura-economica')
  assert.equal(groupPage('editoriales', 'Gredos', [{ slug: 'gredos-2', name: 'gredos' }]), '/editorial/gredos-2')

  const groups = [{ name: 'A', books: [] }, { name: 'B', books: [] }]
  assert.equal(selectedGroup(groups, 'B').name, 'B')
  assert.equal(selectedGroup(groups, 'C').name, 'A')
  assert.equal(selectedGroup(groups).name, 'A')
  assert.equal(selectedGroup([], 'A'), undefined)
  assert.deepEqual(['Platón', 'Kant', 'Hegel', 'Leibniz', 'Spinoza'].map(groupTilt), [0, 1, -2, 2, 2])
  for (const name of ['', 'a', 'abcdefghij']) assert.ok(Math.abs(groupTilt(name)) <= 2)
  assert.equal(bookCount(1), '1 libro')
  assert.equal(bookCount(3), '3 libros')
  assert.equal(GROUP_TEXT.autores.mark, '§')
  assert.equal(GROUP_TEXT.editoriales.mark, 'ed.')
})

test('#62: authors render a faceted monogram with «§», the first group selected and its book grid', async () => {
  const { default: GroupsView } = createLoader({ ...nextMocks, '../BookCard': cardMock })('modules/filosofica/components/home/GroupsView.tsx')
  const books = [
    book('1', { author: 'Simone de Beauvoir', color: '#7A3B2E' }), book('2', { author: 'Henri Bergson' }),
    book('3', { author: 'Simone de Beauvoir' }),
  ]
  const pages = [{ slug: 'simone-de-beauvoir', name: 'Simone de Beauvoir' }]
  const html = await renderHtml(h(GroupsView, { kind: 'autores', books, pages, countryCode: 'co' }))
  assert.match(html, /<section class="mn-groups" aria-label="Autores">/)
  assert.match(html, /class="mn-chips mn-chips--line" role="group" aria-label="autores"/)
  assert.match(html, /aria-label="Anteriores autores"/)
  assert.match(html, /<button type="button" class="mn-author is-active" aria-pressed="true" data-cursor="Simone de Beauvoir">/)
  assert.match(html, /style="--a:#7A3B2E;--tilt:-1deg" aria-hidden="true"><span class="mn-author__ini">SB<\/span><span class="mn-author__mark">§<\/span>/)
  assert.match(html, /<span class="mn-author__n">2 libros<\/span>/)
  assert.match(html, /class="mn-author" aria-pressed="false" data-cursor="Henri Bergson">.*HB.*1 libro</)
  assert.ok(html.indexOf('Simone de Beauvoir') < html.indexOf('Henri Bergson'))
  assert.match(html, /<h2 class="mn-row__title">Simone de Beauvoir<\/h2><a href="\/autor\/simone-de-beauvoir" class="vt-row__all" data-cursor="Ver autor">Ver autor →<\/a>/)
  assert.match(html, /<div class="mn-groups__books"><article data-card="1" data-index="0"><\/article><article data-card="3" data-index="1"><\/article><\/div>/)
  // No real photos: no <img> in the bar.
  assert.doesNotMatch(html, /<img/)
  // Without that page there is no link.
  const noPage = await renderHtml(h(GroupsView, { kind: 'autores', books, pages: [], countryCode: 'co' }))
  assert.doesNotMatch(noPage, /Ver autor/)
  const empty = await renderHtml(h(GroupsView, { kind: 'autores', books: [], pages, countryCode: 'co' }))
  assert.doesNotMatch(empty, /mn-row__title|mn-groups__books/)
})

test('#62: publishers render a round seal with their initials and «ed.»', async () => {
  const { default: GroupsView } = createLoader({ ...nextMocks, '../BookCard': cardMock })('modules/filosofica/components/home/GroupsView.tsx')
  const books = [book('1', { publisher: 'Fondo de Cultura Económica' }), book('2', { publisher: 'FCE', color: undefined })]
  const pages = [{ slug: 'fce', name: 'FCE' }]
  const html = await renderHtml(h(GroupsView, { kind: 'editoriales', books, pages, countryCode: 'co' }))
  assert.match(html, /aria-label="Editoriales"/)
  assert.match(html, /class="mn-author mn-author--seal is-active" aria-pressed="true" data-cursor="FCE"/)
  assert.match(html, /--a:var\(--accent\)/)
  assert.match(html, /<span class="mn-author__ini">FCE<\/span><span class="mn-author__mark">ed\.<\/span>/)
  assert.match(html, /<span class="mn-author__ini">FC<\/span>/)
  assert.match(html, /<a href="\/editorial\/fce" class="vt-row__all" data-cursor="Ver editorial">Ver editorial →<\/a>/)
})

test('#62: the selection follows hover after the wait, and focus or click at once', () => {
  const timers = []
  const cleared = []
  const prev = { set: globalThis.setTimeout, clear: globalThis.clearTimeout }
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length }
  globalThis.clearTimeout = id => cleared.push(id)
  try {
    const picks = []
    const effects = []
    const mockReact = {
      ...React,
      useRef: initial => ({ current: initial }),
      useCallback: fn => fn,
      useMemo: fn => fn(),
      useState: initial => [initial, value => picks.push(value)],
      useEffect: fn => effects.push(fn),
    }
    const { default: GroupsView } = createLoader({
      ...nextMocks, react: mockReact, '../BookCard': cardMock, './ChipBar': { __esModule: true, default: ({ children }) => h('div', null, children) },
    })('modules/filosofica/components/home/GroupsView.tsx')
    const books = [book('1', { author: 'Kant' }), book('2', { author: 'Hegel' })]
    const tree = GroupsView({ kind: 'autores', books, pages: [], countryCode: 'co' })
    const items = []
    walk(tree, n => { if (n.type === 'button') items.push(n) })
    assert.deepEqual(items.map(i => i.props['data-cursor']), ['Hegel', 'Kant'])
    const [, kant] = items

    kant.props.onMouseEnter()
    assert.equal(timers.length, 1)
    assert.equal(timers[0].ms, 140)
    assert.deepEqual(picks, [])
    timers[0].fn()
    assert.deepEqual(picks, ['Kant'])

    // Leaving before the wait cancels the pending pick.
    kant.props.onMouseEnter()
    kant.props.onMouseLeave()
    assert.equal(cleared.at(-1), 2)

    kant.props.onFocus()
    kant.props.onClick()
    assert.deepEqual(picks, ['Kant', 'Kant', 'Kant'])
    assert.equal(timers.length, 2)
    // Unmounting clears any pending timer.
    effects[0]()()
    assert.ok(cleared.length >= 5)
  } finally {
    globalThis.setTimeout = prev.set
    globalThis.clearTimeout = prev.clear
  }
})

test('#62: the chip bar arrows page on click, scroll continuously on hover and track the edges', () => {
  const run = (reduced) => {
    const refs = []
    const edges = []
    const effects = []
    const listeners = []
    const scrolls = []
    const hover = []
    const el = { scrollLeft: 120, clientWidth: 400, scrollWidth: 1000, scrollBy: arg => scrolls.push(arg) }
    const mockReact = {
      ...React,
      useRef: initial => { const ref = { current: initial ?? null }; refs.push(ref); return ref },
      useCallback: fn => fn,
      useState: initial => [initial, value => edges.push(value)],
      useEffect: fn => effects.push(fn),
    }
    const prevWindow = globalThis.window
    globalThis.window = {
      matchMedia: reduced === 'throws' ? () => { throw new Error('no') } : () => ({ matches: reduced }),
      addEventListener: (type, fn) => listeners.push(['add', type, fn]),
      removeEventListener: (type, fn) => listeners.push(['remove', type, fn]),
    }
    try {
      const { default: ChipBar } = createLoader({
        ...nextMocks, react: mockReact,
        '../useHoverScroll': { useHoverScroll: () => ({ start: dir => hover.push(['start', dir]), stop: () => hover.push(['stop']) }) },
      })('modules/filosofica/components/home/ChipBar.tsx')
      const tree = ChipBar({ label: 'autores', children: null })
      refs[0].current = el
      const cleanup = effects[0]()
      assert.deepEqual(edges.pop(), { start: false, end: false })
      const buttons = []
      let track
      walk(tree, n => { if (n.type === 'button') buttons.push(n); if (n.props.role === 'group') track = n })
      const [prev, next] = buttons
      next.props.onMouseEnter()
      prev.props.onMouseEnter()
      next.props.onMouseLeave()
      next.props.onClick()
      prev.props.onClick()
      el.scrollLeft = 600
      track.props.onScroll()
      assert.deepEqual(edges.pop(), { start: false, end: true })
      cleanup()
      assert.deepEqual(listeners.map(([kind, type]) => [kind, type]), [['add', 'resize'], ['remove', 'resize']])
      refs[0].current = null
      next.props.onClick()
      track.props.onScroll()
      return { scrolls, hover }
    } finally {
      globalThis.window = prevWindow
    }
  }
  const smooth = run(false)
  assert.deepEqual(smooth.scrolls, [{ left: 340, behavior: 'smooth' }, { left: -340, behavior: 'smooth' }])
  assert.deepEqual(smooth.hover, [['start', 1], ['start', -1], ['stop'], ['stop'], ['stop'], ['stop']])
  assert.deepEqual(run(true).scrolls.map(s => s.behavior), ['auto', 'auto'])
  assert.deepEqual(run('throws').scrolls.map(s => s.behavior), ['smooth', 'smooth'])
})

test('#62: the chip bar is a single masked line and its arrows hide without hover', async () => {
  const { default: ChipBar } = load('modules/filosofica/components/home/ChipBar.tsx')
  const html = await renderHtml(h(ChipBar, { label: 'editoriales' }, h('i', null, 'x')))
  assert.match(html, /<button type="button" class="mn-chipbar__arrow" disabled="" aria-label="Anteriores editoriales">←<\/button>/)
  assert.match(html, /<button type="button" class="mn-chipbar__arrow" aria-label="Siguientes editoriales">→<\/button>/)
  const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')
  assert.match(css, /\.mn-chips--line \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;[^}]*mask-image: linear-gradient\(to right, transparent, #000 24px/)
  assert.match(css, /@media \(hover: none\) \{\s*\.mn-chipbar__arrow \{ display: none; \}/)
  assert.match(css, /\.mn-author--seal \.mn-author__img \{[^}]*border-radius: 50%;/)
})

test('#62: the home only sends the slug and name of each author or publisher page', () => {
  const { toGroupPages, NO_GROUP_PAGES } = load('modules/filosofica/lib/groups.ts')
  assert.deepEqual(toGroupPages([{ slug: 'kant', name: 'Kant', bio: 'larga', image: '/k.jpg' }]), [{ slug: 'kant', name: 'Kant' }])
  assert.deepEqual(toGroupPages(null), [])
  assert.deepEqual(toGroupPages(undefined), [])
  assert.deepEqual(toGroupPages([]), [])
  assert.deepEqual({ ...NO_GROUP_PAGES }, { autores: [], editoriales: [] })
  assert.ok(Object.isFrozen(NO_GROUP_PAGES))
})

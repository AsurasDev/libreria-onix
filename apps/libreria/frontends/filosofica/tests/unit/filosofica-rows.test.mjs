import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const load = createLoader(nextMocks)
const book = (id, over = {}) => ({
  id, slug: `libro-${id}`, title: `Libro ${id}`, author: 'Autora', publisher: 'Gredos', price: 50000,
  color: '#C2914F', fg: '#1E1A16', stock: 2, variantId: `variant_${id}`, year: 2000, collection: 'antigua', ...over,
})
const cardMock = { __esModule: true, default: ({ book: b, index }) => h('article', { 'data-card': b.id, 'data-index': index }) }

test('#59: the Top 10 ranks by real demand, then by newness, then keeps the catalog order', () => {
  const { rankTop10 } = load('modules/filosofica/lib/top10.ts')
  const books = [
    book('a', { year: 2001 }), book('b', { year: 2020 }), book('c', { year: 2020 }),
    book('d', { year: 1990 }), book('e', { year: undefined }),
  ]
  const ranked = rankTop10(books, { a: 5, d: 5, b: 0, e: -3, c: Number.NaN })
  assert.deepEqual(ranked.map(b => b.id), ['a', 'd', 'b', 'c', 'e'])
  // Without any demand the ranking is pure newness.
  assert.deepEqual(rankTop10(books, {}).map(b => b.id), ['b', 'c', 'a', 'd', 'e'])
  const many = Array.from({ length: 14 }, (_, i) => book(`n${i}`, { year: 2000 + i }))
  assert.equal(rankTop10(many, {}).length, 10)
  assert.equal(rankTop10(many, {})[0].id, 'n13')
  assert.deepEqual(rankTop10(many, {}, 3).map(b => b.id), ['n13', 'n12', 'n11'])
  assert.deepEqual(rankTop10(many, {}, -1), [])
  assert.deepEqual(rankTop10([], { a: 1 }), [])
  // Pure: the input order is untouched.
  assert.deepEqual(books.map(b => b.id), ['a', 'b', 'c', 'd', 'e'])
})

test('#59: demand is asked for in batches of at most 100 unique ids', () => {
  const { demandBatches, DEMAND_BATCH_SIZE } = load('modules/filosofica/lib/top10.ts')
  assert.equal(DEMAND_BATCH_SIZE, 100)
  const ids = Array.from({ length: 230 }, (_, i) => `p${i}`)
  const batches = demandBatches([...ids, 'p0', ''])
  assert.deepEqual(batches.map(b => b.length), [100, 100, 30])
  assert.deepEqual(batches.flat(), ids)
  assert.deepEqual(demandBatches([]), [])
  assert.deepEqual(demandBatches(['a', 'b', 'c'], 2), [['a', 'b'], ['c']])
})

test('#59: getDemandCounts merges every batch and treats a failed batch as no demand', async () => {
  const asked = []
  const { getDemandCounts } = createLoader({
    ...nextMocks,
    '@lib/data/wishlist': {
      getInterestCounts: async ids => {
        asked.push(ids.length)
        if (ids[0] === 'p100') throw new Error('down')
        return Object.fromEntries(ids.map(id => [id, 1]))
      },
    },
  })('modules/filosofica/data/demand.ts')
  const counts = await getDemandCounts(Array.from({ length: 150 }, (_, i) => `p${i}`))
  assert.deepEqual(asked, [100, 50])
  assert.equal(Object.keys(counts).length, 100)
  assert.equal(counts.p0, 1)
  assert.equal(counts.p120, undefined)
  assert.deepEqual(await getDemandCounts([]), {})
})

test('#59: one row per home collection with titles, in the design order', () => {
  const { homeRows } = load('modules/filosofica/lib/rows.ts')
  const books = [
    book('1', { collection: 'antigua' }), book('2', { collection: 'antigua' }),
    book('3', { collection: 'contemporanea' }), book('4', { collection: 'contemporanea' }), book('5', { collection: 'contemporanea' }),
    book('6', { collection: 'etica' }),
    book('7', { collection: 'estetica' }), book('8', { collection: 'estetica' }),
    book('9', { collection: 'ensayo' }), book('10', { collection: 'ensayo' }),
    book('11', { collection: undefined }),
  ]
  const rows = homeRows(books)
  assert.deepEqual(rows.map(r => [r.slug, r.title, r.href, r.books.map(b => b.id)]), [
    ['contemporanea', 'Pensamiento contemporáneo', '/coleccion/contemporanea', ['3', '4', '5']],
    ['antigua', 'Filosofía antigua', '/coleccion/antigua', ['1', '2']],
    ['etica', 'Ética y política', '/coleccion/etica', ['6']],
    ['ensayo', 'Ensayo', '/coleccion/ensayo', ['9', '10']],
  ])
  // Estética and Novedades have no row; unknown slugs are ignored.
  assert.deepEqual(homeRows(books, ['estetica', 'desconocida']).map(r => r.slug), ['estetica'])
  assert.deepEqual(homeRows(books, undefined, 3).map(r => r.slug), ['contemporanea'])
  assert.deepEqual(homeRows([]), [])
})

test('#59: scroll edges, hover steps and the click page are computed without the DOM', () => {
  const { scrollEdges, maxScroll, hoverStep, pageDelta, EDGE_TOLERANCE_PX, HOVER_SPEED_PX } = load('modules/filosofica/lib/hover-scroll.ts')
  assert.equal(EDGE_TOLERANCE_PX, 8)
  assert.equal(HOVER_SPEED_PX, 8)
  const m = (scrollLeft, clientWidth = 400, scrollWidth = 1000) => ({ scrollLeft, clientWidth, scrollWidth })
  assert.deepEqual(scrollEdges(m(0)), { start: true, end: false })
  assert.deepEqual(scrollEdges(m(7)), { start: true, end: false })
  assert.deepEqual(scrollEdges(m(8)), { start: false, end: false })
  assert.deepEqual(scrollEdges(m(592)), { start: false, end: true })
  assert.deepEqual(scrollEdges(m(591)), { start: false, end: false })
  assert.deepEqual(scrollEdges(m(0, 400, 300)), { start: true, end: true })
  assert.deepEqual(scrollEdges(m(3), 4), { start: true, end: false })
  assert.equal(maxScroll(m(0)), 600)
  assert.equal(maxScroll(m(0, 400, 300)), 0)
  assert.deepEqual(hoverStep(100, 1, 600), { position: 108, done: false })
  assert.deepEqual(hoverStep(596, 1, 600), { position: 600, done: true })
  assert.deepEqual(hoverStep(5, -1, 600), { position: 0, done: true })
  assert.deepEqual(hoverStep(100, -1, 600, 20), { position: 80, done: false })
  assert.deepEqual(hoverStep(0, 1, 0), { position: 0, done: true })
  assert.equal(pageDelta(400, 1), 340)
  assert.equal(pageDelta(400, -1), -340)
  assert.equal(pageDelta(400, 1, 0.7), 280)
})

const fakeTrack = (over = {}) => ({ scrollLeft: 0, clientWidth: 400, scrollWidth: 1000, style: { scrollSnapType: '', scrollBehavior: '' }, ...over })
const hookReact = (refs) => ({
  ...React,
  useRef: initial => { const ref = { current: initial }; refs.push(ref); return ref },
  useCallback: fn => fn,
  useEffect() {},
})

test('#59: useHoverScroll scrolls with requestAnimationFrame and turns snap off only while hovering', () => {
  const frames = []
  const cancelled = []
  const prev = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame }
  let ids = 0
  globalThis.requestAnimationFrame = fn => { frames.push(fn); return ++ids }
  globalThis.cancelAnimationFrame = id => cancelled.push(id)
  try {
    const { useHoverScroll } = createLoader({ ...nextMocks, react: hookReact([]) })('modules/filosofica/components/useHoverScroll.ts')
    const el = fakeTrack({ scrollLeft: 580 })
    const hover = useHoverScroll({ current: el })
    hover.start(1)
    assert.equal(el.style.scrollSnapType, 'none')
    assert.equal(el.style.scrollBehavior, 'auto')
    frames.shift()()
    assert.equal(el.scrollLeft, 588)
    assert.equal(el.style.scrollSnapType, 'none')
    frames.shift()()
    assert.equal(el.scrollLeft, 596)
    frames.shift()()
    // At the end the loop stops by itself and gives the snap back.
    assert.equal(el.scrollLeft, 600)
    assert.equal(frames.length, 0)
    assert.equal(el.style.scrollSnapType, '')
    assert.equal(el.style.scrollBehavior, '')

    hover.start(-1)
    frames.shift()()
    assert.equal(el.scrollLeft, 592)
    hover.stop()
    assert.deepEqual(cancelled, [5])
    assert.equal(el.style.scrollSnapType, '')
    assert.equal(el.style.scrollBehavior, '')
    // A frame after unmount does nothing.
    const gone = { current: fakeTrack() }
    const late = useHoverScroll(gone)
    late.start(1)
    gone.current = null
    frames.shift()()
    late.stop()
    // Without an element there is nothing to start.
    useHoverScroll({ current: null }).start(1)
  } finally {
    globalThis.requestAnimationFrame = prev.raf
    globalThis.cancelAnimationFrame = prev.caf
  }
})

test('#59: ScrollRow renders the title, «Ver todo →» and the arrows, disabled at the start', async () => {
  const { default: ScrollRow } = load('modules/filosofica/components/ScrollRow.tsx')
  const html = await renderHtml(h(ScrollRow, { title: 'Ética y política', href: '/coleccion/etica' }, h('i', null, 'x')))
  assert.match(html, /<section class="vt-row mn-row" aria-label="Ética y política">/)
  assert.match(html, /<h2 class="mn-row__title">Ética y política<\/h2>/)
  assert.match(html, /<a href="\/coleccion\/etica" class="vt-row__all"[^>]*>Ver todo →<\/a>/)
  assert.match(html, /class="vt-row__arrow vt-row__arrow--prev" disabled="" aria-label="Anteriores en Ética y política"/)
  assert.match(html, /class="vt-row__arrow vt-row__arrow--next" aria-label="Siguientes en Ética y política"/)
  assert.match(html, /<div class="vt-row__track"><i>x<\/i><\/div>/)
  const bare = await renderHtml(h(ScrollRow, { title: 'Top 10', className: 'vt-row--top' }, null))
  assert.match(bare, /class="vt-row mn-row vt-row--top"/)
  assert.doesNotMatch(bare, /Ver todo/)
})

test('#59: ScrollRow arrows page ~85% of the width on click and scroll continuously on hover', () => {
  const walk = (node, visit) => {
    if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
    if (!React.isValidElement(node)) return
    visit(node)
    React.Children.forEach(node.props.children, child => walk(child, visit))
  }
  const run = (reduced) => {
    const refs = []
    const edges = []
    const effects = []
    const listeners = []
    const scrolls = []
    const hover = []
    const el = fakeTrack({ scrollLeft: 120, scrollBy: arg => scrolls.push(arg) })
    const mockReact = {
      ...hookReact(refs),
      useRef: initial => { const ref = { current: initial ?? null }; refs.push(ref); return ref },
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
      const { default: ScrollRow } = createLoader({
        ...nextMocks, react: mockReact,
        './useHoverScroll': { useHoverScroll: () => ({ start: dir => hover.push(['start', dir]), stop: () => hover.push(['stop']) }) },
      })('modules/filosofica/components/ScrollRow.tsx')
      const tree = ScrollRow({ title: 'Top 10', children: null })
      refs[0].current = el
      const cleanup = effects[0]()
      assert.deepEqual(edges.pop(), { start: false, end: false })
      assert.equal(listeners[0][1], 'resize')
      const buttons = []
      let track
      walk(tree, n => { if (n.type === 'button') buttons.push(n); if (n.props.className === 'vt-row__track') track = n })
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

test('#59: the default view shows the ranked Top 10 with giant numbers and one row per collection', async () => {
  const { default: HomeRows } = createLoader({ ...nextMocks, './BookCard': cardMock })('modules/filosofica/components/HomeRows.tsx')
  const books = [
    book('a', { collection: 'antigua', year: 1990 }), book('b', { collection: 'antigua', year: 2020 }),
    book('c', { collection: 'moderna' }),
  ]
  const html = await renderHtml(h(HomeRows, { books, demand: { a: 3 }, countryCode: 'co' }))
  assert.match(html, /aria-label="Top 10"/)
  assert.match(html, /<div class="vt-top"><span class="vt-top__n" aria-hidden="true">1<\/span><article data-card="a" data-index="0"><\/article><\/div>/)
  assert.match(html, /<span class="vt-top__n" aria-hidden="true">2<\/span><article data-card="b" data-index="1">/)
  assert.match(html, /<span class="vt-top__n" aria-hidden="true">3<\/span><article data-card="c"/)
  assert.match(html, /aria-label="Filosofía antigua"/)
  assert.match(html, /href="\/coleccion\/antigua"/)
  // A single book is enough for a row (Pensamiento latinoamericano has one today).
  assert.match(html, /aria-label="Filosofía moderna"/)
  const noTop = await renderHtml(h(HomeRows, { books, demand: {}, countryCode: 'co', showTop10: false }))
  assert.doesNotMatch(noTop, /Top 10/)
  const empty = await renderHtml(h(HomeRows, { books: [], demand: {}, countryCode: 'co' }))
  assert.equal(empty, '<div class="mn-rows"></div>')
})

test('#59: rows snap horizontally, arrows hide without hover and the Top 10 numbers can be solid', () => {
  const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')
  assert.match(css, /\.vt-row__track \{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x proximity;/)
  assert.match(css, /\.vt-row__arrow:disabled \{ pointer-events: none; opacity: 0; \}/)
  assert.match(css, /@media \(hover: none\) \{\s*\.vt-row__arrow \{ display: none; \}/)
  assert.match(css, /\.vt-top__n \{[^}]*-webkit-text-stroke: 3px var\(--ink\);/)
  assert.match(css, /\.mn-top-solid \.vt-top__n \{ color: var\(--ink\); -webkit-text-stroke: 0;/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.vt-row__track \{ scroll-behavior: auto; \}/)
  // The card helper carries the collection the rows group by.
  const { toCardBook } = load('modules/filosofica/lib/card.ts')
  assert.equal(toCardBook({ ...book('x'), collection: 'etica', description: 'larga' }).collection, 'etica')
})

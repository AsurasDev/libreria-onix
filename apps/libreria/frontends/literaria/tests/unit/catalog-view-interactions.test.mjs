import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  if (typeof node.type === 'function') return walk(node.type(node.props), visit)
  visit(node)
  walk(node.props.children, visit)
}

const books = Array.from({ length: 30 }, (_, i) => ({
  id: `p${i}`, slug: `libro-${i}`, isbn: `978000000${String(i).padStart(4, '0')}`,
  title: i ? `Libro común ${i}` : 'Árbol exacto', author: i % 2 ? 'Ana País' : 'Bruno',
  publisher: i % 3 ? 'Casa Sur' : 'Editorial Norte', genre: i % 2 ? 'Ensayo' : 'Ficción',
  country: i % 2 ? 'Colombia' : 'Argentina', year: 1990 + i, collection: 'planeta',
  price: 1000 + i, format: i % 2 ? 'Rústica' : 'Tapa dura', color: '#fff', fg: '#000',
}))
const authors = [{ slug: 'ana', name: 'Ana País', country: 'Colombia', born: 1970, died: 2020, bio: 'Una autora del planeta' }]
const publishers = [{ slug: 'casa-sur', name: 'Casa Sur', city: 'Bogotá', since: 1999, blurb: 'Editorial pequeña del planeta' }]
const collections = [{ slug: 'planeta', short: 'Planeta azul', count: 30, bg: '#fff', fg: '#000' }]

const searchSetup = ({ query = 'planeta', filter = 'todos', sort = 'relevance', limit = 24,
  searchBooks = books, searchAuthors = authors, searchPublishers = publishers, searchCollections = collections } = {}) => {
  const writes = [], effects = [], replacements = [], intervals = [], cleared = []
  const values = [query, filter, sort, limit, 0]
  let stateIndex = 0
  const react = {
    ...React,
    useState: initial => {
      const index = stateIndex++
      const value = index < values.length ? values[index] : initial
      return [value, next => writes.push([index, typeof next === 'function' ? next(value) : next])]
    },
    useMemo: fn => fn(), useRef: value => ({ current: value }), useEffect: fn => effects.push(fn),
  }
  const frequent = ({ onSearch }) => h('button', { onClick: () => onSearch('Casa Sur') }, 'Frecuentes')
  const SearchView = createLoader({
    react,
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    'next/navigation': { useRouter: () => ({ replace: (...args) => replacements.push(args) }), useSearchParams: () => new URLSearchParams(query ? { q: query } : {}) },
    '../../components/FrequentSearches': { __esModule: true, default: frequent, recordSearch: value => writes.push(['record', value]) },
    '../../components/BookRow': { __esModule: true, default: ({ book }) => h('article', { 'data-book': book.id }, book.title) },
  })('modules/literaria/templates/search/SearchView.tsx').default
  const old = { window: globalThis.window, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
  globalThis.window = { location: { href: `https://example.test/busqueda${query ? `?q=${query}` : ''}` } }
  globalThis.setInterval = (fn, ms) => { intervals.push([fn, ms]); return 9 }
  globalThis.clearInterval = id => cleared.push(id)
  const tree = SearchView({ books: searchBooks, authors: searchAuthors, publishers: searchPublishers, collections: searchCollections })
  return { tree, writes, effects, replacements, intervals, cleared, restore: () => Object.assign(globalThis, old) }
}

test('search view executes every sort, filter, query action, suggestion and rotating hint', () => {
  for (const sort of ['relevance', 'price-asc', 'price-desc', 'year-asc', 'year-desc', 'title']) {
    const x = searchSetup({ sort })
    try {
      for (const effect of x.effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanup() }
      const nodes = []; walk(x.tree, node => nodes.push(node))
      for (const node of nodes) {
        if (node.props.onClick) node.props.onClick()
        if (node.props.onChange) node.props.onChange({ target: { value: node.type === 'select' ? 'title' : 'árbol' } })
        if (node.props.onSubmit) node.props.onSubmit({ preventDefault() {} })
      }
      assert.ok(x.replacements.length >= 3)
      assert.ok(x.writes.some(([index]) => index === 1), sort)
      assert.ok(x.writes.some(([index]) => index === 3), sort)
    } finally { x.restore() }
  }
  const blank = searchSetup({ query: '' })
  try {
    const cleanups = blank.effects.map(effect => effect()).filter(value => typeof value === 'function')
    assert.equal(blank.intervals[0][1], 2200)
    blank.intervals[0][0](); cleanups.forEach(fn => fn())
    const buttons = []; walk(blank.tree, node => { if (node.props.onClick) buttons.push(node.props.onClick) })
    buttons.forEach(fn => fn())
    assert.ok(blank.replacements.length > 0)
    assert.deepEqual(blank.cleared, [9])
  } finally { blank.restore() }
  const empty = searchSetup({ query: 'arbxxx' })
  try {
    const actions = []; walk(empty.tree, node => { if (node.props.onClick) actions.push(node.props.onClick) })
    actions.forEach(fn => fn())
    assert.ok(empty.replacements.some(([url]) => url.includes('q=%C3%81rbol') || url.includes('q=%C3%A1rbol')))
  } finally { empty.restore() }
})

test('search view renders singular, sparse parties, empty examples and both load-more sources', () => {
  let x = searchSetup({ query: 'único', searchBooks: [{ ...books[0], id: 'only', title: 'Único' }],
    searchAuthors: [], searchPublishers: [], searchCollections: [] })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    assert.ok(nodes.some(node => node.props.className === 'bus-summary__label' && String(node.props.children).includes('resultado')))
  } finally { x.restore() }

  const manyAuthors = Array.from({ length: 25 }, (_, index) => ({ slug: `ana-${index}`, name: `Ana ${index}`, country: '', bio: '' }))
  x = searchSetup({ query: 'ana', filter: 'autores', searchBooks: [], searchAuthors: manyAuthors,
    searchPublishers: [], searchCollections: [] })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    const more = nodes.find(node => node.props.className?.includes('bus-empty__btn--primary'))
    assert.ok(more)
    more.props.onClick()
    assert.ok(x.writes.some(([index, value]) => index === 3 && value === 48))
  } finally { x.restore() }

  x = searchSetup({ query: 'casa', filter: 'editoriales', searchBooks: [], searchAuthors: [], searchCollections: [],
    searchPublishers: [{ slug: 'casa', name: 'Casa', city: '', since: 2001, blurb: '' }] })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    assert.ok(nodes.some(node => node.props.className === 'res-card__meta'))
    assert.equal(nodes.some(node => node.props.className === 'res-card__blurb'), false)
  } finally { x.restore() }

  x = searchSetup({ query: '', searchBooks: [], searchAuthors: [], searchPublishers: [], searchCollections: [] })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    assert.equal(nodes.some(node => node.props.className === 'bus-blank__examples'), false)
  } finally { x.restore() }
})

const collectionSetup = ({ sort = 'curated', view = 'grid', filters = { genre: 'Todos', publisher: 'Todos', format: 'Todos', country: 'Todos', collection: 'Todos', text: '', maxPrice: 0 }, restored = false, pendingScroll = null, storageThrows = false,
  collectionBooks = books, catalog = true, intersects = true, collection = { slug: 'todos', short: 'Todos los libros' } } = {}) => {
  const writes = [], effects = [], layouts = [], calls = [], refs = [{ current: {} }, { current: 8 }]
  const values = [sort, view, filters, 8, restored, pendingScroll]
  let stateIndex = 0, refIndex = 0
  const react = {
    ...React,
    useState: initial => { const index = stateIndex++; const value = index < values.length ? values[index] : initial; return [value, next => writes.push([index, typeof next === 'function' ? next(value) : next])] },
    useMemo: fn => fn(), useCallback: fn => fn, useRef: () => refs[refIndex++] ?? { current: null },
    useEffect: fn => effects.push(fn), useLayoutEffect: fn => layouts.push(fn),
  }
  const CollectionView = createLoader({
    react, '@lib/store-brand': { storeName: 'Prueba' }, '@lib/wishlist-config': { WISHLIST_MODEL: 'A' },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '../../components/CoverArtwork': { __esModule: true, default: ({ children }) => h('span', null, children) },
    '../../components/BookRow': { __esModule: true, default: ({ book }) => h('article', null, book.title) },
    '../../components/SaveButton': { __esModule: true, default: () => h('button', null, 'save') },
    '../../components/InterestButton': { __esModule: true, default: () => h('button', null, 'interest') },
    '../../lib/wishlist-store': { toWishBook: book => book },
  })('modules/literaria/templates/collection/CollectionView.tsx').default
  const old = { window: globalThis.window, IntersectionObserver: globalThis.IntersectionObserver }
  const listeners = new Map()
  globalThis.window = {
    location: { pathname: '/coleccion/todos', search: '?utm=x&vista=list', hash: '#catalogo' }, scrollY: 17,
    sessionStorage: { getItem: () => { if (storageThrows) throw Error('private'); return null }, setItem: (...args) => { if (storageThrows) throw Error('quota'); calls.push(['store', ...args]) } },
    history: { replaceState: (...args) => calls.push(['replace', ...args]) },
    requestAnimationFrame: fn => { calls.push(['raf']); fn(); return 4 }, cancelAnimationFrame: id => calls.push(['cancel', id]),
    scrollTo: value => calls.push(['scroll', value]), addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name),
  }
  globalThis.IntersectionObserver = class { constructor(fn, options) { this.fn = fn; calls.push(['io', options]); } observe(el) { calls.push(['observe', el]); this.fn([{ isIntersecting: intersects }]) } disconnect() { calls.push(['disconnect']) } }
  const tree = CollectionView({ collection, collectionIndex: -1, books: collectionBooks, authorCount: 2, publisherCount: 2, blurb: 'Todo', isCatalog: catalog })
  return { tree, writes, effects, layouts, calls, listeners, restore: () => Object.assign(globalThis, old) }
}

test('collection view executes sorting, filtering, persistence, scroll and infinite loading boundaries', () => {
  for (const sort of ['curated', 'price-asc', 'price-desc', 'year-asc', 'year-desc', 'title']) {
    const x = collectionSetup({ sort, view: sort === 'title' ? 'list' : 'grid', restored: true, pendingScroll: sort === 'price-asc' ? 250 : null })
    try {
      const cleanups = [...x.layouts, ...x.effects].map(effect => effect()).filter(Boolean)
      const nodes = []; walk(x.tree, node => nodes.push(node))
      for (const node of nodes) {
        if (node.props.onClick) node.props.onClick({ target: { closest: selector => selector === 'a[href]' ? {} : null } })
        if (node.props.onChange) node.props.onChange({ target: { value: node.props['aria-label'] === 'Ordenar libros' ? 'price-desc' : 'Casa Sur' } })
        if (node.props.onClickCapture) node.props.onClickCapture({ target: { closest: () => ({}) } })
      }
      if (x.listeners.has('pagehide')) x.listeners.get('pagehide')()
      cleanups.forEach(fn => fn())
      assert.ok(x.writes.some(([index]) => index === 3), sort)
      assert.ok(x.calls.some(([name]) => name === 'store'), sort)
      assert.ok(x.calls.some(([name]) => name === 'io'), sort)
    } finally { x.restore() }
  }
  const blocked = collectionSetup({ storageThrows: true })
  try { [...blocked.layouts, ...blocked.effects].forEach(effect => effect()); assert.ok(blocked.writes.some(([index]) => index === 4)) } finally { blocked.restore() }
})

test('collection view covers empty collections, unmatched filters, sparse cards and non-link captures', () => {
  let x = collectionSetup({ collectionBooks: [], catalog: false, collection: { slug: 'vacia', short: 'Vacía' } })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    assert.ok(nodes.some(node => node.props.className === 'col-empty'))
    assert.equal(nodes.some(node => node.props.className === 'col-toolbar'), false)
    assert.equal(nodes.some(node => node.props.className === 'col-pager col-pager--infinite'), false)
  } finally { x.restore() }

  const sparse = [{ ...books[0], author: '', publisher: '', year: 0, genre: '', format: '' }]
  x = collectionSetup({ collectionBooks: sparse, filters: { genre: 'missing', publisher: 'Todos', format: 'Todos', country: 'Todos', collection: 'Todos', text: '', maxPrice: 0 }, intersects: false })
  try {
    const effects = [...x.layouts, ...x.effects]
    effects.forEach(effect => effect())
    const nodes = []; walk(x.tree, node => nodes.push(node))
    assert.ok(nodes.some(node => node.props.className === 'col-empty'))
    const root = nodes.find(node => node.props.className === 'page-coleccion')
    root.props.onClickCapture({ target: { closest: () => null } })
    assert.equal(x.calls.some(call => call[0] === 'store'), false)
    assert.equal(x.writes.some(([index]) => index === 3), false)
  } finally { x.restore() }

  x = collectionSetup({ collectionBooks: sparse, catalog: false })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    assert.ok(nodes.some(node => node.props.className === 'card'))
    assert.ok(nodes.some(node => node.props.className === 'col-pager__end'))
  } finally { x.restore() }
})

// Literaria's catalog bar; the other stores keep their own copy of CollectionView.
if (process.cwd().endsWith('/literaria')) test('catalog search lists matching authors and collections and filters by country, collection and price', () => {
  const filters = { genre: 'Todos', publisher: 'Todos', format: 'Todos', country: 'Colombia', collection: 'planeta', text: 'ana pais', maxPrice: 1015 }
  const x = collectionSetup({ filters, restored: true })
  try {
    const nodes = []; walk(x.tree, node => nodes.push(node))
    const titles = nodes.filter(node => node.props.className === 'card__title card__link').map(node => node.props.children)
    // Ana País writes the odd titles (Colombia); the price limit keeps 1001…1015.
    assert.deepEqual(titles, ['Libro común 1', 'Libro común 3', 'Libro común 5', 'Libro común 7', 'Libro común 9', 'Libro común 11', 'Libro común 13', 'Libro común 15'].slice(0, 8))
    const authorLinks = nodes.filter(node => node.type === 'a' && String(node.props.href).startsWith('/autor/'))
    assert.deepEqual(authorLinks.map(node => node.props.href), ['/autor/ana-pais'])
    assert.ok(nodes.some(node => node.props.className === 'col-filters__search'))
    assert.ok(nodes.some(node => node.props['aria-label'] === 'Filtrar por país del autor'))
    assert.ok(nodes.some(node => node.props['aria-label'] === 'Filtrar por colección'))
    const range = nodes.find(node => node.props.type === 'range')
    assert.equal(range.props.value, 1015)
    range.props.onChange({ target: { value: String(range.props.max) } })
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.maxPrice === 0), 'the top of the range means no limit')
    const clear = nodes.find(node => node.props['aria-label'] === 'Borrar búsqueda')
    clear.props.onClick()
    assert.ok(x.writes.some(([index, value]) => index === 2 && value.text === ''))
    const tags = nodes.filter(node => typeof node.props.className === 'string' && node.props.className.startsWith('origin-tag'))
    assert.equal(tags.length, 0, 'books without a known origin show no tag')
  } finally { x.restore() }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const load = createLoader(nextMocks)
const src = (path) => new URL(`../../src/${path}`, import.meta.url)
const book = (id, over = {}) => ({
  id, slug: `libro-${id}`, title: `Libro ${id}`, author: 'Platón', publisher: 'Gredos', price: 50000,
  color: '#C2914F', fg: '#1E1A16', stock: 2, variantId: `variant_${id}`, year: 2000, collection: 'antigua', ...over,
})
const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  React.Children.forEach(node.props.children, child => walk(child, visit))
}
const ORDER = ['buscar', 'antigua', 'moderna', 'contemporanea', 'etica', 'latinoamericana', 'estetica', 'ensayo', 'nuevos', 'autores', 'editoriales', 'guardados']

test('#60: the tabs follow the design order, without «Todo», with collection colors and counts', () => {
  const { categoryTabs } = load('modules/filosofica/lib/categories.ts')
  const books = [
    book('1'), book('2', { author: 'Aristóteles' }), book('3', { collection: 'etica', publisher: 'Akal', author: ' Platón ' }),
    book('4', { collection: 'otra', author: '', publisher: '' }),
  ]
  const tabs = categoryTabs(books)
  assert.deepEqual(tabs.map(t => t.key), ORDER)
  assert.ok(!tabs.some(t => /todo/i.test(t.label)))
  const byKey = Object.fromEntries(tabs.map(t => [t.key, t]))
  assert.deepEqual(byKey.antigua, { key: 'antigua', label: 'Filosofía antigua', kind: 'collection', color: '#C2914F', count: 2 })
  assert.equal(byKey.etica.count, 1)
  assert.equal(byKey.etica.color, '#A3A27A')
  assert.equal(byKey.nuevos.count, 0)
  assert.deepEqual(byKey.buscar, { key: 'buscar', label: 'Buscar', kind: 'search' })
  assert.deepEqual([byKey.autores.count, byKey.editoriales.count], [2, 2])
  assert.equal(byKey.guardados.count, undefined)
  assert.equal(categoryTabs(books, 3).at(-1).count, 3)
  assert.equal(categoryTabs(books, 0).at(-1).count, undefined)
})

test('#60: picking toggles the category and the active one goes back to the rows', () => {
  const { toggleCategory, homeViewFor, isSpecialView, collectionBooks } = load('modules/filosofica/lib/categories.ts')
  assert.equal(toggleCategory(null, 'etica'), 'etica')
  assert.equal(toggleCategory('etica', 'moderna'), 'moderna')
  assert.equal(toggleCategory('etica', 'etica'), null)
  assert.equal(toggleCategory('buscar', 'buscar'), null)
  assert.deepEqual(homeViewFor(null), { kind: 'rows' })
  assert.deepEqual(homeViewFor('etica'), { kind: 'collection', slug: 'etica' })
  assert.deepEqual(homeViewFor('desconocida'), { kind: 'rows' })
  for (const view of ['buscar', 'autores', 'editoriales', 'guardados']) {
    assert.deepEqual(homeViewFor(view), { kind: 'special', view })
    assert.equal(isSpecialView(view), true)
  }
  assert.equal(isSpecialView(null), false)
  assert.equal(isSpecialView('etica'), false)
  assert.deepEqual(collectionBooks([book('1'), book('2', { collection: 'etica' })], 'etica').map(b => b.id), ['2'])
})

test('#60: arrows, Home and End move the focus between tabs', () => {
  const { tabKeyTarget, tabId, HOME_PANEL_ID } = load('modules/filosofica/lib/categories.ts')
  assert.equal(tabKeyTarget(0, 'ArrowRight', 12), 1)
  assert.equal(tabKeyTarget(11, 'ArrowRight', 12), 0)
  assert.equal(tabKeyTarget(0, 'ArrowLeft', 12), 11)
  assert.equal(tabKeyTarget(5, 'Home', 12), 0)
  assert.equal(tabKeyTarget(5, 'End', 12), 11)
  assert.equal(tabKeyTarget(5, 'Enter', 12), null)
  assert.equal(tabKeyTarget(0, 'ArrowRight', 0), null)
  assert.equal(tabId('etica'), 'mn-tab-etica')
  assert.equal(HOME_PANEL_ID, 'mn-panel')
})

test('#60: the category bar is an accessible tablist with faceted tiles', async () => {
  const { categoryTabs } = load('modules/filosofica/lib/categories.ts')
  const { default: CategoryBar } = load('modules/filosofica/components/home/CategoryBar.tsx')
  const tabs = categoryTabs([book('1'), book('2')], 4)
  const html = await renderHtml(h(CategoryBar, { tabs, active: null, onPick() {} }))
  assert.match(html, /^<nav class="mn-cats" aria-label="Categorías"><div class="mn-cats__track" role="tablist" aria-label="Categorías">/)
  assert.equal(html.match(/role="tab"/g).length, 12)
  assert.equal(html.match(/aria-selected="false"/g).length, 12)
  // Only the first tab is in the tab order while the rows are shown.
  assert.match(html, /id="mn-tab-buscar" type="button" role="tab" aria-selected="false" aria-controls="mn-panel" tabindex="0"/)
  assert.equal(html.match(/tabindex="0"/g).length, 1)
  assert.match(html, /class="mn-cat mn-cat--search"[^>]*><span class="mn-cat__name"><svg class="mn-cat__icon"/)
  assert.match(html, /class="mn-cat" style="--cat:#C2914F"[^>]*><span class="mn-cat__name">Filosofía antigua<\/span><span class="mn-cat__n">2<\/span>/)
  assert.match(html, /class="mn-cat mn-cat--search mn-cat--group"[^>]*><span class="mn-cat__name">Autores<\/span><span class="mn-cat__n">1<\/span>/)
  assert.match(html, /class="mn-cat mn-cat--search mn-cat--saved"[^>]*><span class="mn-cat__name"><span class="mn-cat__icon" aria-hidden="true">♡<\/span>Guardados<\/span><span class="mn-cat__n">4<\/span>/)
  const active = await renderHtml(h(CategoryBar, { tabs, active: 'etica', onPick() {} }))
  assert.match(active, /id="mn-tab-etica" type="button" role="tab" aria-selected="true" aria-controls="mn-panel" tabindex="0"[^>]*class="mn-cat is-active"/)
  assert.equal(active.match(/tabindex="0"/g).length, 1)
})

test('#60: tabs report the pick and the keyboard moves the focus', () => {
  const { categoryTabs } = load('modules/filosofica/lib/categories.ts')
  const refs = []
  const mockReact = { ...React, useRef: initial => { const ref = { current: initial }; refs.push(ref); return ref } }
  const { default: CategoryBar } = createLoader({ ...nextMocks, react: mockReact })('modules/filosofica/components/home/CategoryBar.tsx')
  const picks = []
  const tabs = categoryTabs([])
  const tree = CategoryBar({ tabs, active: 'desconocida', onPick: key => picks.push(key) })
  let list
  const buttons = []
  walk(tree, n => { if (n.props.role === 'tablist') list = n; if (n.props.role === 'tab') buttons.push(n) })
  // An unknown active key leaves the first tab focusable.
  assert.equal(buttons[0].props.tabIndex, 0)
  buttons[4].props.onClick()
  assert.deepEqual(picks, ['etica'])
  const focused = []
  buttons.forEach((b, i) => b.ref({ focus: () => focused.push(i) }))
  let prevented = 0
  const key = (tab, k) => list.props.onKeyDown({ key: k, target: { dataset: { tab } }, preventDefault: () => prevented++ })
  key('buscar', 'ArrowRight')
  key('buscar', 'ArrowLeft')
  key('etica', 'End')
  key('etica', 'Home')
  key('etica', 'a')
  key('fuera', 'ArrowRight')
  list.props.onKeyDown({ key: 'ArrowRight', target: {}, preventDefault: () => prevented++ })
  assert.deepEqual(focused, [1, 11, 11, 0])
  assert.equal(prevented, 4)
})

test('#60: the collection view shows its covers and «Ver colección →»', async () => {
  const cardMock = { __esModule: true, default: ({ book: b, index }) => h('article', { 'data-card': b.id, 'data-index': index }) }
  const { default: CollectionView } = createLoader({ ...nextMocks, '../BookCard': cardMock })('modules/filosofica/components/home/CollectionView.tsx')
  const html = await renderHtml(h(CollectionView, { slug: 'etica', title: 'Ética y política', books: [book('1'), book('2')], countryCode: 'co' }))
  assert.match(html, /<section class="mn-grid" aria-label="Ética y política">/)
  assert.match(html, /<a href="\/coleccion\/etica" class="vt-row__all"[^>]*>Ver colección →<\/a>/)
  assert.match(html, /<div class="mn-grid__books"><article data-card="1" data-index="0"><\/article><article data-card="2" data-index="1"><\/article><\/div>/)
  const empty = await renderHtml(h(CollectionView, { slug: 'nuevos', title: 'Novedades', books: [], countryCode: 'co' }))
  assert.match(empty, /class="mn-grid__empty"/)
})

test('#60: Buscar, Autores, Editoriales and Guardados go through one switch', async () => {
  const { default: HomeViews } = createLoader({
    ...nextMocks,
    './SearchView': { __esModule: true, default: ({ books, countryCode }) => h('section', { 'data-search': books.length, 'data-country': countryCode }) },
    './GroupsView': { __esModule: true, default: ({ kind, books, pages, countryCode }) => h('section', { 'data-groups': kind, 'data-books': books.length, 'data-pages': pages.map(p => p.slug).join(','), 'data-country': countryCode }) },
    './SavedView': { __esModule: true, default: ({ books, catalog, countryCode }) => h('section', { 'data-saved': books === null ? 'null' : books.map(b => b.id).join(','), 'data-catalog': catalog.length, 'data-country': countryCode }) },
  })('modules/filosofica/components/home/HomeViews.tsx')
  // #63: Guardados es SavedView con los guardados del servidor y el catálogo del inicio.
  const savedBooks = [{ ...book('2'), savedAt: '2026-11-22T10:00:00Z' }]
  const saved = await renderHtml(h(HomeViews, { view: 'guardados', books: [book('1'), book('2')], countryCode: 'co', savedBooks }))
  assert.equal(saved, '<section data-saved="2" data-catalog="2" data-country="co"></section>')
  // Sin sesión llega null y la vista decide qué mostrar.
  const guestSaved = await renderHtml(h(HomeViews, { view: 'guardados', books: [book('1')], countryCode: 'co' }))
  assert.equal(guestSaved, '<section data-saved="null" data-catalog="1" data-country="co"></section>')
  assert.doesNotMatch(readFileSync(src('modules/filosofica/components/home/HomeViews.tsx'), 'utf8'), /Pending|mn-pending/)
  // #61: Buscar es la búsqueda en línea, con el catálogo y el país de la bolsa.
  const search = await renderHtml(h(HomeViews, { view: 'buscar', books: [book('1'), book('2')], countryCode: 'co' }))
  assert.equal(search, '<section data-search="2" data-country="co"></section>')
  // #62: Autores y Editoriales son GroupsView, cada una con sus páginas y una key propia.
  const groupPages = { autores: [{ slug: 'kant', name: 'Kant' }], editoriales: [{ slug: 'gredos', name: 'Gredos' }, { slug: 'fce', name: 'FCE' }] }
  for (const [view, pages] of [['autores', 'kant'], ['editoriales', 'gredos,fce']]) {
    const html = await renderHtml(h(HomeViews, { view, books: [book('1'), book('2')], countryCode: 'co', groupPages }))
    assert.equal(html, `<section data-groups="${view}" data-books="2" data-pages="${pages}" data-country="co"></section>`)
    assert.equal(HomeViews({ view, books: [], countryCode: 'co', groupPages }).key, view)
    // Sin páginas no hay enlaces, pero la vista se muestra.
    const bare = await renderHtml(h(HomeViews, { view, books: [book('1')], countryCode: 'co' }))
    assert.equal(bare, `<section data-groups="${view}" data-books="1" data-pages="" data-country="co"></section>`)
    assert.doesNotMatch(bare, /mn-pending/)
  }
})

const homeLoader = (wishlist, react = React) => createLoader({
  ...nextMocks,
  react,
  '@modules/literaria/lib/wishlist-store': { useWishlist: () => wishlist },
  '../HomeRows': { __esModule: true, default: ({ books, demand, showTop10 }) => h('div', { 'data-rows': books.length, 'data-demand': JSON.stringify(demand), 'data-top': String(showTop10) }) },
  './CollectionView': { __esModule: true, default: ({ slug, title, books }) => h('div', { 'data-collection': slug, 'data-title': title, 'data-books': books.length }) },
  './HomeViews': { __esModule: true, default: ({ view, books, countryCode, groupPages, savedBooks }) => h('div', { 'data-view': view, 'data-books': books.length, 'data-country': countryCode, 'data-pages': groupPages ? JSON.stringify(groupPages) : undefined, 'data-saved': savedBooks ? savedBooks.map(b => b.id).join(',') : String(savedBooks) }) },
})('modules/filosofica/components/home/FilosoficaHome.tsx')

test('#60: the home exposes the collections anchor, starts on the rows, and counts saved books when signed in', async () => {
  const books = [book('1'), book('2', { collection: 'etica' })]
  // #63: 'x' no se vende en esta tienda; la ficha cuenta lo que muestra Guardados.
  const { default: FilosoficaHome } = homeLoader({ signedIn: true, state: { saved: new Set(['2', 'x']), known: true } })
  const html = await renderHtml(h(FilosoficaHome, { books, demand: { 1: 2 }, countryCode: 'co' }))
  assert.match(html, /^<div id="colecciones" class="fi mn mn-cats-2"><h1 class="mn__sr">Filosófica — libros de filosofía<\/h1><nav class="mn-cats"/)
  assert.match(html, /<div id="mn-panel" role="tabpanel" aria-label="Portadas destacadas"><div data-rows="2" data-demand="\{&quot;1&quot;:2\}" data-top="true"><\/div><\/div>/)
  assert.match(html, /Guardados<\/span><span class="mn-cat__n">1<\/span>/)
  assert.doesNotMatch(html, /aria-selected="true"/)
  const savedBooks = [{ ...book('1'), savedAt: '2026-11-22T10:00:00Z' }]
  const both = await renderHtml(h(FilosoficaHome, { books, demand: {}, countryCode: 'co', savedBooks: [...savedBooks, { ...book('2'), savedAt: '2026-11-01T10:00:00Z' }] }))
  // '1' was removed (optimistic state): only '2' is counted.
  assert.match(both, /Guardados<\/span><span class="mn-cat__n">1<\/span>/)
  const none = homeLoader({ signedIn: true, state: { saved: new Set(['x']), known: true } }).default
  assert.doesNotMatch(await renderHtml(h(none, { books, demand: {}, countryCode: 'co', savedBooks })), /Guardados<\/span><span class="mn-cat__n">/)
  const guest = homeLoader({ signedIn: false, state: { saved: new Set(['2']), known: true } }).default
  assert.doesNotMatch(await renderHtml(h(guest, { books, demand: {}, countryCode: 'co' })), /Guardados<\/span><span class="mn-cat__n">/)
})

test('#60: a category shows its view and picking it again returns to the rows', async () => {
  const books = [book('1'), book('2', { collection: 'etica' })]
  for (const [active, expected] of [
    ['etica', /aria-labelledby="mn-tab-etica"><div data-collection="etica" data-title="Ética y política" data-books="1">/],
    ['guardados', /aria-labelledby="mn-tab-guardados"><div data-view="guardados" data-books="2" data-country="co" data-pages="\{&quot;autores&quot;[^>]*data-saved="2"/],
    ['buscar', /<div data-view="buscar"/],
    ['autores', /aria-labelledby="mn-tab-autores"><div data-view="autores" data-books="2" data-country="co" data-pages="\{&quot;autores&quot;:\[\{&quot;slug&quot;:&quot;kant&quot;/],
  ]) {
    const writes = []
    const mockReact = { ...React, useState: () => [active, fn => writes.push(fn)], useMemo: fn => fn() }
    const { default: FilosoficaHome } = homeLoader({ signedIn: false, state: { saved: new Set(), known: true } }, mockReact)
    const groupPages = { autores: [{ slug: 'kant', name: 'Kant' }], editoriales: [] }
    const savedBooks = [{ ...book('2'), savedAt: '2026-11-22T10:00:00Z' }]
    const html = await renderHtml(h(FilosoficaHome, { books, demand: {}, countryCode: 'co', groupPages, savedBooks }))
    assert.match(html, expected)
    assert.match(html, new RegExp(`id="mn-tab-${active}"[^>]*aria-selected="true"`))
    let bar
    walk(FilosoficaHome({ books, demand: {}, countryCode: 'co' }), n => { if (n.props.tabs) bar = n })
    bar.props.onPick(active)
    bar.props.onPick('moderna')
    assert.deepEqual(writes.map(update => update(active)), [null, 'moderna'])
  }
})

test('#60: / renders the new home with card fields and demand, without the Literaria sections', async () => {
  const page = readFileSync(src('app/[countryCode]/(main)/page.tsx'), 'utf8')
  for (const gone of ['Hero', 'Marquee', 'Featured', 'Catalog', 'Manifesto', 'Collections']) {
    assert.doesNotMatch(page, new RegExp(`templates/home/${gone}|components/${gone}`), gone)
  }
  const asked = []
  const { default: Home, metadata } = createLoader({
    ...nextMocks,
    '@modules/literaria/lib/data': {
      listAllBooks: async code => { asked.push(code); return [{ ...book('1'), description: 'larga', isbn: '978' }] },
      getAllAuthors: async () => [{ slug: 'kant', name: 'Immanuel Kant', bio: 'larga', image: '/kant.jpg' }],
      getAllPublishers: async () => [{ slug: 'gredos', name: 'Gredos', blurb: 'larga', logo: '/g.svg' }],
    },
    '@modules/filosofica/data/demand': { getDemandCounts: async ids => { asked.push(ids); return { 1: 4 } } },
    '@modules/filosofica/lib/saved-data': { loadSavedBooks: async code => { asked.push(`saved:${code}`); return [{ id: '1', savedAt: '2026-11-22T10:00:00Z' }] } },
    '@modules/filosofica/components/home/FilosoficaHome': { __esModule: true, default: props => h('pre', null, JSON.stringify(props)) },
  })('app/[countryCode]/(main)/page.tsx')
  assert.match(metadata.description, /filosofía/)
  assert.match(metadata.title.absolute, / — Librería · Bogotá$/)
  const tree = await Home({ params: Promise.resolve({ countryCode: 'co' }) })
  const props = JSON.parse((await renderHtml(tree)).replace(/^<pre>|<\/pre>$/g, '').replace(/&quot;/g, '"'))
  assert.deepEqual(asked, ['co', ['1'], 'saved:co'])
  assert.equal(props.countryCode, 'co')
  assert.deepEqual(props.demand, { 1: 4 })
  assert.equal(props.books[0].description, undefined)
  assert.equal(props.books[0].collection, 'antigua')
  // #62: solo viajan el slug y el nombre de las páginas de autor y editorial.
  assert.deepEqual(props.groupPages, { autores: [{ slug: 'kant', name: 'Immanuel Kant' }], editoriales: [{ slug: 'gredos', name: 'Gredos' }] })
  // #63: los guardados del lector se cargan en el servidor.
  assert.deepEqual(props.savedBooks, [{ id: '1', savedAt: '2026-11-22T10:00:00Z' }])

  // A catalog or demand failure still renders the home.
  const { default: Failing } = createLoader({
    ...nextMocks,
    '@modules/literaria/lib/data': {
      listAllBooks: async () => { throw new Error('down') },
      getAllAuthors: async () => { throw new Error('down') },
      getAllPublishers: async () => null,
    },
    '@modules/filosofica/data/demand': { getDemandCounts: async () => { throw new Error('down') } },
    '@modules/filosofica/lib/saved-data': { loadSavedBooks: async () => { throw new Error('down') } },
    '@modules/filosofica/components/home/FilosoficaHome': { __esModule: true, default: props => h('pre', null, JSON.stringify(props)) },
  })('app/[countryCode]/(main)/page.tsx')
  const failed = await renderHtml(await Failing({ params: Promise.resolve({ countryCode: 'co' }) }))
  assert.match(failed, /&quot;books&quot;:\[\],&quot;demand&quot;:\{\}/)
  assert.match(failed, /&quot;groupPages&quot;:\{&quot;autores&quot;:\[\],&quot;editoriales&quot;:\[\]\},&quot;savedBooks&quot;:null/)
})

test('#60: the bar is sticky, flows in two lines by columns and can be plain text', () => {
  const css = readFileSync(src('styles/filosofica.css'), 'utf8')
  assert.match(css, /\.mn-cats \{\s*position: sticky;\s*top: 0;/)
  assert.match(css, /\.mn-cats-2 \.mn-cats__track \{\s*display: grid;\s*grid-template-rows: repeat\(2, auto\);\s*grid-auto-flow: column;/)
  assert.match(css, /\.mn-cats__track \{[^}]*overflow-x: auto;/)
  assert.match(css, /\.mn-cats-text \.mn-cat \{ width: auto;/)
  assert.match(css, /\.mn-cat:focus-visible \{ outline: 2px solid var\(--ink\)/)
  assert.match(css, /\.mn-cat \{[^}]*background-color: var\(--cat, var\(--paper\)\);/)
  const { homeConfigClasses } = load('modules/filosofica/home-config.ts')
  assert.deepEqual(homeConfigClasses({ categoryStyle: 'texto', categoryLines: 1, topNumbers: 'contorno', cardHover: 'ficha', showTop10: true }), ['mn-cats-text'])
})

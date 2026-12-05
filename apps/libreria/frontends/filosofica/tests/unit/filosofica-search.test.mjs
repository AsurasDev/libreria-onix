import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const book = (over = {}) => ({
  id: 'prod_1', slug: 'la-republica', title: 'La república', author: 'Platón', publisher: 'Gredos', year: 1988,
  genre: 'Filosofía', collection: 'antigua', price: 89000, color: '#C2914F', fg: '#1E1A16', stock: 3, variantId: 'variant_1', ...over,
})
const BOOKS = [
  book(),
  book({ id: 'prod_2', slug: 'condicion', title: 'La condición humana', author: 'Hannah Arendt', publisher: 'Paidós', year: 1958, collection: 'etica' }),
  book({ id: 'prod_3', slug: 'zaratustra', title: 'Así habló Zaratustra', author: 'Friedrich Nietzsche', publisher: 'Alianza', year: 2019, collection: 'moderna', genre: '' }),
  book({ id: 'prod_4', slug: 'liberacion', title: 'Filosofía de la liberación', author: 'Enrique Dussel', publisher: 'FCE', year: 0, collection: 'latinoamericana' }),
]
const saveMock = { __esModule: true, default: () => null }
const cardMocks = { ...nextMocks, '@modules/literaria/components/SaveButton': saveMock, '@lib/data/cart': { addToCart: async () => {} } }
const ids = list => list.map(b => b.id)

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  React.Children.forEach(node.props.children, child => walk(child, visit))
}
const findAll = (tree, predicate) => { const hits = []; walk(tree, n => { if (predicate(n)) hits.push(n) }); return hits }

// Hooks deterministas para llamar al componente como función y recorrer su árbol.
const hookReact = ({ state, effects = [], ref = { current: null } } = {}) => ({
  ...React,
  useState: initial => [state ?? initial, () => {}],
  useRef: () => ref,
  useMemo: fn => fn(),
  useEffect: fn => { effects.push(fn) },
})

test('#61: normalize ignores accents, diaeresis and case', () => {
  const { normalize, searchTerms } = createLoader(nextMocks)('modules/filosofica/lib/search.ts')
  assert.equal(normalize('Ética Pingüino ÁRBOL'), 'etica pinguino arbol')
  assert.equal(normalize('Ñandú'), 'nandu')
  assert.equal(normalize(undefined), '')
  assert.equal(normalize(1958), '1958')
  assert.deepEqual(searchTerms('  Platón   república '), ['platon', 'republica'])
  assert.deepEqual(searchTerms('   '), [])
})

test('#61: the filter matches title, author, theme, publisher and year without accents; every term must match', () => {
  const { filterBooks } = createLoader(nextMocks)('modules/filosofica/lib/search.ts')
  // Título, autor y editorial, sin tildes y sin distinguir mayúsculas.
  assert.deepEqual(ids(filterBooks(BOOKS, 'platon')), ['prod_1'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'REPÚBLICA')), ['prod_1'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'paidos')), ['prod_2'])
  // Tema: el slug de la colección y su nombre («Ética y política»), y el género.
  assert.deepEqual(ids(filterBooks(BOOKS, 'ética')), ['prod_2'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'politica')), ['prod_2'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'latinoamericano')), ['prod_4'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'filosofia')), ['prod_1', 'prod_2', 'prod_3', 'prod_4'])
  // Año.
  assert.deepEqual(ids(filterBooks(BOOKS, '1958')), ['prod_2'])
  assert.deepEqual(ids(filterBooks(BOOKS, '2019')), ['prod_3'])
  // Un año desconocido (0) no coincide con «0».
  assert.deepEqual(ids(filterBooks(BOOKS, 'dussel 0')), [])
  // Varios términos: todos deben coincidir, en cualquier campo y orden.
  assert.deepEqual(ids(filterBooks(BOOKS, 'arendt 1958')), ['prod_2'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'nietzsche alianza')), ['prod_3'])
  assert.deepEqual(ids(filterBooks(BOOKS, 'nietzsche gredos')), [])
  // Sin consulta, todo el catálogo, en una copia.
  const all = filterBooks(BOOKS, '  ')
  assert.deepEqual(ids(all), ids(BOOKS))
  assert.notEqual(all, BOOKS)
})

test('#61: Enter goes to /busqueda?q= and the more link falls back to the catalog', () => {
  const { searchHref, moreResultsHref, SEARCH_HINTS, SEARCH_CHIPS } = createLoader(nextMocks)('modules/filosofica/lib/search.ts')
  assert.equal(searchHref('  la muerte de Dios '), '/busqueda?q=la%20muerte%20de%20Dios')
  assert.equal(searchHref('   '), null)
  assert.equal(moreResultsHref('ética'), '/busqueda?q=%C3%A9tica')
  assert.equal(moreResultsHref(''), '/coleccion/todos')
  for (const hint of ['Platón…', 'los estoicos…', 'lo que sea.']) assert.ok(SEARCH_HINTS.includes(hint), hint)
  for (const chip of ['Platón', 'Arendt', 'ética']) assert.ok(SEARCH_CHIPS.includes(chip), chip)
})

test('#61: the universal search has a big field, rotating hints and philosophy chips, without explanatory texts', async () => {
  const { default: UniversalSearch } = createLoader(nextMocks)('modules/filosofica/components/UniversalSearch.tsx')
  for (const mode of ['live', 'trigger']) {
    const html = await renderHtml(h(UniversalSearch, mode === 'live' ? { mode, value: '', onChange() {} } : { mode }))
    assert.match(html, /class="footer-find fi-find/)
    assert.match(html, /<em>Platón…<\/em>/)
    for (const chip of ['Platón', 'Nietzsche', 'Arendt', 'ética', 'antigua']) assert.match(html, new RegExp(`<button type="button">${chip}</button>`), chip)
    for (const gone of ['Buscador', 'nuestro catálogo', '⌘', 'kbd', 'Búsquedas frecuentes', 'footer-find__eyebrow', 'footer-find__note']) {
      assert.ok(!html.includes(gone), `${mode}: ${gone}`)
    }
  }
  const live = await renderHtml(h(UniversalSearch, { mode: 'live', value: 'kant', onChange() {} }))
  assert.match(live, /class="footer-find__input"[^>]*value="kant"/)
  assert.match(live, />Limpiar<span class="dot">/)
  assert.doesNotMatch(live, /footer-find__ghost|footer-find__chips/)
})

test('#61: live mode focuses the field on mount, rotates hints only while empty and submits to /busqueda', () => {
  const pushed = []
  const changes = []
  const intervals = []
  const prev = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
  globalThis.setInterval = (fn, ms) => { intervals.push(ms); return 9 }
  globalThis.clearInterval = id => intervals.push(`clear ${id}`)
  try {
    for (const value of ['', 'arendt']) {
      const effects = []
      let focused = 0
      const ref = { current: { focus: () => { focused++ } } }
      const { default: UniversalSearch } = createLoader({
        ...nextMocks, react: hookReact({ effects, ref }),
        'next/navigation': { ...nextMocks['next/navigation'], useRouter: () => ({ push: href => pushed.push(href) }) },
      })('modules/filosofica/components/UniversalSearch.tsx')
      intervals.length = 0
      const tree = UniversalSearch({ mode: 'live', value, onChange: v => changes.push(v), autoFocus: true })
      const cleanups = effects.map(fn => fn()).filter(Boolean)
      assert.equal(focused, 1, 'focus on mount')
      if (value) {
        assert.deepEqual(intervals, [], 'no hint rotation while typing')
      } else {
        assert.deepEqual(intervals, [2200])
        cleanups.forEach(fn => fn())
        assert.deepEqual(intervals, [2200, 'clear 9'])
      }
      const [form] = findAll(tree, n => n.type === 'form')
      let prevented = false
      form.props.onSubmit({ preventDefault: () => { prevented = true } })
      assert.equal(prevented, true)
      const [input] = findAll(tree, n => n.type === 'input')
      input.props.onChange({ target: { value: 'kant' } })
      if (!value) {
        const [chip] = findAll(tree, n => n.type === 'button' && n.props.children === 'Arendt')
        chip.props.onClick()
        assert.equal(focused, 2, 'a chip keeps the focus in the field')
      } else {
        const [clear] = findAll(tree, n => n.type === 'button' && n.props['data-cursor'] === 'Limpiar')
        clear.props.onClick()
      }
    }
    // Sin foco automático si no se pide.
    let focused = 0
    const effects = []
    const { default: UniversalSearch } = createLoader({ ...nextMocks, react: hookReact({ effects, ref: { current: { focus: () => { focused++ } } } }) })('modules/filosofica/components/UniversalSearch.tsx')
    UniversalSearch({ mode: 'live', value: '', onChange() {} })
    effects.forEach(fn => fn())
    assert.equal(focused, 0)
  } finally { Object.assign(globalThis, prev) }
  assert.deepEqual(pushed, ['/busqueda?q=arendt'], 'empty Enter does not navigate')
  assert.deepEqual(changes, ['kant', 'Arendt', 'kant', ''])
})

test('#61: trigger mode opens the search overlay, with the chip as the query', () => {
  const events = []
  const prev = globalThis.window
  globalThis.window = { dispatchEvent: e => events.push([e.type, e.detail]) }
  try {
    const { default: UniversalSearch } = createLoader({ ...nextMocks, react: hookReact() })('modules/filosofica/components/UniversalSearch.tsx')
    const tree = UniversalSearch({ mode: 'trigger' })
    const [field] = findAll(tree, n => n.type === 'button' && n.props['aria-label'] === 'Abrir buscador')
    field.props.onClick()
    findAll(tree, n => n.type === 'button' && n.props.children === 'ética')[0].props.onClick()
    assert.equal(findAll(tree, n => n.type === 'input').length, 0)
  } finally { globalThis.window = prev }
  assert.deepEqual(events, [['literaria:open-search', ''], ['literaria:open-search', 'ética']])
})

test('#61: the Buscar view renders BookCard results, "Sin resultados." when empty, and a link past the limit', async () => {
  const { default: SearchView } = createLoader(cardMocks)('modules/filosofica/components/home/SearchView.tsx')
  const html = await renderHtml(h(SearchView, { books: BOOKS, countryCode: 'co' }))
  assert.match(html, /<section class="mn-grid mn-search" aria-label="Buscar">/)
  assert.match(html, /class="footer-find fi-find footer-find--overlay mn-search__find"/)
  assert.equal([...html.matchAll(/class="vt-card mn-card"/g)].length, 4)
  assert.match(html, /aria-label="Añadir La república a la bolsa"/)
  assert.doesNotMatch(html, /Sin resultados|mn-search__more/)

  for (const [query, expected] of [['nietzsche gredos', 0], ['arendt', 1]]) {
    const { default: View } = createLoader({ ...cardMocks, react: hookReact({ state: query }) })('modules/filosofica/components/home/SearchView.tsx')
    const tree = View({ books: BOOKS, countryCode: 'co' })
    const cards = findAll(tree, n => n.props?.book && n.props?.countryCode === 'co')
    assert.equal(cards.length, expected)
    const empty = findAll(tree, n => n.type === 'p' && n.props.className === 'mn-search__empty')
    if (expected) assert.equal(empty.length, 0)
    else assert.equal(empty[0].props.children, 'Sin resultados.')
  }

  const many = Array.from({ length: 50 }, (_, i) => book({ id: `p${i}`, slug: `s${i}` }))
  const { SEARCH_RESULT_LIMIT } = createLoader(nextMocks)('modules/filosofica/lib/search.ts')
  const { default: View } = createLoader({ ...cardMocks, react: hookReact({ state: 'platon' }) })('modules/filosofica/components/home/SearchView.tsx')
  const tree = View({ books: many, countryCode: 'co' })
  assert.equal(findAll(tree, n => n.props?.book).length, SEARCH_RESULT_LIMIT)
  const [more] = findAll(tree, n => n.props?.className === 'mn-search__more')
  assert.equal(more.props.href, '/busqueda?q=platon')
  assert.deepEqual(more.props.children, ['Ver los ', 50, ' →'])
})

test('#61: /api/catalog-search sends the theme and what the card needs to add to the bag', async () => {
  const GET = createLoader({
    '@modules/literaria/lib/data': {
      listAllBooks: async () => [{ ...book(), allowBackorder: true, description: 'larga', subjects: ['QD'] }],
      getAllAuthors: async () => [],
      getAllPublishers: async () => [],
    },
  })('app/api/catalog-search/route.ts').GET
  const { books: [sent] } = await (await GET()).json()
  assert.equal(sent.collection, 'antigua')
  assert.equal(sent.genre, 'Filosofía')
  assert.equal(sent.year, 1988)
  assert.equal(sent.stock, 3)
  assert.equal(sent.variantId, 'variant_1')
  assert.equal(sent.allowBackorder, true)
  assert.equal('description' in sent, false)
  assert.equal('subjects' in sent, false)
})

test('#61: the Buscar styles follow the design grid and empty message', () => {
  const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')
  assert.match(css, /\.mn-grid__books \{[^}]*grid-template-columns: repeat\(auto-fill, minmax\(clamp\(140px, 14vw, 200px\), 1fr\)\)/)
  assert.match(css, /\.mn-search__empty \{[^}]*font-style: italic/)
})

test('#61: the home card books keep genre, collection and year, so Buscar finds them by theme and year', () => {
  const { toCardBook } = createLoader(nextMocks)('modules/filosofica/lib/card.ts')
  const { filterBooks } = createLoader(nextMocks)('modules/filosofica/lib/search.ts')
  const cards = BOOKS.map(b => toCardBook({ ...b, description: 'larga', subjects: ['QD'] }))
  assert.equal(cards[0].genre, 'Filosofía')
  assert.equal(cards[0].collection, 'antigua')
  assert.equal(cards[0].year, 1988)
  assert.deepEqual(ids(filterBooks(cards, 'politica 1958')), ['prod_2'])
  assert.deepEqual(ids(filterBooks(cards, 'filosofia antigua')), ['prod_1'])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const isSegundazo = process.cwd().endsWith('/segundazo')

const entries = [
  { productId: 'p1', title: 'Libro uno', author: 'Ana', href: '/producto/uno', coverUrl: 'cover.jpg', color: '#111', fg: '#fff', price: 25000, localVariantId: 'local_1', variantId: 'used_1', origin: 'local', stage: 'local', interestAllowed: true, leadDays: 1, count: 1, notify: true },
  { productId: 'p2', title: 'Libro dos', author: '', href: null, color: '#ddd', fg: '#111', price: null, localVariantId: null, variantId: null, origin: 'import', stage: 'camino', interestAllowed: true, leadDays: 5, count: 4, notify: false },
  { productId: 'p3', title: 'Libro tres', author: 'Sol', href: '/producto/tres', color: '#eee', fg: '#222', price: 0, localVariantId: null, variantId: null, origin: 'import', stage: 'evaluacion', interestAllowed: true, count: 0, notify: false },
]

const visit = (node, predicate, out = []) => {
  if (Array.isArray(node)) { for (const child of node) visit(child, predicate, out); return out }
  if (!React.isValidElement(node)) return out
  if (typeof node.type === 'function') return visit(node.type(node.props), predicate, out)
  if (predicate(node)) out.push(node)
  visit(node.props.children, predicate, out)
  return out
}

const setup = ({ saved = new Set(['p1', 'p2', 'p3']), interest = new Map([['p1', true], ['p2', false], ['p3', false]]), known = true, effects = true, addFails = false, pending = false } = {}) => {
  const calls = [], writes = [], transitions = []
  const state = { known, saved, interest }
  const wishlist = {
    state,
    seed: value => calls.push(['seed', value]),
    isSaved: id => saved.has(id), isInterested: id => interest.has(id),
    countFor: id => id === 'p1' ? 1 : id === 'p2' ? 7 : 0,
    setNotify: (...args) => calls.push(['notify', ...args]), toggleInterest: (...args) => calls.push(['toggle', ...args]),
    isPending: () => pending, register: book => calls.push(['register', book.id]),
  }
  const mockReact = {
    ...React,
    useEffect: fn => { if (effects) fn() }, useMemo: fn => fn(), useRef: value => ({ current: value }), useId: () => 'check-id',
    useState: initial => [initial, value => writes.push(value)],
    useTransition: () => [pending, fn => transitions.push(Promise.resolve().then(fn))],
  }
  const mocks = {
    react: mockReact,
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '@lib/data/cart': { addToCart: async value => { calls.push(['cart', value]); if (addFails) throw new Error('full') } },
    '../../components/SaveButton': { __esModule: true, default: ({ book }) => h('button', { 'data-save': book.id }, 'save') },
    '../../components/OriginTag': { __esModule: true, default: props => h('i', { 'data-origin': props.origin, 'data-stage': props.importStage }, 'origin') },
    '../../components/InterestButton': { __esModule: true, default: ({ book }) => h('button', { 'data-interest': book.id }, 'interest'), readers: value => `${value} lector${value === 1 ? '' : 'es'}` },
    '../../lib/wishlist-store': { useWishlist: () => wishlist },
    '../../lib/util': { fmtCOP: value => `COP ${value}` },
    '@lib/wishlist-config': { INTEREST_COUNT_DISPLAY: 'always' },
  }
  const loader = createLoader(mocks)
  return { loader, calls, writes, transitions, state }
}

test('saved account list maps books, covers images and fallbacks, filters and paginates', async () => {
  let x = setup()
  const module = x.loader('modules/literaria/templates/account/AccountSaved.tsx')
  const mapped = module.wishBookOf(entries[0])
  assert.equal(mapped.id, 'p1')
  assert.equal(mapped.title, 'Libro uno')
  const tree = module.AccountSaved({ entries, countryCode: 'co', prevHref: '/saved?page=1', nextHref: '/saved?page=3' })
  const html = await renderHtml(tree)
  assert.match(html, /Guardados.*3/)
  assert.match(html, /src="cover.jpg"/)
  assert.match(html, /Libro dos/)
  assert.match(html, /href="\/producto\/uno"/)
  assert.match(html, /COP 25000/)
  assert.match(html, /COP 0/)
  assert.match(html, /← Anterior/)
  assert.match(html, /Siguiente →/)
  assert.ok(x.calls.some(call => call[0] === 'seed'))
  assert.equal((html.match(/class="wl-list__item"/g) || []).length, 3)

  x = setup({ saved: new Set() })
  const empty = x.loader('modules/literaria/templates/account/AccountSaved.tsx').AccountSaved({ entries, countryCode: 'co', prevHref: null, nextHref: null })
  const emptyHtml = await renderHtml(empty)
  assert.match(emptyHtml, /Aún no has guardado libros/)
  assert.match(emptyHtml, /Explorar el catálogo/)
  assert.doesNotMatch(emptyHtml, /wl-list__pages/)

  x = setup({ known: false, effects: false, saved: new Set() })
  const unknown = x.loader('modules/literaria/templates/account/AccountSaved.tsx').AccountSaved({ entries, countryCode: 'co', prevHref: null, nextHref: null })
  assert.equal((await renderHtml(unknown).then(value => value.match(/class="wl-list__item"/g) || [])).length, 3)
})

test('saved local add action reports success, pending and failure without changing production', async () => {
  for (const [addFails, expected] of [[false, 'added'], [true, 'error']]) {
    const x = setup({ addFails })
    const module = x.loader('modules/literaria/templates/account/AccountSaved.tsx')
    const tree = module.AccountSaved({ entries: [entries[0]], countryCode: 'co', prevHref: null, nextHref: null })
    const button = visit(tree, node => node.type === 'button' && node.props.className === 'wl-list__add')[0]
    assert.ok(button)
    button.props.onClick()
    await Promise.all(x.transitions)
    assert.ok(x.calls.some(call => call[0] === 'cart' && call[1].quantity === 1))
    assert.ok(x.writes.includes(expected))
  }
  const x = setup({ pending: true })
  const module = x.loader('modules/literaria/templates/account/AccountSaved.tsx')
  const html = await renderHtml(module.AccountSaved({ entries: [entries[0]], countryCode: 'co', prevHref: null, nextHref: null }))
  assert.match(html, /Añadiendo…/)
  assert.match(html, /aria-busy="true"/)
})

if (!isSegundazo) test('interest account list renders every stage, counts and interactive controls', async () => {
  const x = setup()
  const module = x.loader('modules/literaria/templates/account/AccountImportInterest.tsx')
  const tree = module.AccountImportInterest({ entries, prevHref: '/interest?page=1', nextHref: '/interest?page=3' })
  const html = await renderHtml(tree)
  assert.match(html, /Quiero que lo traigan.*3/)
  assert.match(html, /01/)
  assert.match(html, /02/)
  assert.match(html, /03/)
  assert.match(html, /Etapa: Disponible/)
  assert.match(html, /Etapa: En camino/)
  assert.match(html, /Etapa: En evaluación/)
  assert.match(html, /1 lector.*interesado/)
  assert.match(html, /7 lectores.*interesados/)
  assert.doesNotMatch(html, /0 lectores/)
  assert.ok(x.calls.filter(call => call[0] === 'register').length >= 3)
  const checkbox = visit(tree, node => node.type === 'input' && node.props.type === 'checkbox')[0]
  checkbox.props.onChange({ target: { checked: false } })
  const remove = visit(tree, node => node.type === 'button' && node.props.className === 'wl-list__remove')[0]
  const target = { id: 'remove' }
  remove.props.onClick({ currentTarget: target })
  assert.ok(x.calls.some(call => call[0] === 'notify' && call[1] === 'p1' && call[2] === false))
  assert.ok(x.calls.some(call => call[0] === 'toggle' && call[2] === target))

  const emptySetup = setup({ interest: new Map() })
  const emptyModule = emptySetup.loader('modules/literaria/templates/account/AccountImportInterest.tsx')
  const emptyHtml = await renderHtml(emptyModule.AccountImportInterest({ entries, prevHref: null, nextHref: null }))
  assert.match(emptyHtml, /Aún no has marcado libros/)
})

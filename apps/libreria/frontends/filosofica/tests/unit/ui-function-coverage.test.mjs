import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'

const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const walk = (node, visit) => {
  if (Array.isArray(node)) return node.forEach(child => walk(child, visit))
  if (!React.isValidElement(node)) return
  visit(node)
  React.Children.forEach(node.props.children, child => walk(child, visit))
}
const findAll = (node, predicate) => {
  const found = []
  walk(node, child => { if (predicate(child)) found.push(child) })
  return found
}
const link = ({ href, children, ...props }) => h('a', { href, ...props }, children)

test('search overlay executes dismissal, form, query, clear and result actions', () => {
  const writes = [], pushes = [], closes = [], searches = []
  let stateIndex = 0
  const values = [
    { books: [{ id: 'p1', slug: 'libro', title: 'Libro Bogotá', isbn: '978', author: 'Ana', publisher: 'Sur', genre: 'Ensayo', year: 2026, price: 45000, color: '#fff', fg: '#000' }], authors: [{ slug: 'ana', name: 'Ana', country: 'CO' }], publishers: [{ slug: 'sur', name: 'Sur', city: 'Bogotá' }] },
    false, 'ana', 0,
  ]
  const Overlay = createLoader({
    react: { ...React, useState: initial => { const index = stateIndex++; return [values[index] ?? initial, value => writes.push([index, value])] }, useEffect() {}, useMemo: fn => fn(), useRef: () => ({ current: null }) },
    'next/link': { __esModule: true, default: link },
    'next/navigation': { useRouter: () => ({ push: value => pushes.push(value) }) },
    './FrequentSearches': { __esModule: true, default: () => null, recordSearch: value => searches.push(value) },
    './CoverArtwork': { __esModule: true, default: ({ children }) => h('span', null, children) },
    '../lib/util': { fmtCOP: value => `COP ${value}`, isbnScore: () => 0, norm: value => String(value || '').toLowerCase() },
    '../lib/use-modal': { useModal() {} }, '../lib/wishlist-store': { toWishBook: value => value },
    './SaveButton': { __esModule: true, default: () => h('button', null, 'Guardar') },
  })('modules/literaria/components/SearchOverlay.tsx').default
  const tree = Overlay({ open: true, onClose: () => closes.push('close') })
  const outer = findAll(tree, node => node.props.className === 'search')[0]
  const inner = findAll(tree, node => node.props.className === 'search__inner')[0]
  outer.props.onClick()
  let stopped = false
  inner.props.onClick({ stopPropagation: () => { stopped = true } })
  assert.equal(stopped, true)
  const form = findAll(tree, node => node.type === 'form')[0]
  let prevented = false
  form.props.onSubmit({ preventDefault: () => { prevented = true } })
  assert.equal(prevented, true)
  const input = findAll(tree, node => node.type === 'input')[0]
  input.props.onChange({ target: { value: 'nueva' } })
  findAll(tree, node => node.props['aria-label'] === 'Limpiar búsqueda')[0].props.onClick()
  findAll(tree, node => node.props.href === '/autor/ana')[0].props.onClick()
  assert.ok(pushes.some(value => value === '/busqueda?q=ana'))
  assert.deepEqual(searches, ['ana'])
  assert.ok(writes.some(([, value]) => value === 'nueva') && writes.some(([, value]) => value === ''))
  assert.ok(closes.length >= 3)
})

test('footer search dispatches overlay events and submits direct searches', () => {
  const pushed = [], closed = [], events = [], effects = []
  const previous = { window: globalThis.window, CustomEvent: globalThis.CustomEvent }
  globalThis.window = { dispatchEvent: event => events.push(event) }
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail } }
  try {
    const Footer = createLoader({
      react: { ...React, useState: initial => [initial, () => {}], useEffect: fn => effects.push(fn) },
      'next/navigation': { useRouter: () => ({ push: value => pushed.push(value) }) },
      './FrequentSearches': { __esModule: true, default: ({ onSearch }) => h('button', { 'data-frequent': true, onClick: () => onSearch('poesía') }) },
    })('modules/literaria/components/FooterSearch.tsx').default
    let tree = Footer({ trigger: true })
    findAll(tree, node => node.props['aria-label'] === 'Abrir buscador')[0].props.onClick()
    findAll(tree, node => typeof node.props.onSearch === 'function')[0].props.onSearch('poesía')
    assert.equal(events[0].type, 'literaria:open-search')
    assert.equal(events[0].detail, '')
    assert.equal(pushed[0], '/busqueda?q=poes%C3%ADa')
    tree = Footer({ overlay: true, onClose: () => closed.push(true), initialQuery: 'ensayo' })
    const form = findAll(tree, node => node.type === 'form')[0]
    form.props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: () => ({ value: 'ciencia ficción' }) } })
    assert.equal(pushed.at(-1), '/busqueda?q=ciencia%20ficci%C3%B3n')
    assert.equal(closed.length, 1)
  } finally { Object.assign(globalThis, previous) }
})

test('quote carousel interaction handlers update hover and focus state', () => {
  const writes = []
  let index = 0
  const states = [0, false, false, false, true]
  const Carousel = createLoader({ react: { ...React, useState: initial => { const current = index++; return [states[current] ?? initial, value => writes.push([current, value])] }, useEffect() {} } })('modules/literaria/templates/home/QuoteCarousel.tsx').default
  const tree = Carousel({ title: 'Libro', quotes: [{ id: 'q1', content: 'Uno' }, { id: 'q2', content: 'Dos' }] })
  tree.props.onMouseEnter()
  tree.props.onMouseLeave()
  tree.props.onFocus()
  tree.props.onBlur({ currentTarget: { contains: () => false }, relatedTarget: {} })
  assert.deepEqual(writes, [[2, true], [2, false], [3, true], [3, false]])
})

test('navigation handles Escape and both search entry points', () => {
  const searches = [], writes = [], listeners = new Map()
  let stateIndex = 0
  const states = [true, '/catalogo', true]
  const previousDocument = globalThis.document
  globalThis.document = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) }
  try {
    const Nav = createLoader({
      react: { ...React, useState: initial => { const current = stateIndex++; return [states[current] ?? initial, value => writes.push([current, typeof value === 'function' ? value(states[current]) : value])] }, useEffect: fn => { fn() }, useRef: () => ({ current: { focus: () => writes.push(['focus']) } }) },
      '@lib/store-brand': { storeName: 'Marca' }, 'next/link': { __esModule: true, default: link },
      'next/navigation': { usePathname: () => '/catalogo' }, '../lib/wishlist-store': { useWishlist: () => ({ signedIn: true, state: { saved: new Set(['p1']) } }) },
    })('modules/literaria/components/Nav.tsx').default
    const tree = Nav({ cartCount: 2, onSearch: opener => searches.push(opener) })
    listeners.get('keydown')({ key: 'Escape' })
    for (const button of findAll(tree, node => node.props['aria-label'] === 'Buscar')) button.props.onClick({ currentTarget: button })
    assert.equal(searches.length, 2)
    assert.ok(writes.some(([, value]) => value === false))
    assert.ok(writes.some(value => value[0] === 'focus'))
  } finally { globalThis.document = previousDocument }
})

test('add-to-cart quantity controls and submission call their owned handlers', async () => {
  const writes = [], transitions = [], adds = []
  let stateIndex = 0
  const AddToCart = createLoader({
    react: { ...React, useState: initial => { const current = stateIndex++; return [initial, value => writes.push([current, typeof value === 'function' ? value(initial) : value])] }, useEffect() {}, useMemo: fn => fn(), useTransition: () => [false, fn => transitions.push(Promise.resolve(fn()))] },
    '@lib/data/cart': { addToCart: async payload => adds.push(payload) }, '../../components/ImportPriceReference': { __esModule: true, default: () => null },
    '../../components/SaveButton': { __esModule: true, default: () => null }, '../../components/OriginTag': { __esModule: true, default: () => null }, '../../components/InterestButton': { __esModule: true, default: () => null },
    '../../lib/wishlist-store': { toWishBook: value => value }, '../../lib/delivery': { bookDelivery: () => ({ inStock: true, label: 'Disponible', detail: 'Entrega' }) },
    '../../lib/util': { fmtCOP: value => `COP ${value}` },
  })('modules/literaria/templates/pdp/AddToCart.tsx').default
  const book = { id: 'p1', title: 'Libro', variantId: 'variant-1', stock: 4, allowBackorder: false, price: 50000, origin: 'local' }
  const tree = AddToCart({ book, countryCode: 'co' })
  findAll(tree, node => node.props['aria-label'] === 'Disminuir cantidad')[0].props.onClick()
  findAll(tree, node => node.props['aria-label'] === 'Aumentar cantidad')[0].props.onClick()
  findAll(tree, node => node.props.className === 'pdp__add')[0].props.onClick()
  await Promise.all(transitions)
  assert.deepEqual(adds, [{ variantId: 'variant-1', quantity: 1, countryCode: 'co' }])
  assert.ok(writes.some(([, value]) => value === true))
})

test('wishlist fallback selectors and reducer callbacks remain safe before a provider mounts', async () => {
  let context
  const mod = createLoader({
    react: { ...React, createContext: value => (context = { value, Provider: props => props.children }), useContext: value => value.value },
    'next/navigation': { usePathname: () => '/', useRouter: () => ({ replace() {} }) },
    '@lib/data/wishlist': { addToWishlist: async () => ({ ok: true }), removeFromWishlist: async () => ({ ok: true }), setInterestNotify: async () => ({ ok: true }), getInterestCounts: async () => ({}), startWishlistLogin: async () => {}, saveBook: async () => ({ ok: true }), unsaveBook: async () => ({ ok: true }) },
    '@lib/wishlist-config': { INTEREST_COUNT_DISPLAY: 'always', INTEREST_ENABLED: true, WISHLIST_MODEL: 'C' },
    './opener-tracker': { createOpenerTracker: () => ({ capture() {} }), restoreOnClose() {} }, '../components/WishModal': { __esModule: true, default: () => null }, '../components/Toast': { __esModule: true, default: () => null },
  })('modules/literaria/lib/wishlist-store.tsx')
  assert.ok(context)
  const value = mod.useWishlist()
  assert.equal(value.isSaved('p1'), false)
  if (value.isInterested) assert.equal(value.isInterested('p1'), false)
  if (value.isPending) assert.equal(value.isPending.length === 1 ? value.isPending('p1') : value.isPending('saved', 'p1'), false)
  if (value.countFor) assert.equal(value.countFor('p1'), null)
  for (const name of ['register', 'seed', 'requestCounts', 'toggleSave', 'toggleInterest', 'setNotify', 'justSaved', 'closeModal', 'showToast']) value[name]?.({ id: 'p1', title: 'Libro' })
  await value.login({ id: 'p1', title: 'Libro' }, 'saved', true)
  let state = mod.emptyWishlistState()
  state = mod.wishlistReducer(state, { type: 'start', list: 'interest', id: 'p1', on: true, notify: true })
  assert.equal(state.interest.has('p1'), true)
})

test('book media components load videos and expose file, embed and deferred states', async () => {
  const writes = []
  let Player = createLoader({ react: { ...React, useState: () => [false, value => writes.push(value)] } })('modules/literaria/components/BookVideoPlayer.tsx').default
  let tree = Player({ video: { id: 'v1', title: 'Entrevista', kind: 'file', url: 'https://video.test/file.mp4' } })
  findAll(tree, node => node.props['aria-label'] === 'Cargar video: Entrevista')[0].props.onClick()
  assert.deepEqual(writes, [true])
  Player = createLoader({ react: { ...React, useState: () => [true, () => {}] } })('modules/literaria/components/BookVideoPlayer.tsx').default
  assert.equal(findAll(Player({ video: { title: 'Archivo', kind: 'file', url: '/file.mp4' } }), node => node.type === 'video').length, 1)
  assert.equal(findAll(Player({ video: { title: 'Canal', kind: 'youtube', url: 'https://youtu.be/x', embed_url: 'https://youtube.test/embed/x' } }), node => node.type === 'iframe').length, 1)
  const Videos = createLoader({
    '../lib/book-videos': { getBookVideos: async () => [{ id: 'v1', title: 'Uno' }, { id: 'v2', title: 'Dos' }] },
    './BookVideoPlayer': { __esModule: true, default: ({ video }) => h('i', { 'data-video': video.id }) },
  })('modules/literaria/components/BookVideos.tsx').default
  const html = await renderHtml(await Videos({ productId: 'p1' }))
  assert.equal((html.match(/data-video/g) || []).length, 2)
})

test('book cards, images, wishlist buttons and toasts execute local UI callbacks', async () => {
  const row = { getBoundingClientRect: () => ({ left: 20 }) }, cover = { style: {} }
  let refIndex = 0
  const BookRow = createLoader({
    react: { ...React, useRef: () => ({ current: refIndex++ === 0 ? row : cover }) }, '@lib/store-brand': { storeName: 'Marca' }, '@lib/wishlist-config': { WISHLIST_MODEL: 'A' },
    'next/link': { __esModule: true, default: link }, './CoverArtwork': { __esModule: true, default: ({ children }) => h('span', null, children) },
    '../lib/util': { fmtCOP: value => String(value), padNum: value => String(value) }, '../lib/wishlist-store': { toWishBook: value => value },
    './SaveButton': { __esModule: true, default: () => null }, './InterestButton': { __esModule: true, default: () => null },
  })('modules/literaria/components/BookRow.tsx').default
  const book = { id: 'p1', slug: 'libro', title: 'Libro', author: 'Ana', country: 'CO', year: 2026, pages: 100, price: 50000, color: '#fff', fg: '#000' }
  const rowTree = BookRow({ book, index: 0 })
  findAll(rowTree, node => node.type === 'article')[0].props.onMouseMove({ clientX: 55 })
  assert.equal(cover.style.left, '35px')

  const coverWrites = []
  const Cover = createLoader({ react: { ...React, useState: () => [undefined, value => coverWrites.push(value)] }, '../lib/cover-image': { coverImage: () => ({ src: '/optimized.jpg' }) } })('modules/literaria/components/CoverArtwork.tsx').default
  findAll(Cover({ book: { coverUrl: '/original.jpg', title: 'Libro' }, children: 'fallback' }), node => node.type === 'img')[0].props.onError()
  assert.deepEqual(coverWrites, ['/original.jpg'])

  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true })
  try {
    const frequent = createLoader({})('modules/literaria/components/FrequentSearches.tsx')
    frequent.recordSearch('poesía')
    frequent.recordSearch(' x ')
    await Promise.resolve()
  } finally { globalThis.fetch = previousFetch }

  const imageWrites = []
  const ImageSlot = createLoader({ react: { ...React, useState: () => [false, value => imageWrites.push(value)] } })('modules/literaria/components/ImageSlot.tsx').default
  findAll(ImageSlot({ src: '/ana.jpg', alt: 'Ana', shape: 'circle' }), node => node.type === 'img')[0].props.onError()
  assert.deepEqual(imageWrites, [true])

  const actions = []
  const Save = createLoader({
    react: { ...React, useEffect: fn => fn() }, '../lib/wishlist-store': { useWishlist: () => ({ isSaved: () => false, isPending: () => false, toggleSave: (...args) => actions.push(['toggle', ...args]), register: value => actions.push(['register', value]) }) },
  })('modules/literaria/components/SaveButton.tsx').default
  let prevented = false, stopped = false
  findAll(Save({ book, variant: 'row' }), node => node.type === 'button')[0].props.onClick({ preventDefault: () => { prevented = true }, stopPropagation: () => { stopped = true }, currentTarget: { id: 'save' } })
  assert.equal(prevented && stopped, true)
  assert.ok(actions.some(([name]) => name === 'toggle'))

  const dismissed = []
  const Toast = createLoader({ 'next/link': { __esModule: true, default: link } })('modules/literaria/components/Toast.tsx').default
  const toastTree = Toast({ toasts: [{ id: 1, message: 'Listo', href: '/account', linkLabel: 'Ver' }], onDismiss: id => dismissed.push(id) })
  findAll(toastTree, node => node.props.href === '/account')[0].props.onClick()
  findAll(toastTree, node => node.props['aria-label'] === 'Cerrar aviso')[0].props.onClick()
  assert.deepEqual(dismissed, [1, 1])
})

test('account logout and shipping popup close buttons invoke their actions', async () => {
  const signouts = [], closed = []
  const icon = () => h('i')
  const AccountNav = createLoader({
    'next/navigation': { usePathname: () => '/account', useParams: () => ({ countryCode: 'co' }) }, '@lib/data/customer': { signout: async value => signouts.push(value) },
    '@medusajs/icons': { ArrowRightOnRectangle: icon }, '@modules/common/components/ui': { clx: (...values) => values.filter(Boolean).join(' ') },
    '@modules/common/components/localized-client-link': { __esModule: true, default: link }, '@modules/common/icons/chevron-down': { __esModule: true, default: icon },
    '@modules/common/icons/map-pin': { __esModule: true, default: icon }, '@modules/common/icons/package': { __esModule: true, default: icon }, '@modules/common/icons/user': { __esModule: true, default: icon },
  })('modules/account/components/account-nav/index.tsx').default
  const accountTree = AccountNav({ customer: { first_name: 'Ana' } })
  await findAll(accountTree, node => node.props['data-testid'] === 'logout-button')[0].props.onClick()
  assert.deepEqual(signouts, ['co'])

  const Shipping = createLoader({
    react: { ...React, useState: () => [false, value => closed.push(value)] }, '@lib/util/money': { convertToLocale: ({ amount }) => String(amount) }, '@medusajs/icons': { CheckCircleSolid: icon, XMark: icon },
    '@modules/common/components/localized-client-link': { __esModule: true, default: link }, '@modules/common/components/ui': { Button: ({ children, ...props }) => h('button', props, children), clx: (...values) => values.filter(value => typeof value === 'string').join(' ') },
  })('modules/shipping/components/free-shipping-price-nudge/index.tsx').default
  const popupElement = Shipping({ variant: 'popup', cart: { item_total: 50, currency_code: 'cop' }, shippingOptions: [{ id: 'ship', calculated_price: { calculated_amount: 0 }, prices: [{ amount: 0, currency_code: 'cop', price_rules: [{ attribute: 'item_total', operator: 'gte', value: '100' }] }] }] })
  const popupTree = popupElement.type(popupElement.props)
  findAll(popupTree, node => node.props.onClick)[0].props.onClick()
  assert.deepEqual(closed, [true])
})

test('catalog filter reset and route error boundary expose their recovery actions', () => {
  const writes = []
  let stateIndex = 0
  const stateValues = ['curated', 'grid', { genre: 'Ensayo', publisher: 'Todos', format: 'Todos' }, 8, false, null]
  const Collection = createLoader({
    react: { ...React, useState: initial => { const index = stateIndex++; return [stateValues[index] ?? initial, value => writes.push([index, value])] }, useMemo: fn => fn(), useCallback: fn => fn, useRef: initial => ({ current: initial }), useEffect() {}, useLayoutEffect() {} },
    '@lib/store-brand': { storeName: 'Marca' }, '@lib/wishlist-config': { WISHLIST_MODEL: 'A' }, 'next/link': { __esModule: true, default: link },
    '../../components/CoverArtwork': { __esModule: true, default: ({ children }) => h('span', null, children) }, '../../components/BookRow': { __esModule: true, default: () => null },
    '../../components/SaveButton': { __esModule: true, default: () => null }, '../../components/InterestButton': { __esModule: true, default: () => null },
    '../../lib/util': { fmtCOP: value => String(value), padNum: value => String(value) }, '../../lib/wishlist-store': { toWishBook: value => value },
  })('modules/literaria/templates/collection/CollectionView.tsx').default
  const book = { id: 'p1', slug: 'libro', title: 'Libro', author: 'Ana', genre: 'Ensayo', publisher: 'Sur', format: 'Tapa dura', price: 50000, color: '#fff', fg: '#000' }
  const tree = Collection({ collection: { slug: 'todos', short: 'Todos' }, collectionIndex: 0, books: [book], authorCount: 1, publisherCount: 1, blurb: 'Catálogo', isCatalog: true })
  const filterElement = findAll(tree, node => node.type?.name === 'FilterBar')[0]
  const filterTree = filterElement.type(filterElement.props)
  findAll(filterTree, node => node.props.className === 'col-filters__clear')[0].props.onClick()
  assert.ok(writes.some(([index, value]) => index === 2 && value.genre === 'Todos'))

  const resets = []
  const MainError = createLoader({ '@modules/literaria/components/ErrorPage': { __esModule: true, default: props => h('button', { onClick: props.reset }, 'Reintentar') } })('app/[countryCode]/(main)/error.tsx').default
  const errorElement = MainError({ error: new Error('private'), reset: () => resets.push(true) })
  errorElement.type(errorElement.props).props.onClick()
  assert.deepEqual(resets, [true])
})

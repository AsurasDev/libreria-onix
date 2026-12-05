import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const findAll = (node, type, out = []) => {
  if (!node || typeof node !== 'object') return out
  if (node.type === type) out.push(node)
  React.Children.forEach(node.props?.children, child => findAll(child, type, out))
  return out
}

test('remaining common icons render accessible SVG defaults and custom attributes', async () => {
  const loader = createLoader({})
  const names = ['x', 'user', 'spinner', 'map-pin', 'eye', 'eye-off', 'chevron-up-down', 'back']
  for (const name of names) {
    const Icon = loader(`modules/common/icons/${name}.tsx`).default
    let html = await renderHtml(h(Icon, { 'aria-label': name }))
    assert.match(html, /<svg/); assert.match(html, /aria-label=/); assert.match(html, /currentColor/)
    html = await renderHtml(h(Icon, { size: 29, color: 'tomato', className: name }))
    assert.match(html, /width="29"/); assert.match(html, /tomato/); assert.match(html, new RegExp(`class="${name}"`))
  }
})

test('remaining order/cart skeletons render their complete placeholder structures', async () => {
  const loader = createLoader({})
  for (const path of [
    'modules/skeletons/components/skeleton-order-information/index.tsx',
    'modules/skeletons/components/skeleton-line-item/index.tsx',
    'modules/skeletons/components/skeleton-cart-item/index.tsx',
    'modules/skeletons/components/skeleton-cart-totals/index.tsx',
  ]) {
    const Component = loader(path).default
    const html = await renderHtml(h(Component))
    assert.match(html, /bg-gray-(100|200)/); assert.ok(html.length > 250, path)
  }
})

test('product rail queries priced collection products and renders links/previews or null', async () => {
  const calls = []
  const setup = products => createLoader({
    '@lib/data/products': { listProducts: async args => { calls.push(args); return { response: { products } } } },
    '@modules/common/components/ui': { Text: ({ children, ...props }) => h('span', props, children) },
    '@modules/common/components/interactive-link': { __esModule: true, default: ({ href, children }) => h('a', { href }, children) },
    '@modules/products/components/product-preview': { __esModule: true, default: props => h('article', { 'data-product': props.product.id, 'data-region': props.region.id, 'data-featured': props.isFeatured }) },
  })('modules/home/components/featured-products/product-rail/index.tsx').default
  const collection = { id: 'col', handle: 'poesia', title: 'Poesía' }, region = { id: 'reg' }
  let Rail = setup([{ id: 'p1' }, { id: 'p2' }])
  let html = await renderHtml(await Rail({ collection, region }))
  assert.deepEqual(calls[0], { regionId: 'reg', queryParams: { collection_id: 'col', fields: '*variants.calculated_price' } })
  assert.match(html, /href="\/collections\/poesia"/); assert.equal((html.match(/data-product/g) || []).length, 2); assert.match(html, /data-featured="true"/)
  Rail = setup(null); assert.equal(await Rail({ collection, region }), null)
})

test('locale actions read/write cookies, update carts and revalidate present cache tags', async () => {
  const sets = [], updates = [], tags = []
  const jar = { get: key => key === '_medusa_locale' ? { value: 'es' } : undefined, set: (...args) => sets.push(args) }
  const loader = createLoader({
    '@lib/config': { sdk: { store: { cart: { update: async (...args) => updates.push(args) } } } },
    'next/cache': { revalidateTag: tag => tags.push(tag) }, 'next/headers': { cookies: async () => jar },
    './cookies': { getCartId: async () => 'cart', getAuthHeaders: async () => ({ authorization: 'token' }), getCacheTag: async key => key === 'categories' ? null : `tag-${key}` },
  })
  const actions = loader('lib/data/locale-actions.ts')
  assert.equal(await actions.getLocale(), 'es')
  await actions.setLocaleCookie('en'); assert.equal(sets[0][0], '_medusa_locale'); assert.equal(sets[0][1], 'en'); assert.equal(sets[0][2].sameSite, 'strict')
  assert.equal(await actions.updateLocale('fr'), 'fr'); assert.deepEqual(updates[0], ['cart', { locale: 'fr' }, {}, { authorization: 'token' }]); assert.deepEqual(tags, ['tag-carts', 'tag-products', 'tag-collections'])
  const noCookie = createLoader({ 'next/headers': { cookies: async () => { throw new Error('no') } }, '@lib/config': { sdk: {} }, 'next/cache': { revalidateTag() {} }, './cookies': {} })('lib/data/locale-actions.ts')
  assert.equal(await noCookie.getLocale(), null)
})

test('Google button starts checkout-aware login and exposes pending copy', async () => {
  for (const pending of [false, true]) {
    const calls = [], transitions = []
    const Button = createLoader({
      react: { ...React, useTransition: () => [pending, fn => { transitions.push(true); fn() }] },
      '@lib/data/customer': { signInWithGoogle: value => calls.push(value) },
    })('modules/account/components/google-button/index.tsx').default
    const tree = Button({ label: 'Google propio', checkout: true })
    findAll(tree, 'button')[0].props.onClick()
    assert.deepEqual(calls, [true]); assert.equal(transitions.length, 1)
    const html = await renderHtml(tree); assert.match(html, pending ? /Redirigiendo/ : /Google propio/); assert.equal(html.includes('disabled=""'), pending)
  }
})

test('main layout derives cart/account/list state and absorbs customer failures', async () => {
  const setup = ({ customer, fail = false }) => createLoader({
    '@lib/data/cart': { retrieveCart: async () => ({ items: [{ quantity: 2 }, { quantity: undefined }] }) },
    '@lib/data/customer': { retrieveCustomer: async () => { if (fail) throw new Error('offline'); return customer } }, '@lib/data/wishlist': { getWishlistIds: async () => ['p1'] },
    '@lib/util/env': { getSiteURL: () => 'https://example.test' },
    '@modules/literaria/components/Shell': { __esModule: true, default: ({ children, ...props }) => h('main', { 'data-count': props.cartCount, 'data-customer': props.customer?.firstName || 'none', 'data-wishlist': props.wishlistIds?.join(',') || 'none' }, children) },
    '@modules/literaria/components/Footer': { __esModule: true, default: () => h('footer') },
  })('app/[countryCode]/(main)/layout.tsx')
  let x = setup({ customer: { has_account: true, first_name: 'Ana' } }); assert.equal(x.metadata.metadataBase.href, 'https://example.test/')
  let html = await renderHtml(await x.default({ children: h('b', null, 'Página'), params: Promise.resolve({ countryCode: 'co' }) })); assert.match(html, /data-count="2"/); assert.match(html, /data-customer="Ana"/); assert.match(html, /data-wishlist="p1"/)
  x = setup({ customer: { has_account: false } }); html = await renderHtml(await x.default({ children: 'x', params: Promise.resolve({ countryCode: 'co' }) })); assert.match(html, /data-customer="none"/); assert.match(html, /data-wishlist="none"/)
  x = setup({ fail: true }); html = await renderHtml(await x.default({ children: 'x', params: Promise.resolve({ countryCode: 'co' }) })); assert.match(html, /data-customer="none"/)
})

test('checkout form handles absent dependencies and composes all four steps', async () => {
  const setup = ({ shipping = [], payment = [] } = {}) => createLoader({
    '@lib/data/fulfillment': { listCartShippingMethods: async () => shipping }, '@lib/data/payment': { listCartPaymentMethods: async () => payment },
    '@modules/checkout/components/addresses': { __esModule: true, default: props => h('i', { 'data-address': props.cart.id, 'data-customer': props.customer?.id }) },
    '@modules/checkout/components/payment': { __esModule: true, default: props => h('i', { 'data-payment': props.availablePaymentMethods.length }) },
    '@modules/checkout/components/review': { __esModule: true, default: props => h('i', { 'data-review': props.cart.id }) },
    '@modules/checkout/components/shipping': { __esModule: true, default: props => h('i', { 'data-shipping': props.availableShippingMethods.length }) },
  })('modules/checkout/templates/checkout-form/index.tsx').default
  assert.equal(await setup()({ cart: null, customer: null }), null)
  assert.equal(await setup({ shipping: null, payment: [] })({ cart: { id: 'c', region: {} }, customer: null }), null)
  const html = await renderHtml(await setup({ shipping: [{ id: 's' }], payment: [{ id: 'p' }] })({ cart: { id: 'c', region: { id: 'r' } }, customer: { id: 'u' } }))
  for (const name of ['address="c"', 'shipping="1"', 'payment="1"', 'review="c"']) assert.match(html, new RegExp(`data-${name}`))
})

test('variant data requires auth and returns fetched variants or safe null', async () => {
  const calls = []
  const setup = ({ auth = { authorization: 'x' }, fail = false } = {}) => createLoader({
    '@lib/config': { sdk: { client: { fetch: async (...args) => { calls.push(args); if (fail) throw new Error('no'); return { variant: { id: 'v' } } } } } },
    './cookies': { getAuthHeaders: async () => auth, getCacheOptions: async () => ({ tags: ['variants'] }) },
  })('lib/data/variants.ts').retrieveVariant
  assert.equal(await setup({ auth: null })('v'), null)
  assert.deepEqual(await setup()('v1'), { id: 'v' }); assert.equal(calls[0][0], '/store/product-variants/v1'); assert.equal(calls[0][1].cache, 'force-cache')
  assert.equal(await setup({ fail: true })('v2'), null)
})

test('search page supplies books, people and derived collections with catalog failure fallback', async () => {
  const seen = []
  const Page = createLoader({
    '@modules/literaria/templates/search/SearchView': { __esModule: true, default: props => { seen.push(props); return h('main', { 'data-books': props.books.length, 'data-authors': props.authors.length, 'data-publishers': props.publishers.length, 'data-collections': props.collections.length }) } },
    '@modules/literaria/lib/data': { listAllBooks: async country => { if (country === 'fail') throw new Error('no'); return [{ id: 'b' }] }, getAllAuthors: async () => [{ id: 'a' }], getAllPublishers: async () => [{ id: 'p' }] },
    '@modules/literaria/data/books': { collectionsFromBooks: books => books.map(() => ({ id: 'c' })) },
  })('app/[countryCode]/(main)/busqueda/page.tsx')
  assert.equal(Page.metadata.title, 'Búsqueda')
  let html = await renderHtml(await Page.default({ params: Promise.resolve({ countryCode: 'co' }) })); assert.match(html, /data-books="1"/); assert.match(html, /data-collections="1"/)
  html = await renderHtml(await Page.default({ params: Promise.resolve({ countryCode: 'fail' }) })); assert.match(html, /data-books="0"/); assert.match(html, /data-collections="0"/)
})

test('newsletter, login and global error expose their interactive recovery states', async () => {
  const writes = []
  const Newsletter = createLoader({ react: { ...React, useState: initial => [initial, value => writes.push(value)] } })('modules/literaria/templates/home/Newsletter.tsx').default
  let tree = Newsletter({ heading: 'Diario', note: 'Sin spam' }); let html = await renderHtml(tree); assert.match(html, /Diario/); assert.match(html, /Sin spam/)
  const input = findAll(tree, 'input')[0], form = findAll(tree, 'form')[0]; input.props.onChange({ target: { value: 'a@b.co' } }); let prevented = false; form.props.onSubmit({ preventDefault: () => { prevented = true } }); assert.equal(prevented, true); assert.deepEqual(writes, ['a@b.co'])
  const Login = createLoader({ '@lib/store-brand': { storeName: 'Marca' }, '@lib/data/login-errors': { loginErrorMessage: value => value === 'known' ? 'Error seguro' : null }, '@modules/account/components/google-button': { __esModule: true, default: props => h('button', { 'data-checkout': props.checkout }, props.label) } })('modules/account/templates/login-template.tsx').default
  html = await renderHtml(h(Login, { checkout: true, error: 'known' })); assert.match(html, /Error seguro/); assert.match(html, /Para comprar necesitas una cuenta/); assert.match(html, /data-checkout="true"/)
  html = await renderHtml(h(Login, { error: 'raw secret' })); assert.doesNotMatch(html, /raw secret|role="alert"/); assert.match(html, /consultar tus pedidos/)
  let resets = 0; const ErrorPage = createLoader({ '@lib/store-brand': { storeName: 'Marca' } })('app/global-error.tsx').default; tree = ErrorPage({ error: new Error('secret'), reset: () => resets++ }); findAll(tree, 'button')[0].props.onClick(); assert.equal(resets, 1); html = await renderHtml(tree); assert.match(html, /Algo salió mal/); assert.match(html, /href="\/coleccion\/todos"/); assert.doesNotMatch(html, /secret/)
})

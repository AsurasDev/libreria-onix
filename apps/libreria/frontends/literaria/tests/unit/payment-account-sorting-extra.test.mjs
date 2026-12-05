import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

test('Stripe wrapper validates configuration and provides Spanish Elements options', async () => {
  const elements = []
  const Wrapper = createLoader({
    '@stripe/react-stripe-js': { Elements: props => { elements.push(props); return h('section', { 'data-elements': true }, props.children) } },
  })('modules/checkout/components/payment-wrapper/stripe-wrapper.tsx').default
  const session = { data: { client_secret: 'cs_test' } }
  assert.throws(() => Wrapper({ paymentSession: session, stripePromise: Promise.resolve(null), children: 'x' }), /no está disponible/)
  assert.throws(() => Wrapper({ paymentSession: session, stripeKey: 'pk', stripePromise: null, children: 'x' }), /No se pudo cargar/)
  assert.throws(() => Wrapper({ paymentSession: { data: {} }, stripeKey: 'pk', stripePromise: Promise.resolve(null), children: 'x' }), /No se pudo iniciar/)
  const promise = Promise.resolve({})
  const html = await renderHtml(h(Wrapper, { paymentSession: session, stripeKey: 'pk', stripePromise: promise }, h('b', null, 'Contenido')))
  assert.match(html, /data-elements/); assert.match(html, /Contenido/)
  assert.equal(elements[0].stripe, promise)
  assert.deepEqual(elements[0].options, { locale: 'es', clientSecret: 'cs_test' })
})

test('payment wrapper initializes Stripe once and wraps only pending Stripe-like sessions', async () => {
  const oldKey = process.env.NEXT_PUBLIC_STRIPE_KEY
  const oldFallback = process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY
  const oldAccount = process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID
  const loads = []
  try {
    process.env.NEXT_PUBLIC_STRIPE_KEY = 'pk_test'
    delete process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY
    process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID = 'acct_1'
    const Wrapper = createLoader({
      '@stripe/stripe-js': { loadStripe: (...args) => { loads.push(args); return Promise.resolve({}) } },
      '@lib/constants': { isStripeLike: id => id?.includes('stripe') },
      './stripe-wrapper': { __esModule: true, default: props => h('section', { 'data-stripe': props.paymentSession.provider_id, 'data-key': props.stripeKey }, props.children) },
    })('modules/checkout/components/payment-wrapper/index.tsx').default
    assert.deepEqual(loads, [['pk_test', { stripeAccount: 'acct_1' }]])
    let html = await renderHtml(h(Wrapper, { cart: { payment_collection: { payment_sessions: [{ status: 'authorized', provider_id: 'stripe' }, { status: 'pending', provider_id: 'pp_stripe' }] } } }, 'Pagar'))
    assert.match(html, /data-stripe="pp_stripe"/); assert.match(html, /data-key="pk_test"/)
    html = await renderHtml(h(Wrapper, { cart: { payment_collection: { payment_sessions: [{ status: 'pending', provider_id: 'manual' }] } } }, 'Manual'))
    assert.doesNotMatch(html, /data-stripe/); assert.match(html, /Manual/)
  } finally {
    if (oldKey === undefined) delete process.env.NEXT_PUBLIC_STRIPE_KEY; else process.env.NEXT_PUBLIC_STRIPE_KEY = oldKey
    if (oldFallback === undefined) delete process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY; else process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY = oldFallback
    if (oldAccount === undefined) delete process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID; else process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID = oldAccount
  }
})

test('payment wrapper falls back safely when no publishable key exists', async () => {
  const oldKey = process.env.NEXT_PUBLIC_STRIPE_KEY
  const oldFallback = process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY
  try {
    delete process.env.NEXT_PUBLIC_STRIPE_KEY; delete process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY
    const Wrapper = createLoader({
      '@stripe/stripe-js': { loadStripe: () => { throw new Error('must not initialize') } },
      '@lib/constants': { isStripeLike: () => true },
      './stripe-wrapper': { __esModule: true, default: () => h('i', { 'data-stripe': true }) },
    })('modules/checkout/components/payment-wrapper/index.tsx').default
    const html = await renderHtml(h(Wrapper, { cart: { payment_collection: { payment_sessions: [{ status: 'pending', provider_id: 'stripe' }] } } }, 'Seguro'))
    assert.doesNotMatch(html, /data-stripe/); assert.match(html, /Seguro/)
  } finally {
    if (oldKey === undefined) delete process.env.NEXT_PUBLIC_STRIPE_KEY; else process.env.NEXT_PUBLIC_STRIPE_KEY = oldKey
    if (oldFallback === undefined) delete process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY; else process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY = oldFallback
  }
})

test('country select localizes region options and handles missing regions', async () => {
  const Native = React.forwardRef(({ children, placeholder, ...props }, ref) => h('select', { ref, 'data-placeholder': placeholder, ...props }, children))
  const Country = createLoader({ '@modules/common/components/native-select': { __esModule: true, default: Native } })('modules/checkout/components/country-select/index.tsx').default
  let html = await renderHtml(h(Country, { region: { countries: [{ iso_2: 'co', display_name: 'Colombia' }, { iso_2: '', display_name: 'Fallback' }] }, defaultValue: 'co', name: 'country' }))
  assert.match(html, /data-placeholder="País"/); assert.match(html, /value="co" selected=""/); assert.match(html, />Colombia</)
  assert.equal((html.match(/<option/g) || []).length, 2)
  html = await renderHtml(h(Country, { placeholder: 'Destino' }))
  assert.match(html, /data-placeholder="Destino"/); assert.equal((html.match(/<option/g) || []).length, 0)
})

test('account overview totals quantities and switches between last order and empty state', async () => {
  const Account = createLoader({ './OrderCard': { OrderCard: ({ order }) => h('article', { 'data-order': order.id }) } })('modules/literaria/templates/account/AccountOverview.tsx').AccountOverview
  let html = await renderHtml(h(Account, { customer: { id: 'c' }, addressCount: 2, orders: [{ id: 'o2', items: [{ quantity: 2 }, { quantity: 1 }] }, { id: 'o1', items: undefined }] }))
  assert.match(html, /account-stat__num">2</); assert.match(html, /account-stat__num">3</); assert.match(html, /data-order="o2"/); assert.match(html, /Último pedido/)
  html = await renderHtml(h(Account, { customer: {}, addressCount: 0, orders: [] }))
  assert.match(html, /Aún no has hecho ningún pedido/); assert.doesNotMatch(html, /data-order/)
})

test('completed order composes every section and shows onboarding only from its cookie', async () => {
  const part = name => props => h('section', { [`data-${name}`]: props.order?.id || props.orderId || true })
  const setup = value => createLoader({
    'next/headers': { cookies: async () => ({ get: key => key === '_medusa_onboarding' && value !== undefined ? { value } : undefined }) },
    '@modules/common/components/ui': { Heading: ({ children, ...props }) => h('h2', props, children) },
    '@modules/common/components/cart-totals': { __esModule: true, default: part('totals') },
    '@modules/order/components/help': { __esModule: true, default: part('help') },
    '@modules/order/components/items': { __esModule: true, default: part('items') },
    '@modules/order/components/onboarding-cta': { __esModule: true, default: part('onboarding') },
    '@modules/order/components/order-details': { __esModule: true, default: part('details') },
    '@modules/order/components/shipping-details': { __esModule: true, default: part('shipping') },
    '@modules/order/components/payment-details': { __esModule: true, default: part('payment') },
  })('modules/order/templates/order-completed-template.tsx').default
  let Page = setup('true')
  let html = await renderHtml(await Page({ order: { id: 'ord_1' } }))
  for (const name of ['onboarding', 'totals', 'help', 'items', 'details', 'shipping', 'payment']) assert.match(html, new RegExp(`data-${name}`))
  assert.match(html, /¡Gracias!/); assert.match(html, /pedido se realizó correctamente/)
  Page = setup('false'); html = await renderHtml(await Page({ order: { id: 'ord_2' } }))
  assert.doesNotMatch(html, /data-onboarding/)
})

test('product sorter covers ascending, descending, newest and untouched orders', () => {
  const { sortProducts } = createLoader({})('lib/util/sort-products.ts')
  const products = () => [
    { id: 'none', created_at: '2023-01-01', variants: [] },
    { id: 'high', created_at: '2025-01-01', variants: [{ calculated_price: { calculated_amount: 30 } }, { calculated_price: { calculated_amount: 20 } }] },
    { id: 'low', created_at: '2024-01-01', variants: [{ calculated_price: { calculated_amount: 10 } }, { calculated_price: null }] },
  ]
  assert.deepEqual(sortProducts(products(), 'price_asc').map(p => p.id), ['low', 'high', 'none'])
  assert.deepEqual(sortProducts(products(), 'price_desc').map(p => p.id), ['none', 'high', 'low'])
  assert.deepEqual(sortProducts(products(), 'created_at').map(p => p.id), ['high', 'low', 'none'])
  assert.deepEqual(sortProducts(products(), 'other').map(p => p.id), ['none', 'high', 'low'])
})

test('category data sends cached defaults, custom queries and joined handles', async () => {
  const calls = []
  const { listCategories, getCategoryByHandle } = createLoader({
    '@lib/config': { sdk: { client: { fetch: async (...args) => { calls.push(args); return { product_categories: [{ id: calls.length }] } } } } },
    './cookies': { getCacheOptions: async key => ({ tags: [key] }) },
  })('lib/data/categories.ts')
  assert.deepEqual(await listCategories(), [{ id: 1 }])
  assert.equal(calls[0][1].query.limit, 100); assert.equal(calls[0][1].cache, 'force-cache'); assert.deepEqual(calls[0][1].next, { tags: ['categories'] })
  await listCategories({ limit: 2, parent_category_id: 'root' })
  assert.equal(calls[1][1].query.limit, 2); assert.equal(calls[1][1].query.parent_category_id, 'root')
  assert.deepEqual(await getCategoryByHandle(['ficcion', 'latina']), { id: 3 })
  assert.equal(calls[2][1].query.handle, 'ficcion/latina')
})

test('sort control, collection template, marquee and liquid dot expose their complete contracts', async () => {
  const changes = []
  const Filter = props => { changes.push(props); return h('div', { 'data-filter': props.value }) }
  const loader = createLoader({
    '@modules/common/components/filter-radio-group': { __esModule: true, default: Filter },
    '@modules/skeletons/templates/skeleton-product-grid': { __esModule: true, default: props => h('i', { 'data-skeleton': props.numberOfProducts }) },
    '@modules/store/components/refinement-list': { __esModule: true, default: props => h('aside', { 'data-sort': props.sortBy }) },
    '@modules/store/templates/paginated-products': { __esModule: true, default: props => h('main', { 'data-page': props.page, 'data-collection': props.collectionId, 'data-country': props.countryCode, 'data-products-sort': props.sortBy }) },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
  })
  const Sort = loader('modules/store/components/refinement-list/sort-products/index.tsx').default
  let html = await renderHtml(h(Sort, { sortBy: 'price_asc', setQueryParams: (...args) => changes.push(args), 'data-testid': 'sort' }))
  assert.match(html, /data-filter="price_asc"/); assert.equal(changes[0].items.length, 3); changes[0].handleChange('price_desc'); assert.deepEqual(changes[1], ['sortBy', 'price_desc'])
  const Collection = loader('modules/collections/templates/index.tsx').default
  html = await renderHtml(h(Collection, { collection: { id: 'col', title: 'Colección', products: [{ id: 'p' }] }, page: '3', sortBy: 'price_desc', countryCode: 'co' }))
  assert.match(html, /Colección/); assert.match(html, /data-sort="price_desc"/); assert.match(html, /data-page="3"/); assert.match(html, /data-collection="col"/)
  html = await renderHtml(h(Collection, { collection: { id: 'all', title: 'Todo' }, countryCode: 'co' }))
  assert.match(html, /data-sort="created_at"/); assert.match(html, /data-page="1"/)
  const Marquee = loader('modules/literaria/components/Marquee.tsx').default
  html = await renderHtml(h(Marquee, { items: ['Ficción', 'Tema raro'] }))
  assert.equal((html.match(/href="\/coleccion\/ficcion"/g) || []).length, 3); assert.equal((html.match(/href="\/busqueda\?q=Tema%20raro"/g) || []).length, 3); assert.equal((html.match(/tabindex="-1"/g) || []).length, 4)
  const Dot = loader('modules/literaria/components/LiquidDot.tsx').default
  html = await renderHtml(h(Dot)); assert.match(html, /width:0.78em/); assert.match(html, /dur="7s"/); assert.match(html, /aria-hidden="true"/)
  html = await renderHtml(h(Dot, { size: '2rem', color: 'red', speed: 3 })); assert.match(html, /width:2rem/); assert.match(html, /color:red/); assert.match(html, /dur="3s"/)
})

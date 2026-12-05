import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'

const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const link = ({ href, children, ...props }) => h('a', { href, ...props }, children)
const Box = ({ children, ...props }) => h('div', props, children)
const ui = {
  Button: ({ children, ...props }) => h('button', props, children),
  Container: Box,
  Heading: ({ children, ...props }) => h('h2', props, children),
  Text: ({ children, ...props }) => h('p', props, children),
  clx: (...values) => values.filter(Boolean).join(' '),
}

test('account address and profile pages render owned data and absorb expired sessions', async () => {
  const addresses = [{ id: 'addr-1' }, { id: 'addr-2' }]
  const Addresses = createLoader({
    '@lib/data/customer': {
      retrieveCustomer: async () => ({ id: 'cus-1' }),
      listCustomerAddresses: async () => addresses,
    },
    '@modules/literaria/templates/account/AccountAddresses': {
      AccountAddresses: props => h('main', { 'data-addresses': props.addresses.map(value => value.id).join(',') }),
    },
  })('app/[countryCode]/(main)/account/@dashboard/addresses/page.tsx').default
  let html = await renderHtml(await Addresses())
  assert.match(html, /data-addresses="addr-1,addr-2"/)

  const MissingAddresses = createLoader({
    '@lib/data/customer': {
      retrieveCustomer: async () => { throw new Error('expired') },
      listCustomerAddresses: async () => { throw new Error('must not run') },
    },
    '@modules/literaria/templates/account/AccountAddresses': { AccountAddresses: () => h('main') },
  })('app/[countryCode]/(main)/account/@dashboard/addresses/page.tsx').default
  assert.equal(await MissingAddresses(), null)

  const Profile = createLoader({
    '@lib/data/customer': { retrieveCustomer: async () => ({ id: 'cus-1', first_name: 'Ana' }) },
    '@modules/literaria/templates/account/AccountProfile': {
      AccountProfile: ({ customer }) => h('main', { 'data-customer': customer.id }, customer.first_name),
    },
  })('app/[countryCode]/(main)/account/@dashboard/profile/page.tsx').default
  html = await renderHtml(await Profile())
  assert.match(html, /data-customer="cus-1"/)
  assert.match(html, /Ana/)

  const MissingProfile = createLoader({
    '@lib/data/customer': { retrieveCustomer: async () => { throw new Error('revoked') } },
    '@modules/literaria/templates/account/AccountProfile': { AccountProfile: () => h('main') },
  })('app/[countryCode]/(main)/account/@dashboard/profile/page.tsx').default
  assert.equal(await MissingProfile(), null)
})

test('orders page enforces authentication and maps service failure to not-found', async () => {
  const orders = [{ id: 'ord-1' }, { id: 'ord-2' }]
  const Orders = createLoader({
    '@lib/store-brand': { storeName: 'Marca' },
    '@lib/data/customer': { retrieveCustomer: async () => ({ id: 'cus-1' }) },
    '@lib/data/orders': { listOrders: async () => orders },
    '@modules/literaria/templates/account/AccountOrders': {
      AccountOrders: props => h('main', { 'data-country': props.countryCode, 'data-orders': props.orders.map(value => value.id).join(',') }),
    },
    'next/navigation': { notFound: () => { throw Object.assign(new Error('not found'), { digest: 'NOT_FOUND' }) } },
  })('app/[countryCode]/(main)/account/@dashboard/orders/page.tsx').default
  const html = await renderHtml(await Orders({ params: Promise.resolve({ countryCode: 'co' }) }))
  assert.match(html, /data-country="co"/)
  assert.match(html, /data-orders="ord-1,ord-2"/)

  const LoggedOut = createLoader({
    '@lib/store-brand': { storeName: 'Marca' },
    '@lib/data/customer': { retrieveCustomer: async () => null },
    '@lib/data/orders': { listOrders: async () => { throw new Error('must not run') } },
    '@modules/literaria/templates/account/AccountOrders': { AccountOrders: () => h('main') },
    'next/navigation': { notFound: () => { throw new Error('must not run') } },
  })('app/[countryCode]/(main)/account/@dashboard/orders/page.tsx').default
  assert.equal(await LoggedOut({ params: Promise.resolve({ countryCode: 'co' }) }), null)

  const Failed = createLoader({
    '@lib/store-brand': { storeName: 'Marca' },
    '@lib/data/customer': { retrieveCustomer: async () => ({ id: 'cus-1' }) },
    '@lib/data/orders': { listOrders: async () => { throw new Error('offline') } },
    '@modules/literaria/templates/account/AccountOrders': { AccountOrders: () => h('main') },
    'next/navigation': { notFound: () => { throw Object.assign(new Error('not found'), { digest: 'NOT_FOUND' }) } },
  })('app/[countryCode]/(main)/account/@dashboard/orders/page.tsx').default
  await assert.rejects(Failed({ params: Promise.resolve({ countryCode: 'co' }) }), error => error.digest === 'NOT_FOUND')
})

test('confirmed order page passes route context and rejects missing orders', async () => {
  const Confirmed = createLoader({
    '@lib/data/orders': { retrieveOrder: async id => ({ id, display_id: 42 }) },
    '@modules/literaria/templates/order/OrderConfirmedView': {
      OrderConfirmedView: props => h('main', { 'data-order': props.order.id, 'data-country': props.countryCode }),
    },
    'next/navigation': { notFound: () => { throw Object.assign(new Error('not found'), { digest: 'NOT_FOUND' }) } },
  })('app/[countryCode]/(main)/order/[id]/confirmed/page.tsx').default
  const html = await renderHtml(await Confirmed({ params: Promise.resolve({ id: 'ord-42', countryCode: 'co' }) }))
  assert.match(html, /data-order="ord-42"/)
  assert.match(html, /data-country="co"/)

  const Missing = createLoader({
    '@lib/data/orders': { retrieveOrder: async () => { throw new Error('offline') } },
    '@modules/literaria/templates/order/OrderConfirmedView': { OrderConfirmedView: () => h('main') },
    'next/navigation': { notFound: () => { throw Object.assign(new Error('not found'), { digest: 'NOT_FOUND' }) } },
  })('app/[countryCode]/(main)/order/[id]/confirmed/page.tsx').default
  await assert.rejects(Missing({ params: Promise.resolve({ id: 'missing', countryCode: 'co' }) }), error => error.digest === 'NOT_FOUND')
})

test('remaining skeleton components render complete placeholder surfaces', async () => {
  const simpleLoader = createLoader({ '@modules/common/components/ui': ui })
  for (const path of [
    'modules/skeletons/components/skeleton-button/index.tsx',
    'modules/skeletons/components/skeleton-card-details/index.tsx',
    'modules/skeletons/components/skeleton-code-form/index.tsx',
    'modules/skeletons/components/skeleton-order-confirmed-header/index.tsx',
    'modules/skeletons/components/skeleton-product-preview/index.tsx',
  ]) {
    const Component = simpleLoader(path).default
    const html = await renderHtml(h(Component))
    assert.match(html, /bg-(gray|ui)-/, path)
  }

  const Summary = createLoader({
    '@modules/skeletons/components/skeleton-button': { __esModule: true, default: () => h('i', { 'data-button': true }) },
    '@modules/skeletons/components/skeleton-cart-totals': { __esModule: true, default: props => h('i', { 'data-header': props.header }) },
  })('modules/skeletons/components/skeleton-order-summary/index.tsx').default
  let html = await renderHtml(h(Summary))
  assert.match(html, /data-button="true"/)
  assert.match(html, /data-header="false"/)

  const Confirmed = createLoader({
    '@modules/skeletons/components/skeleton-order-confirmed-header': { __esModule: true, default: () => h('i', { 'data-header': true }) },
    '@modules/skeletons/components/skeleton-order-information': { __esModule: true, default: () => h('i', { 'data-information': true }) },
    '@modules/skeletons/components/skeleton-order-items': { __esModule: true, default: () => h('i', { 'data-items': true }) },
  })('modules/skeletons/templates/skeleton-order-confirmed/index.tsx').default
  html = await renderHtml(h(Confirmed))
  for (const name of ['header', 'information', 'items']) assert.match(html, new RegExp(`data-${name}="true"`))

  const collectionLoader = createLoader({
    '@lib/util/repeat': { __esModule: true, default: count => Array.from({ length: count }, (_, index) => index) },
    '@modules/skeletons/components/skeleton-product-preview': { __esModule: true, default: () => h('i', { 'data-preview': true }) },
  })
  const Grid = collectionLoader('modules/skeletons/templates/skeleton-product-grid/index.tsx').default
  html = await renderHtml(h(Grid, { numberOfProducts: 4 }))
  assert.match(html, /data-testid="products-list-loader"/)
  assert.equal((html.match(/data-preview/g) || []).length, 4)
  const Related = collectionLoader('modules/skeletons/templates/skeleton-related-products/index.tsx').default
  html = await renderHtml(h(Related))
  assert.equal((html.match(/data-preview/g) || []).length, 3)
})

test('remaining payment and starter icons forward color and attributes', async () => {
  const loader = createLoader({})
  for (const name of ['bancontact', 'ideal', 'medusa', 'nextjs']) {
    const Icon = loader(`modules/common/icons/${name}.tsx`).default
    let html = await renderHtml(h(Icon, { 'aria-label': name }))
    assert.match(html, /<svg/)
    assert.match(html, new RegExp(`aria-label="${name}"`))
    html = await renderHtml(h(Icon, { color: 'tomato', className: name }))
    assert.match(html, /tomato/)
    assert.match(html, new RegExp(`class="${name}"`))
  }
})

test('common display primitives preserve labels, links and radio state', async () => {
  const Divider = createLoader({ '@modules/common/components/ui': ui })('modules/common/components/divider/index.tsx').default
  let html = await renderHtml(h(Divider, { className: 'extra-divider' }))
  assert.match(html, /border-gray-200/)
  assert.match(html, /extra-divider/)

  const Options = createLoader({ '@modules/common/components/ui': ui })('modules/common/components/line-item-options/index.tsx').default
  html = await renderHtml(h(Options, { variant: { title: 'Default Variant' }, 'data-testid': 'variant' }))
  assert.match(html, /Variante:.*Única/)
  assert.match(html, /data-testid="variant"/)
  html = await renderHtml(h(Options, { variant: { title: 'Tapa dura' } }))
  assert.match(html, /Tapa dura/)

  const LocalizedLink = createLoader({ 'next/link': { __esModule: true, default: link } })('modules/common/components/localized-client-link/index.tsx').default
  html = await renderHtml(h(LocalizedLink, { href: '/cuenta', className: 'owned-link', 'data-owned': 'yes' }, 'Cuenta'))
  assert.match(html, /href="\/cuenta"/)
  assert.match(html, /class="owned-link"/)
  assert.match(html, /data-owned="yes"/)
  assert.match(html, /Cuenta/)

  const Radio = createLoader({})('modules/common/components/radio/index.tsx').default
  html = await renderHtml(h(Radio, { checked: true, 'data-testid': 'choice' }))
  assert.match(html, /data-state="checked"/)
  assert.match(html, /data-testid="choice"/)
  html = await renderHtml(h(Radio, { checked: false }))
  assert.match(html, /data-state="unchecked"/)
  assert.doesNotMatch(html, /h-1\.5 w-1\.5/)
})

test('static cart recovery surfaces expose catalog and account navigation', async () => {
  const Empty = createLoader({
    '@modules/common/components/ui': ui,
    '@modules/common/components/interactive-link': { __esModule: true, default: link },
  })('modules/cart/components/empty-cart-message/index.tsx').default
  let html = await renderHtml(h(Empty))
  assert.match(html, /Tu bolsa está vacía/)
  assert.match(html, /href="\/coleccion\/todos"/)
  assert.match(html, /Explorar libros/)

  const SignIn = createLoader({
    '@modules/common/components/ui': ui,
    '@modules/common/components/localized-client-link': { __esModule: true, default: link },
  })('modules/cart/components/sign-in-prompt/index.tsx').default
  html = await renderHtml(h(SignIn))
  assert.match(html, /¿Ya tienes una cuenta\?/)
  assert.match(html, /href="\/account"/)
  assert.match(html, /data-testid="sign-in-button"/)
})

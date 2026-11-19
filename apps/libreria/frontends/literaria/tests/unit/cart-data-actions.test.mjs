import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const setup = ({ cartId = 'cart_1', region = { id: 'reg_co' }, existing = null, customer = { has_account: true }, complete = { type: 'cart', cart: { id: 'cart_1' } }, fetchFails = false } = {}) => {
  const calls = [], tags = [], redirects = [], saved = []
  const record = name => async (...args) => { calls.push([name, ...args]); return { cart: { id: 'cart_1', region_id: 'reg_co' } } }
  const sdk = {
    client: { fetch: async (...args) => { calls.push(['fetch', ...args]); if (fetchFails) throw new Error('offline'); return args[0].includes('shipping-options') ? { shipping_options: [{ id: 'ship' }] } : { cart: existing || { id: 'fetched' } } } },
    store: {
      cart: {
        create: record('createCart'), update: record('updateCart'), createLineItem: record('createLineItem'), updateLineItem: record('updateLineItem'), deleteLineItem: record('deleteLineItem'), addShippingMethod: record('addShippingMethod'),
        complete: async (...args) => { calls.push(['complete', ...args]); return complete },
      },
      payment: { initiatePaymentSession: record('initiatePaymentSession') },
    },
  }
  const cart = createLoader({
    '@lib/store-brand': { isSeparateBookstore: false, storeSalesChannelId: '' },
    '@lib/util/storefront-error': { storefrontError: error => `safe:${error.message}` },
    '@lib/config': { sdk },
    '@lib/util/medusa-error': { __esModule: true, default: error => { throw error } },
    'next/cache': { revalidateTag: tag => tags.push(tag) },
    'next/navigation': { redirect: url => redirects.push(url) },
    './cookies': { getAuthHeaders: async () => ({ authorization: 'test' }), getCacheOptions: async name => ({ tags: [name] }), getCacheTag: async name => name, getCartId: async () => cartId, removeCartId: async () => calls.push(['removeCartId']), setCartId: async id => calls.push(['setCartId', id]) },
    './customer': { retrieveCustomer: async () => customer, transferCart: async () => calls.push(['transferCart']), saveCheckoutAddress: async address => saved.push(address) },
    './regions': { getRegion: async () => region },
    './locale-actions': { getLocale: async () => 'es' },
  })('lib/data/cart.ts')
  return { cart, calls, tags, redirects, saved }
}

test('cart retrieval handles missing cookies, custom fields, success and API failure', async () => {
  let x = setup({ cartId: null })
  assert.equal(await x.cart.retrieveCart(), null)
  assert.equal(x.calls.length, 0)
  x = setup({ existing: { id: 'remote' } })
  assert.deepEqual(await x.cart.retrieveCart(undefined, 'id,total'), { id: 'remote' })
  assert.equal(x.calls[0][2].query.fields, 'id,total')
  x = setup({ fetchFails: true })
  assert.equal(await x.cart.retrieveCart(), null)
})

test('cart creation, regional updates and line mutations revalidate owned caches', async () => {
  let x = setup({ cartId: null })
  let result = await x.cart.getOrSetCart('co', [{ variant_id: 'v1', quantity: 1 }])
  assert.equal(result.created, true)
  assert.ok(x.calls.some(call => call[0] === 'createCart'))
  assert.ok(x.calls.some(call => call[0] === 'setCartId'))

  x = setup({ existing: { id: 'cart_1', region_id: 'old' } })
  result = await x.cart.getOrSetCart('co')
  assert.equal(result.created, false)
  assert.ok(x.calls.some(call => call[0] === 'updateCart' && call[2].region_id === 'reg_co'))
  await x.cart.addToCart({ variantId: 'v1', quantity: 2, countryCode: 'co' })
  await x.cart.updateLineItem({ lineId: 'line', quantity: 3 })
  await x.cart.deleteLineItem('line')
  await x.cart.setShippingMethod({ cartId: 'cart_1', shippingMethodId: 'ship' })
  await x.cart.applyPromotions(['PROMO'])
  for (const name of ['createLineItem', 'updateLineItem', 'deleteLineItem', 'addShippingMethod']) assert.ok(x.calls.some(call => call[0] === name), name)
  assert.ok(x.tags.includes('carts'))
  assert.ok(x.tags.includes('fulfillment'))
})

test('cart actions reject absent identifiers, invalid regions and missing carts', async () => {
  let x = setup({ region: null })
  await assert.rejects(x.cart.getOrSetCart('xx'), /Region not found/)
  x = setup({ cartId: null })
  await assert.rejects(x.cart.updateCart({ email: 'a' }), /No encontramos tu bolsa/)
  await assert.rejects(x.cart.updateLineItem({ lineId: 'line', quantity: 1 }), /No encontramos tu bolsa/)
  await assert.rejects(x.cart.deleteLineItem('line'), /No encontramos tu bolsa/)
  await assert.rejects(x.cart.applyPromotions(['X']), /No encontramos tu bolsa/)
  await assert.rejects(x.cart.addToCart({ variantId: '', quantity: 1, countryCode: 'co' }), /identificar el libro/)
  await assert.rejects(x.cart.updateLineItem({ lineId: '', quantity: 1 }), /identificar el artículo/)
  await assert.rejects(x.cart.deleteLineItem(''), /identificar el artículo/)
})

test('payment initialization transfers authenticated carts and records login redirects', async () => {
  let x = setup()
  await x.cart.initiatePaymentSession({ id: 'cart_1' }, { provider_id: 'manual' })
  assert.deepEqual(x.calls.filter(call => ['transferCart', 'initiatePaymentSession'].includes(call[0])).map(call => call[0]), ['transferCart', 'initiatePaymentSession'])
  x = setup({ customer: null })
  await x.cart.initiatePaymentSession({ id: 'cart_1' }, { provider_id: 'manual' })
  assert.deepEqual(x.redirects, ['/account?next=checkout'])
})

test('checkout addresses support shared and separate billing and return safe form errors', async () => {
  const form = new FormData()
  for (const [key, value] of Object.entries({ 'shipping_address.first_name': 'Ana', 'shipping_address.last_name': 'López', 'shipping_address.address_1': 'Calle 1', 'shipping_address.company': '', 'shipping_address.postal_code': '110111', 'shipping_address.city': 'Bogotá', 'shipping_address.country_code': 'co', 'shipping_address.province': 'DC', 'shipping_address.phone': '300', email: 'ana@example.test', same_as_billing: 'on' })) form.set(key, value)
  let x = setup()
  await x.cart.setAddresses(null, form)
  assert.equal(x.saved.length, 1)
  assert.deepEqual(x.redirects, ['/co/checkout?step=delivery'])

  form.set('same_as_billing', 'off')
  for (const field of ['first_name', 'last_name', 'address_1', 'company', 'postal_code', 'city', 'country_code', 'province', 'phone']) form.set(`billing_address.${field}`, field)
  x = setup()
  await x.cart.setAddresses(null, form)
  assert.equal(x.saved.length, 2)
  assert.equal(await x.cart.setAddresses(null, null), 'safe:Ingresa los datos de tu dirección.')
  assert.equal(await x.cart.submitPromotionForm(null, new FormData()), undefined)
})

test('order completion, region changes and shipping options cover terminal flows', async () => {
  let x = setup({ complete: { type: 'order', order: { id: 'order_1' } } })
  await x.cart.placeOrder()
  assert.ok(x.tags.includes('orders'))
  assert.ok(x.calls.some(call => call[0] === 'removeCartId'))
  assert.deepEqual(x.redirects, ['/order/order_1/confirmed'])

  x = setup({ complete: { type: 'cart', cart: { id: 'still-open' } } })
  assert.deepEqual(await x.cart.placeOrder('explicit'), { id: 'still-open' })
  await x.cart.updateRegion('co', '/catalogo')
  assert.ok(x.tags.includes('regions') && x.tags.includes('products'))
  assert.deepEqual(x.redirects, ['/catalogo'])
  assert.deepEqual(await x.cart.listCartOptions(), { shipping_options: [{ id: 'ship' }] })

  x = setup({ cartId: null })
  await assert.rejects(x.cart.placeOrder(), /No encontramos tu bolsa para realizar el pedido/)
})

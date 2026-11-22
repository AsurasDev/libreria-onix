import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader, nextMocks } from '../support/load.mjs'

function setup() {
  const calls = []
  const load = createLoader({
    ...nextMocks,
    '@lib/util/storefront-error': { storefrontError: () => 'error' },
    '@lib/config': { sdk: { store: { cart: {
      createLineItem: async (cartId, body) => { calls.push(['create', cartId, body]) },
      updateLineItem: async (cartId, lineId, body) => { calls.push(['update', cartId, lineId, body]) },
    } } } },
    '@lib/util/medusa-error': { __esModule: true, default: (e) => { throw e } },
    'next/cache': { revalidateTag() {} },
    './cookies': { getAuthHeaders: async () => ({}), getCacheOptions: async () => ({}), getCacheTag: async (t) => t, getCartId: async () => 'cart_1', removeCartId: async () => {}, setCartId: async () => {} },
    './customer': { retrieveCustomer: async () => null, transferCart: async () => {} },
    './regions': { getRegion: async () => ({ id: 'reg_co' }) },
    './locale-actions': { getLocale: async () => 'es' },
  })
  const cart = load('lib/data/cart.ts')
  return { cart, calls }
}

test('F13: the storefront never sends fractional, zero, negative or non-numeric quantities when adding a book', async () => {
  const { cart, calls } = setup()
  // addToCart opens the cart through the region first; stub the cart to exist.
  for (const quantity of [1.5, 0, -1, NaN, Infinity, '2']) {
    await assert.rejects(cart.addToCart({ variantId: 'variant_1', quantity, countryCode: 'co' }), /número entero/, String(quantity))
  }
  assert.equal(calls.length, 0, 'nothing reached the API')
})

test('F13: updating a bag line accepts whole numbers (0 removes) and rejects the rest', async () => {
  const { cart, calls } = setup()
  for (const quantity of [1.5, -1, NaN, '2']) {
    await assert.rejects(cart.updateLineItem({ lineId: 'item_1', quantity }), /número entero/, String(quantity))
  }
  assert.equal(calls.length, 0)
  for (const quantity of [0, 1, 4]) await cart.updateLineItem({ lineId: 'item_1', quantity })
  assert.deepEqual(calls.map((call) => call[3].quantity), [0, 1, 4])
})

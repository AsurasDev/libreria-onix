import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader, nextMocks } from '../support/load.mjs'

function setup({ cartId = 'guest', owner = null, completed = false, items = [{ id: 'item' }], saved = 'saved', failCart = false } = {}) {
  const calls = []
  const addresses = []
  const load = createLoader({ ...nextMocks,
    '@lib/config': { sdk: {
      client: { fetch: async path => {
        calls.push(['get', path])
        if (path === '/store/customers/me') return { customer: { id: 'customer' } }
        if (path === '/store/customers/me/active-cart') return { cart_id: saved }
        if (path === '/store/customers/me/addresses') return { addresses }
        if (failCart) throw Object.assign(new Error('unavailable'), { status: 503 })
        return { cart: { id: cartId, customer_id: owner, completed_at: completed, items } }
      } },
      store: { cart: { transferCart: async id => calls.push(['transfer', id]) }, customer: {
        createAddress: async address => { addresses.push(address); calls.push(['address', address]) },
      } },
    } },
    'next/cache': { revalidateTag() {} },
    './cookies': {
      getCartId: async () => cartId, getAuthHeaders: async () => ({ authorization: 'Bearer local' }),
      getCacheTag: async name => name, setCartId: async id => calls.push(['cookie', id]),
      removeCartId: async () => calls.push(['remove']),
    },
  })
  return { customer: load('lib/data/customer.ts'), calls, addresses }
}

test('login and registration preserve every guest item by transferring the same cart', async () => {
  const { customer, calls } = setup()
  await customer.transferCart()
  assert(calls.some(([kind, id]) => kind === 'transfer' && id === 'guest'))
  assert(calls.some(([kind, id]) => kind === 'cookie' && id === 'guest'))
})
test('login restores the account cart after logout removed the browser cookie', async () => {
  const { customer, calls } = setup({ cartId: null })
  await customer.transferCart()
  assert(calls.some(([kind, id]) => kind === 'cookie' && id === 'saved'))
  assert(!calls.some(([kind]) => kind === 'transfer'))
})
test('a different account never receives the previous customer cart', async () => {
  const { customer, calls } = setup({ owner: 'another-customer', saved: null })
  await customer.transferCart()
  assert(calls.some(([kind]) => kind === 'remove'))
  assert(!calls.some(([kind]) => kind === 'transfer' || kind === 'cookie'))
})
test('completed carts are not reused and repeated checkout does not transfer an owned cart', async () => {
  const done = setup({ owner: 'customer', completed: true })
  await done.customer.transferCart()
  assert(done.calls.some(([kind, id]) => kind === 'cookie' && id === 'saved'))
  const current = setup({ owner: 'customer' })
  await current.customer.transferCart()
  assert(!current.calls.some(([kind]) => kind === 'transfer' || kind === 'cookie'))
})
test('a transient API failure does not erase or replace the bag', async () => {
  const { customer, calls } = setup({ failCart: true })
  await assert.rejects(customer.transferCart(), /unavailable/)
  assert(!calls.some(([kind]) => ['remove', 'transfer', 'cookie'].includes(kind)))
})
test('checkout saves the address before payment and retry does not duplicate it', async () => {
  const { customer, addresses } = setup()
  const address = { first_name: 'Ana', last_name: 'Prueba', address_1: 'Calle 1', city: 'Bogotá', country_code: 'co', phone: '3000000000' }
  await customer.saveCheckoutAddress(address)
  await customer.saveCheckoutAddress({ ...address, city: ' BOGOTÁ ' })
  assert.equal(addresses.length, 1)
  assert.equal(addresses[0].address_1, 'Calle 1')
})

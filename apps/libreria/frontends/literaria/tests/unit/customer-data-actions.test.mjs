import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const addressForm = ({ optional = true } = {}) => {
  const form = new FormData()
  for (const field of ['first_name', 'last_name', 'company', 'address_1', 'address_2', 'city', 'postal_code', 'province', 'country_code']) form.set(field, field)
  if (optional) { form.set('address_name', '  Casa  '); form.set('phone', '   ') }
  return form
}

const setup = ({ authorized = true, failFetch = false, failMutation = false } = {}) => {
  const calls = [], tags = [], redirects = []
  const mutation = name => async (...args) => { calls.push([name, ...args]); if (failMutation) throw new Error('rechazado'); return name === 'update' ? { customer: { id: 'cus', first_name: 'Ana' } } : {} }
  const sdk = {
    client: { fetch: async (path, options) => { calls.push(['fetch', path, options]); if (failFetch) throw new Error('offline'); if (path.endsWith('/addresses')) return { addresses: [{ id: 'addr' }] }; return { customer: { id: 'cus', has_account: true } } } },
    auth: { logout: mutation('logout') },
    store: { customer: { update: mutation('update'), createAddress: mutation('createAddress'), deleteAddress: mutation('deleteAddress'), updateAddress: mutation('updateAddress') } },
  }
  const customer = createLoader({
    '@lib/util/storefront-error': { storefrontError: error => `safe:${error.message}` },
    '@lib/config': { sdk },
    '@lib/store-brand': { isSeparateBookstore: false },
    '@lib/wishlist-config': { parseWishlistPending: () => null, WISHLIST_PENDING_COOKIE: 'pending', withWishlistResult: value => value },
    '@lib/util/medusa-error': { __esModule: true, default: error => { throw error } },
    './login-errors': { loginErrorPath: code => `/account?error=${code}` },
    'next/cache': { revalidateTag: tag => tags.push(tag) },
    'next/navigation': { redirect: value => redirects.push(value) },
    'next/headers': { cookies: async () => ({ get: () => undefined, set() {}, delete() {} }) },
    './cookies': { getAuthHeaders: async () => authorized ? ({ authorization: 'Bearer test' }) : ({}), getCacheTag: async name => name, getCartId: async () => null, removeAuthToken: async () => calls.push(['removeAuthToken']), removeCartId: async () => calls.push(['removeCartId']), setAuthToken: async () => {}, setCartId: async () => {} },
  })('lib/data/customer.ts')
  return { customer, calls, tags, redirects }
}

test('private customer reads require auth and never cache stale profiles', async () => {
  let x = setup({ authorized: false })
  assert.equal(await x.customer.retrieveCustomer(), null)
  assert.deepEqual(await x.customer.listCustomerAddresses(), [])
  assert.equal(x.calls.length, 0)
  x = setup()
  assert.equal((await x.customer.retrieveCustomer()).id, 'cus')
  assert.deepEqual(await x.customer.listCustomerAddresses(), [{ id: 'addr' }])
  for (const call of x.calls.filter(call => call[0] === 'fetch')) assert.equal(call[2].cache, 'no-store')
  x = setup({ failFetch: true })
  assert.equal(await x.customer.retrieveCustomer(), null)
  assert.deepEqual(await x.customer.listCustomerAddresses(), [])
})

test('profile update and signout invalidate customer and cart state', async () => {
  const x = setup()
  assert.equal((await x.customer.updateCustomer({ first_name: 'Ana' })).first_name, 'Ana')
  await x.customer.signout('co')
  assert.ok(x.calls.some(call => call[0] === 'logout'))
  assert.ok(x.calls.some(call => call[0] === 'removeAuthToken'))
  assert.ok(x.calls.some(call => call[0] === 'removeCartId'))
  assert.ok(x.tags.includes('customers') && x.tags.includes('carts'))
  assert.deepEqual(x.redirects, ['/account'])
})

test('address creation preserves provided labels and clears an empty optional phone', async () => {
  let x = setup()
  let result = await x.customer.addCustomerAddress({ isDefaultBilling: true, isDefaultShipping: true }, addressForm())
  assert.deepEqual(result, { success: true, error: null })
  const body = x.calls.find(call => call[0] === 'createAddress')[1]
  assert.equal(body.address_name, 'Casa')
  assert.equal(body.phone, null)
  assert.equal(body.is_default_billing, true)

  x = setup({ failMutation: true })
  result = await x.customer.addCustomerAddress({}, addressForm({ optional: false }))
  assert.deepEqual(result, { success: false, error: 'safe:rechazado' })
  const failedBody = x.calls.find(call => call[0] === 'createAddress')[1]
  assert.equal('address_name' in failedBody, false)
  assert.equal('phone' in failedBody, false)
})

test('address update validates ids and reports API success or safe errors', async () => {
  let x = setup()
  let result = await x.customer.updateCustomerAddress({}, addressForm())
  assert.deepEqual(result, { success: false, error: 'Selecciona una dirección.' })
  const form = addressForm()
  form.set('addressId', 'addr_1')
  result = await x.customer.updateCustomerAddress({}, form)
  assert.deepEqual(result, { success: true, error: null })
  assert.equal(x.calls.find(call => call[0] === 'updateAddress')[1], 'addr_1')

  x = setup({ failMutation: true })
  result = await x.customer.updateCustomerAddress({ addressId: 'addr_2' }, addressForm())
  assert.deepEqual(result, { success: false, error: 'safe:rechazado' })
})

test('address deletion invalidates customer data and absorbs a safe API failure', async () => {
  let x = setup()
  assert.equal(await x.customer.deleteCustomerAddress('addr'), undefined)
  assert.ok(x.tags.includes('customers'))
  x = setup({ failMutation: true })
  assert.equal(await x.customer.deleteCustomerAddress('addr'), undefined)
})

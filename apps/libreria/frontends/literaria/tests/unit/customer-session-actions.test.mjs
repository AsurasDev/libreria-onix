import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const token = payload => `head.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.tail`

const setup = ({ authorized = true, separate = false, destination = 'account', callback = token({ actor_id: 'cus_1' }), cartId = 'cart_1', cart = { id: 'cart_1', customer_id: null, completed_at: null, items: [{ id: 'line_1' }] }, activeCart = null, cartError = null, pending = null, failCreate = false, failWishlist = false, wishlistError = null } = {}) => {
  const calls = []
  const values = new Map(destination === null ? [] : [['_login_destination', destination]])
  if (pending !== null) values.set('wishlist_pending', pending)
  const cookieStore = { get: key => values.has(key) ? { value: values.get(key) } : undefined, set: (key, value, options) => { values.set(key, value); calls.push(['cookie:set', key, value, options]) }, delete: key => { values.delete(key); calls.push(['cookie:delete', key]) } }
  const fetch = async (path, options = {}) => {
    calls.push(['fetch', path, options])
    if (path === '/store/bookstore-auth') return { location: 'https://google.example/separate' }
    if (path === '/store/customers/me') return { customer: { id: 'cus_1' } }
    if (path.startsWith('/store/carts/')) { if (cartError) throw cartError; return { cart } }
    if (path === '/store/customers/me/active-cart') return { cart_id: activeCart }
    if (path === '/store/customers/me/addresses') return { addresses: setup.addresses || [] }
    if (path === '/store/customers') { if (failCreate) throw Object.assign(new Error('create failed'), { status: 409, body: { code: 'duplicate' } }); return {} }
    if (path === '/auth/token/refresh') return { token: token({ actor_id: 'cus_new' }) }
    if (path === '/store/wishlist') { if (wishlistError) throw wishlistError; if (failWishlist) throw Object.assign(new Error('gone'), { status: 404 }); return {} }
    throw new Error(`unexpected ${path}`)
  }
  const sdk = {
    client: { fetch },
    auth: {
      login: async () => callback === 'invalid-login' ? 'invalid' : { location: 'https://google.example/login' },
      callback: async () => { if (callback instanceof Error) throw callback; return callback },
    },
    store: {
      cart: { transferCart: async (...args) => calls.push(['transfer', ...args]) },
      customer: { createAddress: async (...args) => calls.push(['createAddress', ...args]) },
    },
  }
  const customer = createLoader({
    '@lib/util/storefront-error': { storefrontError: error => `safe:${error.message}` },
    '@lib/config': { sdk },
    '@lib/store-brand': { isSeparateBookstore: separate },
    '@lib/wishlist-config': { parseWishlistPending: value => value === 'bad' ? null : value, WISHLIST_PENDING_COOKIE: 'wishlist_pending', withWishlistResult: (path, result, id) => `${path}?result=${result}&id=${id}` },
    '@lib/util/medusa-error': { __esModule: true, default: error => { throw error } },
    './login-errors': { loginErrorPath: (code, next) => `/account?error=${code}${next === 'checkout' ? '&next=checkout' : ''}` },
    'next/cache': { revalidateTag: value => calls.push(['revalidate', value]) },
    'next/navigation': { redirect: value => { throw Object.assign(new Error(`redirect:${value}`), { digest: `NEXT_REDIRECT;${value}` }) } },
    'next/headers': { cookies: async () => cookieStore },
    './cookies': {
      getAuthHeaders: async () => authorized ? { authorization: 'Bearer test' } : {}, getCacheTag: async name => name,
      getCartId: async () => cartId, setCartId: async value => calls.push(['setCartId', value]), removeCartId: async () => calls.push(['removeCartId']),
      setAuthToken: async value => calls.push(['setAuthToken', value]), removeAuthToken: async () => {},
    },
  })('lib/data/customer.ts')
  return { customer, calls, values }
}

test('Google login records account, checkout and wishlist destinations for both auth boundaries', async () => {
  for (const [options, expected, location] of [[{}, 'account', 'login'], [{ destination: 'checkout' }, 'checkout', 'login'], [{ destination: 'wishlist', separate: true }, 'wishlist', 'separate']]) {
    const x = setup(options)
    await assert.rejects(x.customer.signInWithGoogle(expected === 'checkout', expected === 'wishlist'), new RegExp(`redirect:https://google.example/${location}`))
    assert.equal(x.values.get('_login_destination'), expected)
    assert.ok(x.calls.some(call => call[0] === 'setCartId'))
  }
  const invalid = setup({ callback: 'invalid-login', cartId: null })
  await assert.rejects(invalid.customer.signInWithGoogle(), /No se pudo iniciar sesión/)
})

test('Google callback authenticates existing customers and replays wishlist outcomes', async () => {
  let x = setup({ destination: 'checkout' })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/checkout\?step=address/)
  assert.ok(x.calls.some(call => call[0] === 'setAuthToken'))
  assert.ok(x.calls.some(call => call[0] === 'transfer'))
  assert.ok(x.calls.some(call => call[0] === 'revalidate' && call[1] === 'customers'))

  const pending = { productId: 'prod_1', type: 'saved', notify: true, returnTo: '/producto/libro' }
  x = setup({ destination: 'wishlist', pending })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/producto\/libro\?result=saved&id=prod_1/)
  assert.ok(x.calls.some(call => call[0] === 'fetch' && call[1] === '/store/wishlist'))
  assert.equal(x.values.has('wishlist_pending'), false)

  x = setup({ destination: 'wishlist', pending, failWishlist: true })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /result=error/)
  x = setup({ destination: 'wishlist', pending: 'bad' })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/account\/saved/)
})

test('Google callback creates a profile from every supported claim source and refreshes its token', async () => {
  for (const payload of [
    { user_metadata: { email: 'user@example.com', given_name: 'Ana', family_name: 'Ríos' } },
    { app_metadata: { email: 'app@example.com', first_name: 'Luz', last_name: 'Mar' } },
    { email: 'plain@example.com' },
    {},
  ]) {
    const x = setup({ callback: token(payload), cartId: null })
    await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/account/)
    const create = x.calls.find(call => call[0] === 'fetch' && call[1] === '/store/customers')
    assert.ok(create)
    assert.ok(x.calls.some(call => call[0] === 'fetch' && call[1] === '/auth/token/refresh'))
  }
})

test('Google callback maps MFA, exchange and profile-creation failures to safe redirects', async () => {
  let x = setup({ callback: { challenge: true } })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /error=mfa_required/)
  x = setup({ callback: new Error('provider secret'), destination: 'checkout' })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /error=callback_failed&next=checkout/)
  x = setup({ callback: token({ email: 'new@example.com' }), failCreate: true })
  await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /error=customer_create_failed/)
})

test('cart transfer covers ownership, guest, restored, completed and missing carts', async () => {
  let x = setup({ authorized: false })
  await x.customer.transferCart()
  assert.equal(x.calls.some(call => call[0] === 'fetch'), false)

  x = setup({ cart: { id: 'cart_1', customer_id: 'cus_1', completed_at: null, items: [] } })
  await x.customer.transferCart()
  assert.equal(x.calls.some(call => call[0] === 'transfer'), false)

  x = setup()
  await x.customer.transferCart()
  assert.ok(x.calls.some(call => call[0] === 'transfer'))
  assert.ok(x.calls.some(call => call[0] === 'setCartId'))

  x = setup({ cartError: Object.assign(new Error('missing'), { status: 404 }), activeCart: 'cart_saved' })
  await x.customer.transferCart()
  assert.ok(x.calls.some(call => call[0] === 'setCartId' && call[1] === 'cart_saved'))

  x = setup({ cart: { id: 'cart_1', customer_id: null, completed_at: null, items: [] } })
  await x.customer.transferCart()
  assert.ok(x.calls.some(call => call[0] === 'transfer'))

  x = setup({ cart: { id: 'cart_1', customer_id: null, completed_at: 'done', items: [] } })
  await x.customer.transferCart()
  assert.ok(x.calls.some(call => call[0] === 'removeCartId'))

  x = setup({ cartError: Object.assign(new Error('offline'), { status: 503 }) })
  await assert.rejects(x.customer.transferCart(), /offline/)
})

test('checkout address save requires authentication and avoids normalized duplicates', async () => {
  const address = { first_name: ' Ana ', last_name: 'RÍOS', address_1: ' Calle 1 ', country_code: 'CO' }
  let x = setup({ authorized: false })
  await x.customer.saveCheckoutAddress(address)
  assert.equal(x.calls.some(call => call[0] === 'fetch'), false)

  setup.addresses = [{ first_name: 'ana', last_name: 'ríos', address_1: 'calle 1', country_code: 'co' }]
  x = setup()
  await x.customer.saveCheckoutAddress(address)
  assert.equal(x.calls.some(call => call[0] === 'createAddress'), false)

  setup.addresses = []
  x = setup()
  await x.customer.saveCheckoutAddress(address)
  assert.ok(x.calls.some(call => call[0] === 'createAddress'))
  assert.ok(x.calls.some(call => call[0] === 'revalidate' && call[1] === 'customers'))
  setup.addresses = undefined
})

test('session edge outcomes keep secure cookies, redirect sentinels and sparse claims bounded', async () => {
  const previousNodeEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    let x = setup({ cartId: null })
    await assert.rejects(x.customer.signInWithGoogle(), /redirect:https:\/\/google\.example\/login/)
    assert.equal(x.calls.find(call => call[0] === 'cookie:set')[3].secure, true)

    const notFound = Object.assign(new Error('not found'), { digest: 'NEXT_NOT_FOUND;test' })
    x = setup({ callback: notFound })
    await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), error => error === notFound)

    x = setup({ destination: null, callback: token({ user_metadata: { email: '', given_name: '' },
      app_metadata: { email: 'fallback@example.com', first_name: 'Fallback', last_name: '' } }), cartId: null })
    await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/account/)
    const body = x.calls.find(call => call[0] === 'fetch' && call[1] === '/store/customers')[2].body
    assert.deepEqual(body, { email: 'fallback@example.com', first_name: 'Fallback' })

    const pending = { productId: 'prod_1', type: 'interest', notify: false, returnTo: '/producto/libro' }
    x = setup({ destination: 'wishlist', pending, wishlistError: new Error('offline') })
    await assert.rejects(x.customer.completeGoogleSignIn('code', 'state', 'co'), /result=error/)
  } finally {
    process.env.NODE_ENV = previousNodeEnv
  }
})

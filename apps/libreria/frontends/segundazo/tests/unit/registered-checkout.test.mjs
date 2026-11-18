const coverageFile = new URL('../../src/lib/data/customer.ts', import.meta.url).pathname
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { createLoader } from '../support/load.mjs'

const wishlistConfig = createLoader()('lib/wishlist-config.ts')
const loginErrors = createLoader()('lib/data/login-errors.ts')

function fixture(destination = 'checkout', newAccount = false, separate = false, pending = null) {
  const calls = []
  const values = new Map([['_login_destination', destination]])
  if (pending) values.set('_wishlist_pending', typeof pending === 'string' ? pending : JSON.stringify(pending))
  const cookieStore = {
    get: key => ({ value: values.get(key) }),
    set: (key, value) => values.set(key, value),
    delete: key => values.delete(key),
  }
  const registeredToken = `test.${Buffer.from(JSON.stringify({ actor_id: 'cus_registered' })).toString('base64url')}.test`
  const token = destination?.startsWith?.('fail:') ? 'fail' : newAccount
    ? `test.${Buffer.from(JSON.stringify({ user_metadata: { email: 'new-buyer@example.com' } })).toString('base64url')}.test`
    : registeredToken
  const dependencies = {
    '@lib/store-brand': { isSeparateBookstore: separate },
    '@lib/wishlist-config': wishlistConfig,
    './login-errors': loginErrors,
    '@lib/util/storefront-error': { storefrontError: () => 'error' },
    '@lib/util/medusa-error': { default: e => { throw e } },
    '@lib/config': { sdk: {
      client: { fetch: async (path, options) => {
        if (path === '/store/wishlist') {
          calls.push(['wishlist', options.body, options.headers.authorization])
          if (options.body.product_id === 'prod_gone') throw Object.assign(new Error('gone'), { status: 404 })
          return {}
        }
        if (path === '/store/bookstore-auth') { calls.push(['storeGoogle']); return { location: 'https://accounts.google.com/store' } }
        if (path === '/store/customers') { calls.push(['createCustomer']); return {} }
        if (path === '/auth/token/refresh') { calls.push(['refreshToken']); return { token: registeredToken } }
        return path === '/store/customers/me'
          ? { customer: { id: 'cus_registered' } }
          : { cart: { id: 'cart_preserved', customer_id: null, items: [{ id: 'item_1' }] } }
      } },
      auth: { login: async () => ({ location: 'https://accounts.google.com/test' }), callback: async () => {
        if (token === 'fail') throw Object.assign(new Error('expired code'), { status: 401 })
        return token
      } },
      store: { cart: { transferCart: async id => calls.push(['transfer', id]) } },
    } },
    'next/cache': { revalidateTag: tag => calls.push(['revalidate', tag]) },
    'next/navigation': { redirect: url => { throw new Error(`redirect:${url}`) } },
    'next/headers': { cookies: async () => cookieStore },
    './cookies': {
      getCartId: async () => 'cart_preserved', setCartId: async id => calls.push(['refreshCartCookie', id]),
      setAuthToken: async () => calls.push(['authenticated']), getAuthHeaders: async () => ({ authorization: 'Bearer test' }),
      getCacheTag: async name => name,
    },
  }
  const exports = {}
  const js = ts.transpileModule(fs.readFileSync(new URL('../../src/lib/data/customer.ts', import.meta.url), 'utf8'), {
    fileName: coverageFile, compilerOptions: { inlineSourceMap: true, inlineSources: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(js, { exports, require: name => {
    assert(name in dependencies, `Unexpected dependency: ${name}`)
    return dependencies[name]
  }, Buffer, process: { env: { NODE_ENV: 'test' } }, console: { log() {}, error() {}, warn() {} } }, { filename: coverageFile })
  return { functions: exports, calls, values }
}

test('Google sign-in refreshes the existing bag cookie and remembers checkout', async () => {
  const { functions, calls, values } = fixture()
  await assert.rejects(functions.signInWithGoogle(true), /redirect:https:\/\/accounts.google.com/)
  assert.deepEqual(calls, [['refreshCartCookie', 'cart_preserved']])
  assert.equal(values.get('_login_destination'), 'checkout')
})

test('Google callback associates the preserved bag before returning to checkout', async () => {
  const { functions, calls, values } = fixture()
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/checkout\?step=address/)
  assert(calls.find(call => call[0] === 'authenticated'))
  assert(calls.find(call => call[0] === 'transfer' && call[1] === 'cart_preserved'))
  assert.equal(values.has('_login_destination'), false)
})

test('Google callback never accepts an arbitrary return URL', async () => {
  const { functions } = fixture('https://example.org')
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/account$/)
})

test('first Google registration refreshes the customer token and preserves the original guest bag', async () => {
  const { functions, calls } = fixture('checkout', true)
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/checkout\?step=address/)
  assert.deepEqual(calls.filter(call => ['createCustomer','refreshToken','authenticated','transfer'].includes(call[0])), [
    ['createCustomer'], ['refreshToken'], ['authenticated'], ['transfer', 'cart_preserved'],
  ])
})

test('separate bookstores retain the originating storefront during Google login', async () => {
  const { functions, calls } = fixture('checkout', false, true)
  await assert.rejects(functions.signInWithGoogle(true), /redirect:https:\/\/accounts.google.com\/store/)
  assert(calls.some(([kind]) => kind === 'storeGoogle'))
})

test('Google callback replays the pending save and returns to the same page', async () => {
  const { functions, calls, values } = fixture('wishlist', false, false,
    { productId: 'prod_1', type: 'saved', returnTo: '/producto/libro?wl=error' })
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/producto\/libro\?wl=saved&wl_pid=prod_1$/)
  const replay = calls.find(call => call[0] === 'wishlist')
  assert.deepEqual(JSON.parse(JSON.stringify(replay[1])), { product_id: 'prod_1', type: 'saved' })
  assert.match(replay[2], /^Bearer /)
  assert.equal(values.has('_wishlist_pending'), false)
  assert.equal(values.has('_login_destination'), false)
})

test('Google callback never replays an interest in Segundazo: it is saved instead', async () => {
  const { functions, calls } = fixture('wishlist', false, false, { productId: 'prod_1', type: 'interest', returnTo: '/producto/libro' })
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/producto\/libro\?wl=saved&wl_pid=prod_1$/)
  assert.equal(calls.find(call => call[0] === 'wishlist')[1].type, 'saved')
})

test('Google callback reports a failed replay and never follows a foreign returnTo', async () => {
  const { functions } = fixture('wishlist', false, false, { productId: 'prod_gone', type: 'saved', returnTo: '//evil.example' })
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/account\/saved\?wl=error&wl_pid=prod_gone$/)
})

test('Google callback without a readable pending action goes to the saved list', async () => {
  const { functions, calls } = fixture('wishlist', false, false, '{broken')
  await assert.rejects(functions.completeGoogleSignIn('code', 'state', 'co'), /redirect:\/account\/saved$/)
  assert.equal(calls.some(call => call[0] === 'wishlist'), false)
})

test('#7 a failed Google callback keeps next=checkout and never forwards provider details', async () => {
  for (const [destination, expected] of [['checkout', '/account?error=callback_failed&next=checkout'], ['account', '/account?error=callback_failed']]) {
    const failing = fixture(`fail:${destination}`) // the token exchange throws
    failing.values.set('_login_destination', destination)
    await assert.rejects(failing.functions.completeGoogleSignIn('code-secret', 'state-secret', 'co'), (error) => {
      assert.equal(error.message, `redirect:${expected}`)
      assert.ok(!/secret/.test(error.message))
      return true
    })
  }
})

test('#7 only known login error codes produce a fixed message', () => {
  assert.match(loginErrors.loginErrorMessage('google_auth_failed'), /Google/)
  assert.match(loginErrors.loginErrorMessage('callback_failed'), /Inténtalo de nuevo/)
  for (const value of ['<script>alert(1)</script>', 'toString', '__proto__', undefined, ['callback_failed']]) {
    assert.equal(loginErrors.loginErrorMessage(value), null)
  }
  assert.equal(loginErrors.loginErrorPath('google_cancelled', 'wishlist'), '/account?error=google_cancelled')
})

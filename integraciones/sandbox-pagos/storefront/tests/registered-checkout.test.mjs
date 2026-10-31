import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

function fixture(destination = 'checkout') {
  const calls = []
  const values = new Map([['_login_destination', destination]])
  const cookieStore = {
    get: key => ({ value: values.get(key) }),
    set: (key, value) => values.set(key, value),
    delete: key => values.delete(key),
  }
  const token = `test.${Buffer.from(JSON.stringify({ actor_id: 'cus_registered' })).toString('base64url')}.test`
  const dependencies = {
    '@lib/util/storefront-error': { storefrontError: () => 'error' },
    '@lib/util/medusa-error': { default: e => { throw e } },
    '@lib/config': { sdk: {
      auth: { login: async () => ({ location: 'https://accounts.google.com/test' }), callback: async () => token },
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
  const js = ts.transpileModule(fs.readFileSync(new URL('../src/lib/data/customer.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(js, { exports, require: name => {
    assert(name in dependencies, `Unexpected dependency: ${name}`)
    return dependencies[name]
  }, Buffer, process: { env: { NODE_ENV: 'test' } }, console: { log() {}, error() {} } })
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

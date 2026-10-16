import assert from 'node:assert/strict'
const base = process.env.MEDUSA_BACKEND_URL
assert(base, 'MEDUSA_BACKEND_URL is required')
const login = await fetch(`${base}/auth/user/emailpass`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: process.env.MEDUSA_ADMIN_EMAIL, password: process.env.MEDUSA_ADMIN_PASSWORD }),
})
assert.equal(login.status, 200)
const { token } = await login.json()
const keysResponse = await fetch(`${base}/admin/api-keys?type=publishable`, { headers: { authorization: `Bearer ${token}` } })
assert.equal(keysResponse.status, 200)
const { api_keys } = await keysResponse.json()
const key = api_keys.find(k => !k.revoked_at)?.token
assert(key, 'An active publishable key is required')
// Nonexistent identifiers ensure these checks can never place an order or initiate a charge.
for (const [path, body] of [
  ['/store/carts/cart_contract_registered_only/complete', {}],
  ['/store/payment-collections', { cart_id: 'cart_contract_registered_only' }],
  ['/store/payment-collections/paycol_contract_registered_only/payment-sessions', { provider_id: 'pp_system_default' }],
]) {
  for (const auth of [undefined, 'Bearer invalid-contract-token']) {
    const response = await fetch(base + path, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-publishable-api-key': key, ...(auth ? { authorization: auth } : {}) },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, 401, `${path}: expected authentication rejection, got ${response.status}`)
    console.log(`PASS ${auth ? 'invalid session' : 'anonymous'} ${path}: 401`)
  }
}
const catalog = await fetch(`${base}/store/products?limit=1`, { headers: { 'x-publishable-api-key': key } })
assert.equal(catalog.status, 200)
console.log('PASS anonymous catalog browsing: 200')

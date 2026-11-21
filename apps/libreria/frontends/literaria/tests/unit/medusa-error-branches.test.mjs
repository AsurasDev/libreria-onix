import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

const calls = []
const medusaError = createLoader({
  './storefront-error': { storefrontError: value => `safe:${String(value)}` },
})('lib/util/medusa-error.ts').default

test('Medusa errors normalize string, message-less object, null and missing-message families', () => {
  const previous = console.error
  console.error = (...args) => calls.push(args)
  try {
    const response = data => ({ response: { data, status: 400, headers: {} }, config: { url: '/store/test', baseURL: 'https://api.test' } })
    assert.throws(() => medusaError(response('invalid email')), /safe:invalid email/)
    assert.throws(() => medusaError(response({})), /safe:\[object Object\]/)
    assert.throws(() => medusaError(response(null)), /safe:null/)
    assert.throws(() => medusaError({}), /safe:undefined/)
    assert.ok(calls.some(call => call[0] === 'Resource:' && call[1] === 'https://api.test/store/test'))
  } finally { console.error = previous }
})

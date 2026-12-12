const assert = require('node:assert/strict')
const fs = require('node:fs')
const net = require('node:net')

// All successful responses come from real QA services. The injected fault is an
// actual TCP refusal on a closed local port; no catalog HTTP response is mocked.
exports.default = async function () {
  if (process.env.QUALITY_TEST_ENV !== 'docker-local-only' ||
      new URL(process.env.DATABASE_URL).hostname !== 'medusa-db' ||
      new URL(process.env.DIRECTUS_URL).hostname !== 'directus' ||
      new URL(process.env.AKENEO_BASE_URL).hostname !== 'akeneo') throw Error('Solo quality local')
  const { fetchAkeneoBook, fetchDirectusBookParties } = require('/server/src/workflows/inventory-book/sources.js')
  const isbn = JSON.parse(fs.readFileSync('/runtime/source.json'))[0].isbn13
  assert.match(isbn, /^\d{13}$/)
  const directus = await fetchDirectusBookParties(isbn)
  const akeneo = await fetchAkeneoBook(isbn)
  assert.ok(directus?.bookId && akeneo?.title, 'Native source fixture must exist')
  const nativeFetch = globalThis.fetch
  const server = net.createServer()
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const port = server.address().port
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  let refusals = 0
  async function connectionRefused() {
    try {
      await nativeFetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) })
      assert.fail('Expected a real TCP refusal')
    } catch (error) {
      const causes = [error.cause, ...(error.cause?.errors ?? [])]
      assert.ok(causes.some(cause => cause?.code === 'ECONNREFUSED'), 'Must be TCP refusal, not a synthetic error')
      refusals++
      throw error
    }
  }
  for (const target of ['directus', 'akeneo-auth', 'akeneo-product']) {
    let calls = 0, injected = false
    const fetchWithFault = async (url, options) => {
      calls++
      const matches = target === 'directus' ||
        (target === 'akeneo-auth' ? String(url).includes('/oauth/') : String(url).includes('/products/'))
      if (matches && !injected) { injected = true; return connectionRefused() }
      return nativeFetch(url, options)
    }
    const value = target === 'directus' ? await fetchDirectusBookParties(isbn, fetchWithFault) : await fetchAkeneoBook(isbn, fetchWithFault)
    assert.deepEqual(value, target === 'directus' ? directus : akeneo)
    assert.equal(calls, target === 'directus' ? 2 : target === 'akeneo-auth' ? 3 : 4)
    assert.equal(injected, true)
    console.log(`PASS native catalog recovery ${target}: one refusal, unchanged book, ${calls} calls`)
  }
  assert.equal(refusals, 3)
  for (const target of ['directus', 'akeneo']) {
    let calls = 0
    const rejectedIdentity = (url, options) => {
      calls++
      return nativeFetch(url, { ...options, headers: { ...options?.headers, authorization: 'Bearer invalid-quality-identity' } })
    }
    // A deliberately non-Basic OAuth identity is a native Akeneo 422.
    // Keep the exact rejection and the one-request assertion; never accept success.
    const expected = target === 'directus' ? 'Directus libros respondió HTTP 401.' : 'Akeneo OAuth respondió HTTP 422.'
    await assert.rejects(target === 'directus' ? fetchDirectusBookParties(isbn, rejectedIdentity) : fetchAkeneoBook(isbn, rejectedIdentity), { message: expected })
    assert.equal(calls, 1, 'HTTP rejection must not retry')
    console.log(`PASS native catalog rejection ${target}: one request, no retry or fabricated metadata`)
  }
}

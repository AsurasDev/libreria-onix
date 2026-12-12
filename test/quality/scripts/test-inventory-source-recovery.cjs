const assert = require('node:assert/strict')
const fs = require('node:fs')
const net = require('node:net')
const { randomUUID } = require('node:crypto')
const sr = require('node:module').createRequire('/server/package.json')
const { spawn } = require('node:child_process')

// All successful responses come from real QA services. The injected fault is an
// actual TCP refusal on a closed local port; no catalog HTTP response is mocked.
exports.default = async function ({ container }) {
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

  // Exercise the actual workflow and persistence after BOTH catalog reads fail,
  // not just the source helper's successful first retry. All healthy requests
  // still reach native Directus/Akeneo; only TCP connections are interrupted.
  const { Modules, ContainerRegistrationKeys } = sr('@medusajs/framework/utils')
  const { reconcileInventoryBookWorkflow } = sr('/server/src/workflows/inventory-book/index.js')
  const { withSnapshotEvents } = sr('/server/src/workflows/inventory-book/snapshot-events.js')
  const { deleteProductsWorkflow, linkSalesChannelsToStockLocationWorkflow } = sr('@medusajs/medusa/core-flows')
  const inventory = container.resolve(Modules.INVENTORY)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const events = container.resolve(Modules.EVENT_BUS)
  const channelService = container.resolve(Modules.SALES_CHANNEL)
  const savedFilosoficaChannel = process.env.FILOSOFICA_SALES_CHANNEL_ID
  let createdChannel
  const [warehouse] = await container.resolve(Modules.STOCK_LOCATION).listStockLocations({ name: 'warehouse-co' })
  assert.ok(warehouse?.id)
  if (!savedFilosoficaChannel) {
    createdChannel = await channelService.createSalesChannels({ name: 'Quality source recovery ' + randomUUID() })
    await linkSalesChannelsToStockLocationWorkflow(container).run({ input: { id: warehouse.id, add: [createdChannel.id] } })
    process.env.FILOSOFICA_SALES_CHANNEL_ID = createdChannel.id
  }
  const sku = `filosofica-${isbn}`
  assert.equal((await inventory.listInventoryItems({ sku })).length, 0, 'The dedicated source-recovery identity must be new')
  const item = await withSnapshotEvents(events, randomUUID(), context => inventory.createInventoryItems({ sku,
    metadata: { bookstore_id: 'filosofica', book_condition: 'new', isbn,
      erpnext_item_code: 'quality-source-recovery', erpnext_mode: 'on_demand', erpnext_lead_days: 15,
      erpnext_supplier_available: true, erpnext_stocked_quantity: 0, erpnext_supply_origin: 'import',
      erpnext_price_cop: 45000, erpnext_price_approval: 'quality-approved' } }, context))
  let productId
  const reconcile = async () => (await reconcileInventoryBookWorkflow(container).run({ input: { inventoryItemId: item.id } })).result
  const product = async () => (await query.graph({ entity: 'product', filters: { id: productId },
    fields: ['id', 'title', 'status', 'metadata', 'thumbnail', 'variants.id', 'variants.sku', 'variants.prices.amount', 'variants.prices.currency_code'] })).data[0]
  try {
    const initial = await reconcile()
    productId = initial.productId
    assert.equal(initial.status, 'ready')
    const before = await product()
    assert.ok(before.title && before.thumbnail && before.metadata.author && before.metadata.publisher)
    let attempts = 0
    globalThis.fetch = (url, options) => {
      if (String(url).startsWith(process.env.DIRECTUS_URL)) { attempts++; return connectionRefused() }
      return nativeFetch(url, options)
    }
    let failed
    try { failed = await reconcile() } finally { globalThis.fetch = nativeFetch }
    assert.equal(attempts, 2)
    assert.equal(failed.status, 'awaiting_sources')
    assert.equal(failed.retryableSourceRead, true, 'The snapshot must return a retryable rejection, not acknowledge the ERP cursor')
    const pending = await product()
    assert.equal(pending.status, 'draft')
    assert.equal(pending.metadata.catalog_sync_status, 'awaiting_sources')
    for (const key of ['title', 'thumbnail']) assert.equal(pending[key], before[key])
    for (const key of ['author', 'publisher', 'sale_price_cop', 'erpnext_price_approval']) assert.deepEqual(pending.metadata[key], before.metadata[key])
    assert.deepEqual(pending.variants, before.variants, 'No variant/price duplication or replacement on failed reads')
    const recovered = await reconcile()
    assert.equal(recovered.status, 'ready')
    assert.equal(recovered.productId, productId)
    assert.equal((await reconcile()).productId, productId, 'A repeated absolute attempt converges to the same product')
    const after = await product()
    assert.equal(after.status, 'published')
    assert.equal(after.metadata.sale_price_cop, 45000)
    assert.equal(after.metadata.erpnext_supply_origin, 'import')
    assert.equal(after.variants.length, 1)
    assert.equal((await inventory.retrieveInventoryItem(item.id)).metadata.erpnext_stocked_quantity, 0)
    assert.equal((await inventory.listReservationItems({ inventory_item_id: item.id })).length, 0)
    console.log('PASS native workflow: two TCP refusals stay retryable/unpublished, then recover idempotently with unchanged COP/metadata/zero physical stock')

    let rejections = 0
    globalThis.fetch = (url, options) => {
      if (!String(url).startsWith(process.env.DIRECTUS_URL)) return nativeFetch(url, options)
      rejections++
      return nativeFetch(url, { ...options, headers: { ...options?.headers, authorization: 'Bearer invalid-quality-identity' } })
    }
    let rejected
    try { rejected = await reconcile() } finally { globalThis.fetch = nativeFetch }
    assert.equal(rejections, 1)
    assert.equal(rejected.status, 'awaiting_sources')
    assert.equal(rejected.retryableSourceRead, false, 'An actual HTTP rejection must not masquerade as a transport interruption')
    assert.equal((await product()).status, 'draft')
    assert.equal((await reconcile()).status, 'ready')
    console.log('PASS native workflow: real Directus HTTP rejection stays distinct from interrupted transport; no retry or fabricated publication')

    // A second REAL Medusa HTTP process uses the same isolated QA database and
    // authentication. Its Directus transport points at the closed TCP port;
    // neither source responses nor our own snapshot endpoint are mocked.
    const httpProbe = net.createServer()
    await new Promise(resolve => httpProbe.listen(0, '127.0.0.1', resolve))
    const httpPort = httpProbe.address().port
    await new Promise(resolve => httpProbe.close(resolve))
    assert.notEqual(httpPort, port)
    const child = spawn('/server/node_modules/.bin/medusa', ['start', '--host', '127.0.0.1', '--port', String(httpPort)], {
      cwd: '/server', detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MEDUSA_WORKER_MODE: 'server', DIRECTUS_URL: `http://127.0.0.1:${port}` },
    })
    const phases = []
    let buffered = ''
    child.stdout.on('data', data => {
      buffered += data.toString()
      let end
      while ((end = buffered.indexOf('\n')) >= 0) {
        const line = buffered.slice(0, end); buffered = buffered.slice(end + 1)
        try {
          const event = JSON.parse(line.slice(line.indexOf('{')))
          if (event.event === 'commerce_phase') phases.push(event)
        } catch { /* Startup text is not diagnostic evidence. */ }
      }
    })
    child.stderr.resume()
    try {
      const base = `http://127.0.0.1:${httpPort}`
      let healthy = false
      const until = Date.now() + 60_000
      while (Date.now() < until && child.exitCode === null) {
        try { healthy = (await nativeFetch(base + '/health', { signal: AbortSignal.timeout(1000) })).ok } catch {}
        if (healthy) break
        await new Promise(resolve => setTimeout(resolve, 250))
      }
      assert.ok(healthy, `Native fault HTTP process must start (exit ${child.exitCode})`)
      const login = await nativeFetch(base + '/auth/user/emailpass', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@example.com', password: 'Quality-Medusa-local-2026!' }) })
      assert.equal(login.status, 200)
      const { token } = await login.json()
      const [location] = await container.resolve(Modules.STOCK_LOCATION).listStockLocations({ name: 'warehouse-co' })
      assert.ok(location?.id)
      const response = await nativeFetch(base + '/admin/erpnext/snapshot', { method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ isbn, sku, item_code: 'quality-source-recovery', bookstore_id: 'filosofica',
          location_id: location.id, stocked_quantity: 0, mode: 'on_demand', approved_price: 45000,
          price_approval: 'quality-approved', supply_origin: 'import', lead_days: 15, supplier_available: true }),
        signal: AbortSignal.timeout(30_000) })
      const body = await response.json()
      assert.equal(response.status, 503, JSON.stringify(body))
      assert.equal(body.code, 'catalog_sources_temporarily_unavailable')
      assert.equal(body.result.status, 'awaiting_sources')
      assert.equal(body.result.retryableSourceRead, true)
      assert.equal(body.result.productId, productId)
      assert.equal((await inventory.retrieveInventoryItem(item.id)).metadata.erpnext_stocked_quantity, 0)
      assert.equal((await inventory.listReservationItems({ inventory_item_id: item.id })).length, 0)
      console.log('PASS native authenticated HTTP snapshot: two real TCP refusals return 503 with the same product, absolute stock and no reservations')
    } finally {
      fs.writeFileSync('/runtime/source-recovery-http-phases.jsonl', phases.map(event => JSON.stringify(event)).join('\n') + '\n')
      try { process.kill(-child.pid, 'SIGTERM') } catch (error) { if (error.code !== 'ESRCH') throw error }
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 5000))])
      try { process.kill(-child.pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
    }
    assert.equal((await reconcile()).status, 'ready')
  } finally {
    globalThis.fetch = nativeFetch
    if (productId) await deleteProductsWorkflow(container).run({ input: { ids: [productId] } })
    await inventory.deleteInventoryItems(item.id)
    if (createdChannel) {
      await linkSalesChannelsToStockLocationWorkflow(container).run({ input: { id: warehouse.id, remove: [createdChannel.id] } })
      await channelService.deleteSalesChannels(createdChannel.id)
      if (savedFilosoficaChannel === undefined) delete process.env.FILOSOFICA_SALES_CHANNEL_ID
      else process.env.FILOSOFICA_SALES_CHANNEL_ID = savedFilosoficaChannel
    }
  }
}

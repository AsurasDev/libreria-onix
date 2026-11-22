import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const sample = { id: 'order_1', display_id: 101, created_at: '2026-11-19T12:00:00Z', total: 90000, currency_code: 'cop', status: 'processing', fulfillment_status: 'shipped', items: Array.from({ length: 5 }, (_, i) => ({ id: `item_${i}`, title: `Title ${i}`, product_title: `Product ${i}`, quantity: i + 1, thumbnail: `cover-${i}`, unit_price: 10000 + i })) }

const dataSetup = ({ failFetch = false, failMutation = false } = {}) => {
  const calls = []
  const sdk = {
    client: { fetch: async (...args) => { calls.push(['fetch', ...args]); if (failFetch) throw new Error('offline'); return args[0].includes('/store/orders/') ? { order: sample } : { orders: [sample] } } },
    store: { order: {
      requestTransfer: async (...args) => { calls.push(['request', ...args]); if (failMutation) throw new Error('denied'); return { order: sample } },
      acceptTransfer: async (...args) => { calls.push(['accept', ...args]); if (failMutation) throw new Error('denied'); return { order: sample } },
      declineTransfer: async (...args) => { calls.push(['decline', ...args]); if (failMutation) throw new Error('denied'); return { order: sample } },
    } },
  }
  const orders = createLoader({
    '@lib/util/storefront-error': { storefrontError: error => `safe:${error.message}` },
    '@lib/config': { sdk },
    '@lib/util/medusa-error': { __esModule: true, default: error => { throw error } },
    './cookies': { getAuthHeaders: async () => ({ authorization: 'Bearer test' }) },
  })('lib/data/orders.ts')
  return { orders, calls }
}

test('order data reads private details and paginated lists without caching', async () => {
  const x = dataSetup()
  assert.equal((await x.orders.retrieveOrder('order_1')).id, 'order_1')
  assert.equal((await x.orders.listOrders(5, 10, { status: 'completed' }))[0].id, 'order_1')
  const detail = x.calls[0], list = x.calls[1]
  assert.equal(detail[2].cache, 'no-store')
  assert.equal(list[2].query.limit, 5)
  assert.equal(list[2].query.offset, 10)
  assert.equal(list[2].query.status, 'completed')
  assert.equal(list[2].query.order, '-created_at')
  const failed = dataSetup({ failFetch: true })
  await assert.rejects(failed.orders.retrieveOrder('x'), /offline/)
  await assert.rejects(failed.orders.listOrders(), /offline/)
})

test('order transfer actions validate ids and map success or safe failures', async () => {
  let x = dataSetup()
  let form = new FormData()
  assert.deepEqual(await x.orders.createTransferRequest({}, form), { success: false, error: 'Ingresa el identificador del pedido.', order: null })
  form.set('order_id', 'order_1')
  assert.equal((await x.orders.createTransferRequest({}, form)).success, true)
  assert.equal((await x.orders.acceptTransferRequest('order_1', 'token')).success, true)
  assert.equal((await x.orders.declineTransferRequest('order_1', 'token')).success, true)
  assert.deepEqual(x.calls.filter(call => ['request', 'accept', 'decline'].includes(call[0])).map(call => call[0]), ['request', 'accept', 'decline'])
  x = dataSetup({ failMutation: true })
  assert.equal((await x.orders.createTransferRequest({}, form)).error, 'safe:denied')
  assert.equal((await x.orders.acceptTransferRequest('order_1', 'token')).error, 'safe:denied')
  assert.equal((await x.orders.declineTransferRequest('order_1', 'token')).error, 'safe:denied')
})

const starterCard = fulfillment => createLoader({
  react: { ...React, useMemo: fn => fn() },
  '@modules/common/components/ui': { Button: ({ children, ...props }) => h('button', props, children) },
  '@modules/products/components/thumbnail': { __esModule: true, default: ({ thumbnail }) => h('i', null, thumbnail) },
  '@modules/common/components/localized-client-link': { __esModule: true, default: ({ href, children }) => h('a', { href }, children) },
  '@lib/util/money': { convertToLocale: ({ amount, currency_code }) => `${currency_code} ${amount}` },
})('modules/account/components/order-card/index.tsx').default

test('starter order card renders totals, item overflow and every fulfillment timeline state', async () => {
  for (const [status, completed] of [['pending', 1], ['fulfilled', 2], ['partially_shipped', 2], ['delivered', 3], ['partially_delivered', 3]]) {
    const Card = starterCard(status)
    const html = await renderHtml(h(Card, { order: { ...sample, fulfillment_status: status } }))
    assert.match(html, /#.*101/)
    assert.match(html, /cop 90000/)
    assert.match(html, /15 items/)
    assert.equal((html.match(/class="is-done"/g) || []).length, completed)
    assert.equal((html.match(/data-testid="order-item"/g) || []).length, 3)
    assert.match(html, /\+.*11/)
    assert.match(html, /href="\/account\/orders\/details\/order_1"/)
  }
  const Card = starterCard()
  const html = await renderHtml(h(Card, { order: { ...sample, items: undefined, fulfillment_status: null } }))
  assert.match(html, /0 item/)
})

const editorialSetup = expanded => {
  const writes = []
  const Card = createLoader({
    react: { ...React, useState: () => [expanded, value => writes.push(value)] },
    '../../components/CoverArtwork': { __esModule: true, default: ({ children }) => h('i', null, children) },
    '@modules/literaria/lib/util': { fmtCOP: value => `COP ${value}` },
  })('modules/literaria/templates/account/OrderCard.tsx').OrderCard
  return { Card, writes }
}
const findButton = node => Array.isArray(node) ? node.map(findButton).find(Boolean) : React.isValidElement(node) ? (node.type === 'button' ? node : findButton(node.props.children)) : null

test('editorial order card toggles collapsed covers and expanded line details', async () => {
  let x = editorialSetup(false)
  let tree = x.Card({ order: sample })
  let html = await renderHtml(tree)
  assert.match(html, /Product 0/)
  assert.match(html, /Despachado/)
  assert.match(html, /COP 90000/)
  assert.match(html, /↓/)
  assert.doesNotMatch(html, /order-card__detail/)
  findButton(tree).props.onClick()
  assert.deepEqual(x.writes, [true])

  x = editorialSetup(true)
  tree = x.Card({ order: { ...sample, status: 'unknown' } })
  html = await renderHtml(tree)
  assert.match(html, /unknown/)
  assert.match(html, /↑/)
  assert.equal((html.match(/class="order-line"/g) || []).length, 5)
  assert.match(html, /COP 10000/)
  findButton(tree).props.onClick()
  assert.deepEqual(x.writes, [false])
})

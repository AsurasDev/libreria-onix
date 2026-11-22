import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const workflow = JSON.parse(fs.readFileSync(new URL('../../workflows/03-segundazo-inventory.json', import.meta.url)))
const node = type => workflow.nodes.find(n => n.type === `n8n-nodes-base.${type}`)
const validate = body => vm.runInNewContext(`(function(){${node('code').parameters.jsCode}})()`, { $json: { body } })
const snapshot = { bookstore_id: 'segundazo-libros', book_condition: 'used', sku: 'segundazo-copy-1', mode: 'stock', stocked_quantity: 1, isbn: '9788433980830' }
test('requires stored header authentication at both ends and returns the reconciliation result', () => {
  assert.equal(node('webhook').parameters.authentication, 'headerAuth')
  assert.equal(node('webhook').parameters.responseMode, 'lastNode')
  assert.equal(node('httpRequest').parameters.genericAuthType, 'httpHeaderAuth')
  assert.equal(node('httpRequest').parameters.options.timeout, 120000)
  assert.equal(node('httpRequest').parameters.options.response, undefined)
  assert.equal(node('httpRequest').retryOnFail, true)
})
test('passes the absolute snapshot unchanged so retries cannot add stock', () => {
  assert.equal(validate(snapshot)[0].json, snapshot)
  assert.equal(node('httpRequest').parameters.jsonBody, '={{ JSON.stringify($json) }}')
})
test('rejects other libraries and ambiguous or on-demand copy identifiers', () => {
  for (const patch of [{ bookstore_id: 'literaria' }, { book_condition: 'new' }, { sku: snapshot.isbn }, { mode: 'on_demand' }]) {
    assert.throws(() => validate({ ...snapshot, ...patch }))
  }
})

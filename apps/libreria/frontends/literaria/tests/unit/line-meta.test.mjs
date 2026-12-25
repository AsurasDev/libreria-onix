import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const { bookLineMeta } = createLoader({})('modules/literaria/lib/line-meta.ts')

test('bag line meta prefers bibliographic data and falls back to the variant title', () => {
  assert.equal(bookLineMeta({ product: { metadata: { author: 'Ana', format: 'Rústica', pages: 120.4 } } }), 'por Ana · Rústica · 120 pp')
  assert.equal(bookLineMeta({ product: { metadata: { author: '  ', pages: 'abc', format: 7 } }, variant_title: 'ISBN' }), 'ISBN')
  assert.equal(bookLineMeta({ product: { metadata: { pages: 0 } } }), '')
  assert.equal(bookLineMeta({ product: null, variant_title: null }), '')
  assert.equal(bookLineMeta({}), '')
})

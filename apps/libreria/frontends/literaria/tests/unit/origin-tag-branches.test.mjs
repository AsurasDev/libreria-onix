import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

const module = createLoader({ '../lib/delivery': { LEAD_DAYS: { localBogota: 1, import: 15 } } })('modules/literaria/components/OriginTag.tsx')

test('origin labels distinguish local, arrived, imported and unknown books in both densities', () => {
  assert.equal(module.originLabel({}), null)
  assert.equal(module.originLabel({ origin: 'local' }), 'En stock local · 1 día hábil en Bogotá')
  assert.equal(module.originLabel({ origin: 'local', compact: true }), 'Stock local')
  assert.equal(module.originLabel({ origin: 'import', importStage: 'local' }), 'Ya llegó · disponible pronto')
  assert.equal(module.originLabel({ origin: 'import', importStage: 'local', compact: true }), 'Ya llegó')
  assert.equal(module.originLabel({ origin: 'import', leadDays: 1 }), 'Importación · ~1 día hábil')
  assert.equal(module.originLabel({ origin: 'import', leadDays: 0 }), 'Importación · ~15 días hábiles')
  assert.equal(module.originLabel({ origin: 'import', compact: true }), 'Importación')
})

test('origin tag omits unknown origins and marks compact imports', async () => {
  assert.equal(module.default({ origin: null }), null)
  const html = await renderHtml(React.createElement(module.default, { origin: 'import', compact: true }))
  assert.match(html, /origin-tag--import/)
  assert.match(html, /origin-tag--compact/)
  assert.match(html, /Importación/)
})

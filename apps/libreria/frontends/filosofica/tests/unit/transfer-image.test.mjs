import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

test('transfer illustration renders its complete fixed SVG scene', async () => {
  const TransferImage = createLoader()('modules/order/components/transfer-image/index.tsx').default
  const html = await renderHtml(React.createElement(TransferImage, { 'aria-label': 'Transfer' }))
  assert.match(html, /<svg[^>]*width="280"[^>]*height="181"/)
  assert.equal((html.match(/<clipPath/g) || []).length, 6)
  assert.ok((html.match(/<path/g) || []).length >= 15)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

test('hero logo renders every visual variant with bounded animation and accessible decoration', async () => {
  const HeroLogo = createLoader({ '@lib/store-brand': { storeName: 'Filosófica' } })('modules/literaria/components/HeroLogo.tsx').default
  for (const variant of ['asterisco', 'sello', 'estrella', 'sol', 'doble', 'vinilo', 'liquido', 'tinta']) {
    const html = await renderHtml(React.createElement(HeroLogo, { variant, speed: 9, label: 'Libros · ' }))
    assert.match(html, /aria-hidden="true"/)
    assert.match(html, new RegExp(`hero-logo--${variant === 'asterisco' ? 'asterisco' : variant === 'tinta' ? 'liquido' : variant}`))
    assert.ok(html.includes('9s') || html.includes('5.94s'), variant)
  }
})

test('hero logo defaults to the ink identity and store label', async () => {
  const HeroLogo = createLoader({ '@lib/store-brand': { storeName: 'Filosófica' } })('modules/literaria/components/HeroLogo.tsx').default
  const html = await renderHtml(React.createElement(HeroLogo))
  assert.match(html, /hero-logo--tinta/); assert.match(html, /hl-ink/)
})

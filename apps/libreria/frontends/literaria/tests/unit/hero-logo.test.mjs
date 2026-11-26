import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

test('hero logo renders every visual variant with bounded animation and accessible decoration', async () => {
  const HeroLogo = createLoader({ '@lib/store-brand': { storeName: 'Literaria' } })('modules/literaria/components/HeroLogo.tsx').default
  for (const variant of ['asterisco', 'sello', 'estrella', 'sol', 'doble', 'vinilo', 'liquido', 'tinta']) {
    const html = await renderHtml(React.createElement(HeroLogo, { variant, speed: 9, label: 'Libros · ' }))
    assert.match(html, /aria-hidden="true"/)
    assert.match(html, new RegExp(`hero-logo--${variant === 'asterisco' ? 'asterisco' : variant === 'tinta' ? 'liquido' : variant}`))
    assert.ok(html.includes('9s') || html.includes('5.94s'), variant)
  }
})

test('hero logo defaults to the ink identity and store label', async () => {
  const HeroLogo = createLoader({ '@lib/store-brand': { storeName: 'Literaria' } })('modules/literaria/components/HeroLogo.tsx').default
  const html = await renderHtml(React.createElement(HeroLogo))
  assert.match(html, /hero-logo--tinta/)
  assert.match(html, /hl-ink/)
})

test('ink ornament keeps the original teardrop, rising droplet and filament (#2 A1)', async () => {
  const HeroLogo = createLoader({ '@lib/store-brand': { storeName: 'Literaria' } })('modules/literaria/components/HeroLogo.tsx').default
  const html = await renderHtml(React.createElement(HeroLogo, { variant: 'tinta' }))
  assert.match(html, /M100,40 C140,40 158,72 158,104 C158,138 132,168 100,168/)
  assert.match(html, /stdDeviation="5"/)
  assert.match(html, /0 0 0 24 -12/)
  assert.match(html, /values="22; 8; 40; 22"/)
  assert.match(html, /values="3; 1\.5; 4; 3"/)
  assert.match(html, /rotate\(-22 82 78\)/)
  assert.doesNotMatch(html, /animateTransform/)
  const liquid = await renderHtml(React.createElement(HeroLogo, { variant: 'liquido', speed: 10 }))
  assert.match(liquid, /hl-goo/)
  assert.doesNotMatch(liquid, /hero-logo--tinta/)
  assert.equal((liquid.match(/<circle/g) || []).length, 3)
  assert.match(liquid, /14s/)
})

test('hero subtitle italicises the original phrase only when the copy contains it (#2 A2)', async () => {
  const { HeroSubtitle } = createLoader({
    '@lib/store-brand': { storeName: 'Literaria' },
    '../../components/HeroLogo': { __esModule: true, default: () => null },
    '../../components/SplitChars': { __esModule: true, default: () => null },
  })('modules/literaria/templates/home/Hero.tsx')
  const html = await renderHtml(React.createElement(HeroSubtitle, { text: 'Una librería sobre lo que se escribe, lo que se piensa.' }))
  assert.equal(html, '<p>Una librería sobre <em>lo que se escribe</em>, lo que se piensa.</p>')
  const plain = await renderHtml(React.createElement(HeroSubtitle, { text: 'Libros con historia.' }))
  assert.equal(plain, '<p>Libros con historia.</p>')
})

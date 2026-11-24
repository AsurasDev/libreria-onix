// Filosófica's own copy of the layout and home component checks. It used to
// re-export Literaria's file; the stores are independent (FRONTENDS.md) and the
// shared file pulled Literaria into every Filosófica impact plan.
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

test('navigation loads locale state and renders menu, brand, account and cart controls', async () => {
  const calls = []
  const Nav = createLoader({
    '@lib/store-brand': { storeName: 'Tienda Prueba' },
    '@lib/data/locales': { listLocales: async () => { calls.push('locales'); return [{ code: 'es' }, { code: 'en' }] } },
    '@lib/data/locale-actions': { getLocale: async () => { calls.push('locale'); return 'es' } },
    '@modules/common/components/localized-client-link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '@modules/layout/components/cart-button': { __esModule: true, default: () => h('button', { 'data-cart': true }, 'Bolsa (2)') },
    '@modules/layout/components/side-menu': { __esModule: true, default: ({ locales, currentLocale }) => h('aside', { 'data-locales': locales.length, 'data-current': currentLocale }) },
  })('modules/layout/templates/nav/index.tsx').default
  const html = await renderHtml(await Nav())
  assert.deepEqual(calls.sort(), ['locale', 'locales'])
  assert.match(html, /data-locales="2"/); assert.match(html, /data-current="es"/)
  assert.match(html, /Tienda Prueba/); assert.match(html, /href="\/account"/); assert.match(html, /data-cart/)
})

const font = variable => () => ({ variable })
test('root layout exports branded metadata and toggles telemetry for each store identity', async () => {
  const old = process.env.STORE_TELEMETRY_ENABLED
  try {
    for (const identity of [
      { isSegundazo: false, isFilosofica: false, expected: 'literaria' },
      { isSegundazo: false, isFilosofica: true, expected: 'filosofica' },
      { isSegundazo: true, isFilosofica: false, expected: 'segundazo-libros' },
    ]) {
      for (const telemetry of [false, true]) {
        process.env.STORE_TELEMETRY_ENABLED = String(telemetry)
        const module = createLoader({
          '@lib/store-brand': { ...identity, storeName: 'Marca', storeDescription: 'Descripción' }, '@lib/util/env': { getSiteURL: () => 'https://example.test' },
          'next/script': { __esModule: true, default: props => h('script', props) },
          'next/font/google': { Bricolage_Grotesque: font('bricolage'), Newsreader: font('newsreader'), JetBrains_Mono: font('mono'), DM_Serif_Display: font('dm-serif'), Source_Serif_4: font('source-serif'), IBM_Plex_Mono: font('plex-mono') },
          'styles/globals.css': {},
        })('app/layout.tsx')
        assert.equal(module.metadata.title.default, 'Marca — Librería · Bogotá')
        assert.equal(module.metadata.description, 'Descripción')
        assert.equal(module.metadata.metadataBase.href, 'https://example.test/')
        const html = await renderHtml(h(module.default, null, h('span', null, 'Contenido')))
        assert.match(html, new RegExp(`data-bookstore="${identity.expected}"`)); assert.match(html, /lang="es"/); assert.match(html, /Contenido/)
        assert.equal(html.includes('/api/telemetry/client.js'), telemetry)
      }
    }
  } finally { process.env.STORE_TELEMETRY_ENABLED = old }
})

test('hero responds to tweak events, cleans listeners and renders all editorial text', async () => {
  const writes = [], effects = [], listeners = new Map(), removed = []
  let stateIndex = 0
  const values = ['tinta', 12]
  const oldWindow = globalThis.window
  globalThis.window = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: (name, fn) => removed.push([name, fn]) }
  try {
    const Hero = createLoader({
      react: { ...React, useState: initial => { const index = stateIndex++; return [values[index] ?? initial, value => writes.push([index, value])] }, useEffect: fn => effects.push(fn) },
      '@lib/store-brand': { storeName: 'Marca' },
      '../../components/HeroLogo': { __esModule: true, default: ({ variant, speed }) => h('i', { 'data-logo': variant, 'data-speed': speed }) },
      '../../components/SplitChars': { __esModule: true, default: ({ text }) => h('b', null, text) },
    })('modules/literaria/templates/home/Hero.tsx').default
    const tree = Hero({ texts: { hero_location: 'Bogotá', hero_tagline: 'Libros', hero_season: '2026', hero_subtitle: 'Leer', hero_shipping: 'Envíos', hero_pickup: 'Recogida' }, catalogCount: 321 })
    const cleanup = effects[0]()
    listeners.get('literaria:tweaks')({ detail: { heroLogo: 'sol', heroLogoSpeed: 4 } })
    listeners.get('literaria:tweaks')({ detail: null })
    cleanup()
    assert.deepEqual(writes, [[0, 'sol'], [1, 4]])
    assert.equal(removed[0][0], 'literaria:tweaks')
    const html = await renderHtml(tree)
    for (const value of ['Bogotá', 'Libros', '2026', 'Leer', '321', 'títulos en catálogo', 'Envíos', 'Recogida', 'Marca']) assert.match(html, new RegExp(value))
  } finally { globalThis.window = oldWindow }
})

test('cover renders every size, rotation, publisher/author and edition fallbacks', async () => {
  const Cover = createLoader({
    '@lib/store-brand': { storeName: 'Marca' },
    './CoverArtwork': { __esModule: true, default: ({ children }) => h('section', null, children) },
  })('modules/literaria/components/Cover.tsx').default
  const dimensions = { sm: [140, 210], md: [240, 360], lg: [380, 570], xl: [480, 720] }
  for (const [size, [width, height]] of Object.entries(dimensions)) {
    const html = await renderHtml(h(Cover, { book: { title: 'Libro', author: 'Ana', publisher: 'Editorial', pages: 120, year: 2026, color: '#fff', fg: '#000' }, size, rotate: 3 }))
    assert.match(html, new RegExp(`width:${width}px`)); assert.match(html, new RegExp(`height:${height}px`)); assert.match(html, /rotate\(3deg\)/)
    assert.match(html, /Marca/); assert.match(html, /· Editorial/); assert.match(html, /Ana/); assert.match(html, /120 pp/)
  }
  const html = await renderHtml(h(Cover, { book: { title: 'Sin datos', author: '', publisher: '', pages: 0, year: 2024, color: '', fg: '' } }))
  assert.doesNotMatch(html, /cover__author/); assert.match(html, /Edición 2024/); assert.doesNotMatch(html, /Marca ·/)
})

test('fast delivery icon forwards default/custom sizing, color and accessibility attributes', async () => {
  const Icon = createLoader({})('modules/common/icons/fast-delivery.tsx').default
  let html = await renderHtml(h(Icon, { 'aria-label': 'Entrega rápida' }))
  assert.match(html, /width="16"/); assert.match(html, /stroke="currentColor"/); assert.equal((html.match(/<path/g) || []).length, 6)
  html = await renderHtml(h(Icon, { size: 32, color: 'red', className: 'fast' }))
  assert.match(html, /width="32"/); assert.match(html, /stroke="red"/); assert.match(html, /class="fast"/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const load = createLoader(nextMocks)
const h = React.createElement
const navModule = () => load('modules/filosofica/components/Nav.tsx')
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])

test('#57: the nav only links the logo, the account and the bag', async () => {
  const { default: Nav } = navModule()
  const html = await renderHtml(h(Nav, { cartCount: 3 }))
  assert.deepEqual(hrefs(html), ['/', '/account', '/bolsa'])
  for (const gone of ['/autor', '/editorial', '/account/saved', 'Guardados', 'Buscar', 'Autores', 'Editoriales', 'Menú']) {
    assert.ok(!html.includes(gone), gone)
  }
  assert.match(html, /aria-label="Principal"/)
  assert.match(html, /class="nav fi fi-nav"/)
})

test('#57: the logo is the faceted «filosófica.» block and keeps an accessible name', async () => {
  const { default: Nav } = navModule()
  const html = await renderHtml(h(Nav, { cartCount: 0 }))
  assert.match(html, /<a[^>]*href="\/"[^>]*aria-label="Filosófica, inicio"/)
  assert.match(html, /<span class="nav__brand-blk" aria-hidden="true">filosófica\.<\/span>/)
  const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')
  assert.match(css, /font-size: clamp\(24px, 2\.3vw, 34px\)/)
  assert.match(css, /background: var\(--facet-shade\), var\(--accent\);\s*clip-path: var\(--facet-clip\)/)
  assert.match(css, /\.nav__brand:hover \.nav__brand-blk,\s*\.fi-nav \.nav__brand:focus-visible \.nav__brand-blk \{\s*color: var\(--paper\);\s*background: var\(--facet-shade\), var\(--ink\);/)
})

test('#57: Cuenta shows the reader first name with a session and the bag keeps its count label', async () => {
  const { default: Nav, accountLabel, bagLabel } = navModule()
  assert.equal(accountLabel(null), 'Cuenta')
  assert.equal(accountLabel('   '), 'Cuenta')
  assert.equal(accountLabel(' María '), 'María')
  assert.equal(bagLabel(1), 'Ver bolsa, 1 artículo')
  assert.equal(bagLabel(0), 'Ver bolsa, 0 artículos')
  const guest = await renderHtml(h(Nav, { cartCount: 1 }))
  assert.match(guest, /aria-label="Cuenta"[^>]*>Cuenta</)
  assert.match(guest, /aria-label="Ver bolsa, 1 artículo"/)
  const reader = await renderHtml(h(Nav, { cartCount: 2, accountName: 'María' }))
  assert.match(reader, /aria-label="Cuenta de María"[^>]*>María</)
  assert.match(reader, /<span class="count" aria-hidden="true">2<\/span>/)
})

test('#57: the shell mounts the Filosófica nav with the reader name instead of the inherited one', () => {
  const shell = readFileSync(new URL('../../src/modules/literaria/components/Shell.tsx', import.meta.url), 'utf8')
  assert.match(shell, /import Nav from "@modules\/filosofica\/components\/Nav"/)
  assert.match(shell, /<Nav cartCount=\{cartCount\} accountName=\{customer\?\.firstName \?\? null\} \/>/)
  // ⌘K keeps opening the search overlay without a nav button.
  assert.match(shell, /e\.key\.toLowerCase\(\) === "k"/)
})

test('#57: Filosófica owns its layout test instead of re-exporting Literaria', () => {
  const own = readFileSync(new URL('./layout-home-components-extra.test.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(own, /literaria\/tests/)
  assert.match(own, /DM_Serif_Display: font\('dm-serif'\)/)
})

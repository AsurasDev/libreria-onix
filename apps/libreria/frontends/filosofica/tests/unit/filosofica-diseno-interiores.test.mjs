// Páginas interiores con el diseño de Filosófica (canvas «Filosófica — Inicio»):
// estilo global, pie en tinta, cuenta, búsqueda y autor.
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { readFileSync } from 'node:fs'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'

const h = React.createElement
const css = readFileSync(new URL('../../src/styles/filosofica.css', import.meta.url), 'utf8')

test('every page uses the Filosófica type and palette, not the inherited Literaria ones', () => {
  const block = css.match(/html\[data-bookstore="filosofica"\] \{([^}]*)\}/)
  assert.ok(block, 'tokens scoped to the Filosófica document')
  for (const token of [
    '--bg: #E2DCCF;', '--fg: #1E1A16;', '--accent: #C2914F;', '--ink: #1B1814;',
    '--font-display: var(--font-dm-serif)', '--font-serif: var(--font-source-serif)', '--font-mono: var(--font-plex-mono)',
    'font-synthesis-weight: none;',
  ]) assert.ok(block[1].includes(token), token)
  // The scope beats literaria.css's :root without !important.
  const layout = readFileSync(new URL('../../src/app/layout.tsx', import.meta.url), 'utf8')
  assert.match(layout, /data-bookstore=\{isSegundazo \? "segundazo-libros" : isFilosofica \? "filosofica" : "literaria"\}/)
})

test('the footer is ink with paper text, as in the design', () => {
  const rule = css.match(/\.fi-footer \{([^}]*)\}/)
  assert.ok(rule)
  assert.match(rule[1], /background: var\(--ink\);/)
  assert.match(rule[1], /--fg: #E8DFCF;/)
})

test('account login uses the design title, in tú', async () => {
  const load = createLoader({
    ...nextMocks,
    '@modules/account/components/google-button': { __esModule: true, default: ({ label }) => h('button', null, label) },
  })
  const { default: LoginTemplate } = load('modules/account/templates/login-template.tsx')
  const html = await renderHtml(h(LoginTemplate, {}))
  assert.match(html, /<div class="account-auth__eyebrow">Mi cuenta<\/div>/)
  assert.match(html, /<h1 class="account-auth__title">Ingresa <em>a tu cuenta<\/em>\.<\/h1>/)
  assert.ok(!html.includes('Qué bueno'))
  assert.ok(html.includes('Continuar con Google'))
})

test('author page bio: a short lead and the rest folded at a sentence end', () => {
  const { splitBio, SHORT_BIO_CHARS } = createLoader(nextMocks)('modules/filosofica/lib/short-bio.ts')
  assert.equal(SHORT_BIO_CHARS, 280)
  assert.deepEqual(splitBio('  Corta.  '), { lead: 'Corta.', rest: '' })
  const long = 'Nace en Röcken en 1844. ' + 'Estudia filología clásica en Bonn y en Leipzig. '.repeat(8)
  const { lead, rest } = splitBio(long)
  assert.ok(lead.length <= 280 && lead.endsWith('.'), lead)
  assert.ok(rest.length > 0)
  assert.equal(`${lead} ${rest}`, long.trim())
  // Without a sentence break inside the limit the bio stays whole.
  const oneSentence = 'a'.repeat(400)
  assert.deepEqual(splitBio(oneSentence), { lead: oneSentence, rest: '' })
})

const searchView = (q) => createLoader({
  ...nextMocks,
  'next/navigation': { ...nextMocks['next/navigation'], useSearchParams: () => new URLSearchParams({ q }) },
})('modules/literaria/templates/search/SearchView.tsx').default

const book = (over = {}) => ({
  id: 'prod_1', slug: 'x', title: 'Así habló Zaratustra', author: 'Friedrich Nietzsche', publisher: 'Alianza',
  year: 2011, country: 'DE', pages: 504, genre: 'Filosofía', collection: 'moderna', price: 52000, stock: 1,
  color: '#111', fg: '#fff', isbn: '9788420674179', ...over,
})
const author = (name, over = {}) => ({ slug: name.toLowerCase().replace(/\s+/g, '-'), name, country: '', bio: '', ...over })

test('search: only authors with titles, name matches first, and the catalog size stays visible', async () => {
  const SearchView = searchView('Nietzsche')
  const html = await renderHtml(h(SearchView, {
    books: [book(), book({ id: 'prod_2', title: 'Psicología y alquimia', author: 'Carl Gustav Jung' })],
    authors: [
      author('Friedrich Nietzsche', { country: 'DE', born: 1844, died: 1900 }),
      author('Gilles Deleuze', { bio: 'Escribió Nietzsche y la filosofía.' }),
      author('Carl Gustav Jung', { bio: 'Dio un seminario sobre el Zaratustra de Nietzsche.' }),
    ],
    publishers: [], collections: [],
  }))
  assert.match(html, /href="\/autor\/friedrich-nietzsche"/)
  assert.ok(!html.includes('href="/autor/gilles-deleuze"'), 'an author with no titles is not a result')
  assert.ok(!html.includes('href="/autor/carl-gustav-jung"'), 'a bio mention loses to an author named like the term')
  assert.match(html.replace(/<!-- -->/g, ""), /footer-find__eyebrow-hint">2 títulos · 3 autores ·/)
})

test('search: a term that names no author still finds authors by biography', async () => {
  const SearchView = searchView('alquimia')
  const html = await renderHtml(h(SearchView, {
    books: [book({ author: 'Carl Gustav Jung' })],
    authors: [author('Carl Gustav Jung', { bio: 'Estudió la alquimia.' })],
    publishers: [], collections: [],
  }))
  assert.match(html, /href="\/autor\/carl-gustav-jung"/)
})

test('frequent searches are introduced with «Prueba con»', async () => {
  const { default: FrequentSearches } = createLoader(nextMocks)('modules/literaria/components/FrequentSearches.tsx')
  const html = await renderHtml(h(FrequentSearches, { onSearch: () => {} }))
  assert.match(html, /<span class="footer-find__chips-label">Prueba con<\/span>/)
  assert.ok(!html.includes('Búsquedas frecuentes'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createLoader, nextMocks } from '../support/load.mjs'

const load = createLoader(nextMocks)
const src = (path) => new URL(`../../src/${path}`, import.meta.url)

test('#56: Filosófica sells only the eight philosophy collections, in the design order and colors', () => {
  const { COLLECTION_DEFINITIONS, collectionsWithKnown } = load('modules/literaria/data/books.ts')
  assert.deepEqual(
    COLLECTION_DEFINITIONS.map(c => [c.slug, c.short, c.bg]),
    [
      ['antigua', 'Filosofía antigua', '#C2914F'],
      ['moderna', 'Filosofía moderna', '#8FA3B0'],
      ['contemporanea', 'Pensamiento contemporáneo', '#C8714A'],
      ['etica', 'Ética y política', '#A3A27A'],
      ['latinoamericana', 'Pensamiento latinoamericano', '#C98F86'],
      ['estetica', 'Estética', '#A8A196'],
      ['ensayo', 'Ensayo', '#D9644E'],
      ['nuevos', 'Novedades', '#93A48A'],
    ],
  )
  for (const literature of ['ficcion', 'poesia', 'cronica', 'teatro', 'clasicos', 'editorial-indie']) {
    assert.ok(!collectionsWithKnown([]).some(c => c.slug === literature), literature)
  }
})

test('#56: every philosophy collection has its own blurb on the collection page', () => {
  const page = readFileSync(src('app/[countryCode]/(main)/coleccion/[slug]/page.tsx'), 'utf8')
  for (const slug of ['antigua', 'moderna', 'contemporanea', 'etica', 'latinoamericana', 'estetica', 'ensayo', 'nuevos']) {
    assert.match(page, new RegExp(`\\n  ${slug}:\\n`), slug)
  }
  assert.doesNotMatch(page, /Novelas, cuentos|Texto dramático|periodismo narrativo/)
})

test('#56: the store description and home metadata talk about philosophy, not fiction or poetry', async () => {
  const brand = createLoader()('lib/store-brand.ts')
  assert.equal(brand.isFilosofica, true)
  assert.match(brand.storeDescription, /filosofía/)
  assert.doesNotMatch(brand.storeDescription, /ficción|poesía/i)
  const home = readFileSync(src('app/[countryCode]/(main)/page.tsx'), 'utf8')
  assert.match(home, /description: storeDescription/)
  assert.doesNotMatch(home, /ficción, ensayo y poesía/)
})

test('#56: the home defaults match the approved tweaks and map to the design classes', () => {
  const cfg = load('modules/filosofica/home-config.ts')
  assert.deepEqual({ ...cfg.HOME_CONFIG }, {
    categoryStyle: 'fichas', categoryLines: 2, topNumbers: 'contorno', cardHover: 'ficha', showTop10: true,
  })
  assert.ok(Object.isFrozen(cfg.HOME_CONFIG))
  assert.deepEqual(cfg.homeConfigClasses(), ['mn-cats-2'])
  assert.deepEqual(
    cfg.homeConfigClasses({ categoryStyle: 'texto', categoryLines: 1, topNumbers: 'solido', cardHover: 'zoom', showTop10: false }),
    ['mn-cats-text', 'mn-top-solid', 'mn-hover-zoom'],
  )
  assert.deepEqual([...cfg.HOME_ROW_COLLECTIONS], ['contemporanea', 'moderna', 'antigua', 'etica', 'latinoamericana', 'ensayo'])
  assert.equal(cfg.MIN_ROW_BOOKS, 2)
  assert.equal(cfg.TOP_SIZE, 10)
  assert.equal(cfg.PICK_HOVER_DELAY_MS, 140)
  assert.equal(cfg.ROW_PAGE_RATIO, 0.85)
})

test('#56: the visual tokens live under .fi and point at textures bundled with the styles', () => {
  const css = readFileSync(src('styles/filosofica.css'), 'utf8')
  const globals = readFileSync(src('styles/globals.css'), 'utf8')
  assert.match(globals, /@import "\.\/filosofica\.css";/)
  for (const token of ['--paper: #E2DCCF', '--ink: #1B1814', '--accent: #C2914F', '--facet-shade:']) assert.ok(css.includes(token), token)
  // Scoped: the inherited Literaria pages keep their own :root palette until they are redesigned.
  assert.doesNotMatch(css, /:root/)
  for (const svg of ['plate', 'plate-cover', 'facets']) {
    assert.ok(css.includes(`url("./filosofica/${svg}.svg")`), svg)
    const file = src(`styles/filosofica/${svg}.svg`)
    assert.ok(existsSync(file), svg)
    assert.doesNotMatch(readFileSync(file, 'utf8'), /<script|javascript:|<foreignObject/i, svg)
  }
})

test('#56: the design fonts are loaded with next/font and exposed to the tokens', () => {
  const layout = readFileSync(src('app/layout.tsx'), 'utf8')
  for (const [font, variable] of [['DM_Serif_Display', '--font-dm-serif'], ['Source_Serif_4', '--font-source-serif'], ['IBM_Plex_Mono', '--font-plex-mono']]) {
    assert.match(layout, new RegExp(`${font}\\(`), font)
    assert.ok(layout.includes(`variable: "${variable}"`), variable)
  }
  assert.doesNotMatch(layout, /fonts\.googleapis\.com/)
  const css = readFileSync(src('styles/filosofica.css'), 'utf8')
  for (const variable of ['--font-dm-serif', '--font-source-serif', '--font-plex-mono']) assert.ok(css.includes(`var(${variable})`), variable)
})

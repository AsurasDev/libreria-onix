import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

const setup = response => {
  const calls = []
  globalThis.fetch = async (...args) => { calls.push(args); return response }
  const module = createLoader({ '@lib/store-brand': { isSegundazo: false } })('modules/literaria/data/store-texts.ts')
  return { module, calls }
}

test('store texts accept only non-empty configured values and send the publishable key', async () => {
  const previousKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
  const previousUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
  process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY = 'pk_test'
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL = 'https://backend.test'
  const previousFetch = globalThis.fetch
  try {
    const x = setup({ ok: true, json: async () => ({ store: { metadata: { ui_texts: {
      hero_location: 'Bogotá', hero_tagline: '', hero_season: null, manifesto_text: 'Manifiesto propio',
    } } } }) })
    const result = await x.module.getStoreTexts()
    assert.equal(result.hero_location, 'Bogotá')
    assert.equal(result.manifesto_text, 'Manifiesto propio')
    assert.equal(result.hero_tagline, x.module.DEFAULT_TEXTS.hero_tagline)
    assert.equal(result.hero_season, x.module.DEFAULT_TEXTS.hero_season)
    assert.equal(x.calls[0][0], 'https://backend.test/store?fields=+metadata')
    assert.equal(x.calls[0][1].headers['x-publishable-api-key'], 'pk_test')
  } finally {
    globalThis.fetch = previousFetch
    if (previousKey === undefined) delete process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
    else process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY = previousKey
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
    else process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL = previousUrl
  }
})

test('missing metadata and service failures fall back to the complete local copy', async () => {
  const previousFetch = globalThis.fetch
  try {
    let x = setup({ ok: true, json: async () => ({ store: null }) })
    assert.deepEqual(await x.module.getStoreTexts(), x.module.DEFAULT_TEXTS)
    x = setup({ ok: false, status: 503 })
    assert.deepEqual(await x.module.getStoreTexts(), x.module.DEFAULT_TEXTS)
  } finally { globalThis.fetch = previousFetch }
})

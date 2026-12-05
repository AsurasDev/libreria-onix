import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader, nextMocks } from '../support/load.mjs'

const book = (collection) => ({ id: `p_${collection}`, slug: `s_${collection}`, title: 't', collection })

function page(books, calls = []) {
  const load = createLoader({
    ...nextMocks,
    '@modules/literaria/lib/data': {
      listAllBooks: async () => books,
      listBooksByCategory: async (slug) => { calls.push(slug); return books.filter((b) => b.collection === slug) },
    },
  })
  return load('app/[countryCode]/(main)/coleccion/[slug]/page.tsx')
}
const meta = (mod, slug) => mod.generateMetadata({ params: Promise.resolve({ countryCode: 'co', slug }) })

test('F08: an unknown collection slug triggers notFound in metadata, so no generic title can override the 404 title', async () => {
  const mod = page([book('poesia')])
  await assert.rejects(meta(mod, 'qa-no-existe'), (e) => e.digest === 'NEXT_NOT_FOUND')
  await assert.rejects(mod.default({ params: Promise.resolve({ countryCode: 'co', slug: 'qa-no-existe' }) }), (e) => e.digest === 'NEXT_NOT_FOUND')
})

test('F08: known collections (even empty), the catalog and dynamic collections with books keep their titles', async () => {
  const calls = []
  const mod = page([book('indie-extra')], calls)
  assert.equal((await meta(mod, 'todos')).title, 'Catálogo completo')
  assert.equal((await meta(mod, 'estetica')).title, 'Estética', 'known but empty: no 404, no fetch needed')
  assert.deepEqual(calls, [])
  assert.equal((await meta(mod, 'indie-extra')).title, 'Indie Extra', 'dynamic slug with published books')
  assert.deepEqual(calls, ['indie-extra'])
})

test('F08: product, author and publisher pages also 404 from metadata instead of returning a generic title', async () => {
  const load = createLoader({
    ...nextMocks,
    '@modules/literaria/lib/data': { getBookByHandle: async () => null, getAuthor: async () => undefined, getPublisher: async () => undefined, listAllBooks: async () => [], getAllAuthors: async () => [], getAllPublishers: async () => [], listBooksByAuthor: async () => [], listBooksByCategory: async () => [], listBooksByPublisher: async () => [] },
    '@lib/data/cart': { addToCart: async () => {} },
  })
  for (const file of ['producto', 'autor', 'editorial']) {
    const mod = load(`app/[countryCode]/(main)/${file}/[slug]/page.tsx`)
    await assert.rejects(mod.generateMetadata({ params: Promise.resolve({ countryCode: 'co', slug: 'nope' }) }), (e) => e.digest === 'NEXT_NOT_FOUND', file)
  }
})

test('F08: the generic "Colección" title no longer exists', async () => {
  const mod = page([])
  for (const slug of ['todos', 'ficcion', 'nope']) {
    try { assert.notEqual((await meta(mod, slug)).title, 'Colección') } catch (e) { assert.equal(e.digest, 'NEXT_NOT_FOUND') }
  }
})

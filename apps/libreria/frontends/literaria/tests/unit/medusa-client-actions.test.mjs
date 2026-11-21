import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)

const setup = responses => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push([url, options])
    const next = responses.shift()
    if (next instanceof Error) throw next
    return { ok: next?.ok !== false, status: next?.status || 200, statusText: next?.statusText || 'OK', json: async () => next?.body || next || {} }
  }
  return { api: createLoader()('modules/literaria/data/medusa-client.ts'), calls }
}

test('collection authors map API records and handle found, missing and failed slugs', async () => {
  let x = setup([{ collections: [{ id: 'a1', handle: 'ana', title: 'Ana', metadata: { country: 'CO' } }] }, { collections: [{ id: 'a1', handle: 'ana', title: 'Ana' }] }, { collections: [] }])
  assert.deepEqual(await x.api.getAuthors(), [{ id: 'a1', handle: 'ana', title: 'Ana', metadata: { country: 'CO' } }])
  assert.equal((await x.api.getAuthorBySlug('ana')).title, 'Ana')
  assert.equal(await x.api.getAuthorBySlug('missing'), null)
  assert.match(x.calls[1][0], /collections\?handle=ana/)
  x = setup([{ ok: false, status: 500, statusText: 'Down' }, new Error('offline')])
  assert.deepEqual(await x.api.getAuthors(), [])
  assert.equal(await x.api.getAuthorBySlug('ana'), null)
})

test('publisher categories normalize optional metadata and validate parent ownership', async () => {
  const rich = { id: 'p1', handle: 'editorial', name: 'Editorial', parent_category: { handle: 'editoriales' }, metadata: { city: 'Bogotá', since: '1999', type: 'independiente', blurb: 'Texto', logo: 'logo.png' } }
  const sparse = { id: 'p2', handle: 'sparse', name: 'Sparse', parent_category: { handle: 'editoriales' }, metadata: { city: '', since: 'x', type: '', blurb: '', logo: '' } }
  let x = setup([{ product_categories: [rich, sparse, { ...rich, id: 'other', parent_category: { handle: 'autores' } }], count: 3 }, { product_categories: [rich] }, { product_categories: [{ ...rich, parent_category: { handle: 'otro' } }] }])
  const publishers = await x.api.getPublishers()
  assert.equal(publishers.length, 2)
  assert.deepEqual(publishers[0], { slug: 'editorial', name: 'Editorial', city: 'Bogotá', since: 1999, type: 'independiente', blurb: 'Texto', logo: 'logo.png' })
  assert.equal(publishers[1].since, undefined)
  assert.equal((await x.api.getPublisherBySlug('editorial')).name, 'Editorial')
  assert.equal(await x.api.getPublisherBySlug('wrong'), null)
  x = setup([new Error('offline'), { ok: false, status: 503 }])
  assert.deepEqual(await x.api.getPublishers(), [])
  assert.equal(await x.api.getPublisherBySlug('x'), null)
})

test('author categories normalize metadata, encode slugs and reject unrelated categories', async () => {
  const author = { id: 7, handle: 'ana', name: 'Ana', parent_category: { handle: 'autores' }, metadata: { country: 'CO', born: 1980, died: 2020, bio: 'Bio', image: 'ana.jpg' } }
  let x = setup([{ product_categories: [author], count: 1 }, { product_categories: [author] }, { product_categories: [{ ...author, parent_category: { handle: 'editoriales' } }] }])
  const list = await x.api.getAuthorCategories()
  assert.deepEqual(list[0], { id: '7', handle: 'ana', name: 'Ana', metadata: { country: 'CO', born: 1980, died: 2020, bio: 'Bio', image: 'ana.jpg' } })
  assert.equal((await x.api.getAuthorCategoryBySlug('ana maría')).name, 'Ana')
  assert.match(x.calls[1][0], /ana%20mar%C3%ADa/)
  assert.equal(await x.api.getAuthorCategoryBySlug('wrong'), null)
  x = setup([new Error('offline'), { ok: false, status: 500 }])
  assert.deepEqual(await x.api.getAuthorCategories(), [])
  assert.equal(await x.api.getAuthorCategoryBySlug('x'), null)
})

test('missing arrays, absent counts and invalid optional party metadata stay bounded', async () => {
  process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY = 'pk_test'
  const odd = { id: null, handle: 2, name: false, parent_category: { handle: 'autores' },
    metadata: { country: 1, born: '1980', died: null, bio: [], image: {} } }
  let x = setup([
    {},
    { product_categories: [odd] },
    { product_categories: [{ id: 'p', handle: 'numeric', name: 'Numeric', parent_category: { handle: 'editoriales' },
      metadata: { city: 4, since: 2001, type: null, blurb: 9, logo: false } }] },
    {}, {},
  ])
  assert.deepEqual(await x.api.getAuthors(), [])
  const authors = await x.api.getAuthorCategories()
  assert.deepEqual(authors[0], { id: 'null', handle: '2', name: 'false', metadata: {
    country: undefined, born: undefined, died: undefined, bio: undefined, image: undefined } })
  const publishers = await x.api.getPublishers()
  assert.equal(publishers[0].since, 2001)
  assert.equal(publishers[0].city, undefined)
  assert.equal(await x.api.getPublisherBySlug('missing'), null)
  assert.equal(await x.api.getAuthorCategoryBySlug('missing'), null)
  assert.equal(x.calls[0][1].method, 'GET')
  assert.equal(x.calls[0][1].headers['x-publishable-api-key'], 'pk_test')
  delete process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
})

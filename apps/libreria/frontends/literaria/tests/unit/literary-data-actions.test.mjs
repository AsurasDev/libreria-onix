import test from 'node:test'
import assert from 'node:assert/strict'
const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const reportsOrigins = !process.cwd().endsWith('/segundazo')

const products = [
  { id: 'p1', handle: '9780000000001', title: 'Uno', author: 'Ána Ríos', publisher: 'Ediciones Sur', collection: 'ficcion', description: 'larga', subjects: ['x'], territories: ['CO'], originalPriceReference: { amount: 1 }, public: true },
  { id: 'p2', handle: 'filosofica-9780000000002', title: 'Dos', author: 'Bob', publisher: 'Otra Casa', collection: 'ensayo', description: 'larga', public: true },
  { id: 'hidden', handle: 'hidden', title: 'Oculto', author: '', publisher: '', collection: '', public: false },
]

const setup = ({ failProducts = false, failAuthors = false, failPublishers = false, missingAuthor = false, missingPublisher = false, origins = { p1: { origin: 'import' } } } = {}) => {
  const calls = []
  const listProducts = async options => {
    calls.push(['products', options])
    if (failProducts) throw new Error('offline')
    const ids = options.queryParams?.id
    const handle = options.queryParams?.handle
    const rows = ids ? products.filter(p => ids.includes(p.id)) : handle ? products.filter(p => p.handle === handle) : products
    return { response: { products: rows } }
  }
  const authorCategory = { id: 'cat_ana', handle: 'ana-rios', name: 'Ana Ríos', metadata: { country: 'CO', born: 1970, died: 2020, bio: 'Bio', image: 'ana.jpg' } }
  const publisher = { slug: 'ediciones-sur', name: 'Ediciones Sur', city: 'Bogotá' }
  const data = createLoader({
    react: { cache: fn => fn },
    './book-url': { isbnFromBookSlug: value => value === 'book-slug' ? '9780000000001' : null },
    '@lib/data/products': { listProducts, listBookOrigins: async ids => { calls.push(['origins', ids]); return origins } },
    '../data/medusa-client': {
      getAuthorCategories: async () => { if (failAuthors) throw new Error('authors offline'); return [authorCategory, { id: 'cat_bob', handle: 'bob', name: 'Bob' }] },
      getAuthorCategoryBySlug: async slug => { if (failAuthors) throw new Error('author offline'); return missingAuthor || slug === 'missing' ? null : authorCategory },
      getPublishers: async () => { if (failPublishers) throw new Error('publishers offline'); return [publisher] },
      getPublisherBySlug: async () => { if (failPublishers) throw new Error('publisher offline'); return missingPublisher ? null : publisher },
    },
    './book-adapter': {
      isPublicCatalogProduct: product => product.public !== false,
      productToBook: product => ({ ...product, slug: product.handle, price: 10000, year: 2026, pages: 100, genre: 'Narrativa', format: 'Tapa blanda', origin: product.book_origin?.origin ?? null }),
    },
  })('modules/literaria/lib/data.ts')
  return { data, calls }
}

test('full and detail catalog queries attach reported origins, hide private products and trim listing-only fields', async () => {
  const x = setup()
  const all = await x.data.listAllBooks('co')
  assert.equal(all.length, 2)
  assert.equal(all[0].origin, reportsOrigins ? 'import' : null)
  for (const key of ['description', 'subjects', 'territories', 'originalPriceReference']) assert.equal(key in all[0], false)
  const allCall = x.calls.find(call => call[0] === 'products')[1]
  assert.equal(allCall.fetchAll, true)
  assert.match(allCall.queryParams.fields, /-description/)
  const originCall = x.calls.find(call => call[0] === 'origins')
  assert.equal(Boolean(originCall), reportsOrigins)
  if (originCall) assert.deepEqual(originCall[1], ['p1', 'p2'])

  let detail = await x.data.getBookByHandle('book-slug', 'co')
  assert.equal(detail.id, 'p1')
  assert.equal(detail.description, 'larga')
  detail = await x.data.getBookByHandle('filosofica-9780000000002', 'co')
  assert.equal(detail.id, 'p2')
  assert.equal(await x.data.getBookByHandle('missing', 'co'), null)
})

test('account list query deduplicates and bounds ids and fails safely', async () => {
  let x = setup()
  assert.deepEqual(await x.data.listBooksByIds([], 'co'), [])
  const ids = Array.from({ length: 120 }, (_, i) => i % 2 ? 'p1' : 'p2')
  const books = await x.data.listBooksByIds(ids, 'co')
  assert.deepEqual(books.map(book => book.id).sort(), ['p1', 'p2'])
  const query = x.calls.find(call => call[0] === 'products')[1].queryParams
  assert.deepEqual(query.id, ['p2', 'p1'])
  assert.equal(query.limit, 2)
  x = setup({ failProducts: true })
  assert.deepEqual(await x.data.listBooksByIds(['p1'], 'co'), [])
})

test('category, author and publisher listings cover found, missing and failed boundaries', async () => {
  let x = setup()
  assert.deepEqual((await x.data.listBooksByCategory('ficcion', 'co')).map(book => book.id), ['p1'])
  assert.deepEqual((await x.data.listBooksByPublisher('ediciones-sur', 'co')).map(book => book.id), ['p1'])
  assert.deepEqual((await x.data.listBooksByAuthor('ana-rios', 'co')).map(book => book.id), ['p1', 'p2'])
  const authorQuery = x.calls.find(call => call[0] === 'products' && call[1].queryParams?.category_id)[1]
  assert.deepEqual(authorQuery.queryParams.category_id, ['cat_ana'])

  x = setup({ missingAuthor: true })
  assert.deepEqual(await x.data.listBooksByAuthor('missing', 'co'), [])
  x = setup({ failAuthors: true })
  assert.deepEqual(await x.data.listBooksByAuthor('ana-rios', 'co'), [])
  x = setup({ failProducts: true })
  assert.deepEqual(await x.data.listBooksByAuthor('ana-rios', 'co'), [])
})

test('author and publisher directories map optional metadata and absorb unavailable catalog services', async () => {
  let x = setup()
  const authors = await x.data.getAllAuthors()
  assert.deepEqual(authors[0], { slug: 'ana-rios', name: 'Ana Ríos', country: 'CO', born: 1970, died: 2020, bio: 'Bio', image: 'ana.jpg' })
  assert.equal(authors[1].country, undefined)
  assert.deepEqual(await x.data.getAllPublishers(), [{ slug: 'ediciones-sur', name: 'Ediciones Sur', city: 'Bogotá' }])
  assert.equal((await x.data.getAuthor('ana-rios')).name, 'Ana Ríos')
  assert.equal((await x.data.getPublisher('ediciones-sur')).name, 'Ediciones Sur')

  x = setup({ missingAuthor: true, missingPublisher: true })
  assert.equal(await x.data.getAuthor('missing'), undefined)
  assert.equal(await x.data.getPublisher('missing'), undefined)
  x = setup({ failAuthors: true, failPublishers: true })
  assert.deepEqual(await x.data.getAllAuthors(), [])
  assert.deepEqual(await x.data.getAllPublishers(), [])
  assert.equal(await x.data.getAuthor('ana-rios'), undefined)
  assert.equal(await x.data.getPublisher('ediciones-sur'), undefined)
})

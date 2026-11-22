import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const book = (slug, author, publisher, pages = 100) => ({ slug, title: slug, author, publisher, pages, color: '#abc', fg: '#111' })
const author = { slug: 'ana-rios', name: 'Ana Ríos', country: 'Colombia', born: 1970, died: 2020, bio: 'Ensayista y narradora.', image: 'ana.jpg' }
const publisher = { slug: 'ediciones-sur', name: 'Ediciones Sur', type: 'Independiente', city: 'Bogotá', since: 2000, blurb: 'Libros del sur.', logo: 'sur.png' }

const setup = ({ missingAuthor = false, missingPublisher = false, failBooks = false, plain = false } = {}) => {
  const calls = []
  const books = [book('uno', 'Ana Ríos', 'Ediciones Sur', 120), book('dos', 'Ana Ríos', 'Otra Casa', 80)]
  const authors = [author, ...Array.from({ length: 10 }, (_, i) => ({ slug: `otro-${i}`, name: `Otro ${i}`, country: i % 2 ? 'Chile' : '', born: i === 0 ? 1980 : null, died: i === 0 ? 2020 : null, image: i === 1 ? 'other.jpg' : undefined }))]
  const publishers = [publisher, { slug: 'otra', name: 'Otra Casa', type: 'Universitaria', city: 'Cali', since: 1990, logo: 'otra.png' }, { slug: 'nueva', name: 'Nueva', type: '', city: '', since: null }]
  const data = {
    getAuthor: async slug => { calls.push(['getAuthor', slug]); return missingAuthor ? undefined : plain ? { slug, name: 'Solo', country: '', born: null, died: null, bio: '', image: undefined } : author },
    listBooksByAuthor: async (...args) => { calls.push(['authorBooks', ...args]); if (failBooks) throw new Error('offline'); return plain ? [] : books },
    getAllAuthors: async () => authors,
    getPublisher: async slug => { calls.push(['getPublisher', slug]); return missingPublisher ? undefined : plain ? { slug, name: 'Solo', type: '', city: '', since: null, blurb: '', logo: undefined } : publisher },
    listBooksByPublisher: async (...args) => { calls.push(['publisherBooks', ...args]); if (failBooks) throw new Error('offline'); return plain ? [] : books },
    getAllPublishers: async () => publishers,
    listAllBooks: async country => { calls.push(['allBooks', country]); if (failBooks) throw new Error('offline'); return [...books, book('tres', 'Otro 0', 'Otra Casa', 50)] },
  }
  const mocks = {
    '@lib/store-brand': { storeName: 'Librería Prueba' },
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    'next/navigation': { notFound: () => { throw Object.assign(new Error('not found'), { digest: 'NEXT_NOT_FOUND' }) } },
    '@modules/literaria/components/BookRow': { __esModule: true, default: ({ book, index }) => h('article', { 'data-row': book.slug, 'data-index': index }, book.title) },
    '@modules/literaria/components/ImageSlot': { __esModule: true, default: props => h('i', { 'data-src': props.src || 'none', 'data-alt': props.alt, 'data-shape': props.shape }) },
    '@modules/literaria/lib/data': data,
  }
  const loader = createLoader(mocks)
  return {
    authorModule: loader('app/[countryCode]/(main)/autor/[slug]/page.tsx'),
    publisherModule: loader('app/[countryCode]/(main)/editorial/[slug]/page.tsx'),
    calls,
  }
}
const props = slug => ({ params: Promise.resolve({ countryCode: 'co', slug }) })

test('author metadata and page render biography, totals, catalog and eight alternatives', async () => {
  const x = setup()
  assert.deepEqual(await x.authorModule.generateMetadata(props('ana-rios')), { title: 'Ana Ríos', description: 'Ensayista y narradora.' })
  const html = (await renderHtml(await x.authorModule.default(props('ana-rios')))).replaceAll('<!-- -->', '')
  assert.match(html, /src="ana.jpg"/)
  assert.match(html, /Ana <em>Ríos<\/em>/)
  assert.match(html, /Ensayista y narradora/)
  assert.match(html, /1970 — 2020/)
  assert.match(html, />2<\/strong><span>Títulos/)
  assert.match(html, />200<\/strong><span>Páginas/)
  assert.match(html, /data-row="uno"/)
  assert.match(html, /Otro 0/)
  assert.match(html, /1 título/)
  assert.equal((html.match(/class="profile-other__cell"/g) || []).length, 8)
  assert.ok(x.calls.some(call => call[0] === 'authorBooks' && call[1] === 'ana-rios' && call[2] === 'co'))
})

test('author page handles empty and failed catalogs without inventing biography or totals', async () => {
  for (const options of [{ plain: true }, { plain: true, failBooks: true }]) {
    const x = setup(options)
    const html = await renderHtml(await x.authorModule.default(props('solo')))
    assert.match(html, /Solo/)
    assert.match(html, /No tenemos títulos de este autor/)
    assert.match(html, /Páginas en total/)
    assert.match(html, /—/)
    assert.doesNotMatch(html, /profile-portrait__image/)
    assert.doesNotMatch(html, /profile-hero__bio/)
  }
})

test('author metadata and page both fail closed for an unknown slug', async () => {
  let x = setup({ missingAuthor: true })
  await assert.rejects(x.authorModule.generateMetadata(props('nadie')), error => error.digest === 'NEXT_NOT_FOUND')
  x = setup({ missingAuthor: true })
  await assert.rejects(x.authorModule.default(props('nadie')), error => error.digest === 'NEXT_NOT_FOUND')
})

test('publisher metadata and page render identity, trajectory, authors and alternatives', async () => {
  const x = setup()
  assert.deepEqual(await x.publisherModule.generateMetadata(props('ediciones-sur')), { title: 'Ediciones Sur', description: 'Libros del sur.' })
  const html = (await renderHtml(await x.publisherModule.default(props('ediciones-sur')))).replaceAll('<!-- -->', '')
  assert.match(html, /src="sur.png"/)
  assert.match(html, /Ediciones <em>Sur<\/em>/)
  assert.match(html, /Independiente/)
  assert.match(html, /Desde 2000/)
  assert.match(html, /Libros del sur/)
  assert.match(html, />2<\/strong><span>Títulos/)
  assert.match(html, />1<\/strong><span>Autores publicados/)
  assert.match(html, /Años de trayectoria/)
  assert.match(html, /Otra Casa/)
  assert.match(html, /2 títulos/)
  assert.match(html, /data-row="dos"/)
})

test('publisher page handles an empty catalog and omits unknown optional identity facts', async () => {
  for (const options of [{ plain: true }, { plain: true, failBooks: true }]) {
    const x = setup(options)
    const html = await renderHtml(await x.publisherModule.default(props('solo')))
    assert.match(html, /No tenemos títulos de esta editorial/)
    assert.doesNotMatch(html, /profile-portrait__image/)
    assert.doesNotMatch(html, /Años de trayectoria/)
    assert.doesNotMatch(html, /profile-hero__bio/)
  }
})

test('publisher metadata and page both fail closed for an unknown slug', async () => {
  let x = setup({ missingPublisher: true })
  await assert.rejects(x.publisherModule.generateMetadata(props('ninguna')), error => error.digest === 'NEXT_NOT_FOUND')
  x = setup({ missingPublisher: true })
  await assert.rejects(x.publisherModule.default(props('ninguna')), error => error.digest === 'NEXT_NOT_FOUND')
})

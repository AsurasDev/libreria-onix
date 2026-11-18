const fs = require('node:fs')

function publicPactState(fixture) {
  if (!fixture.region_id || !fixture.publishable_key || !fixture.segundazo_publishable_key ||
      !fixture.books?.[0]?.isbn13 || !fixture.import_book?.isbn13) {
    throw new Error('Incomplete QA catalog fixture for Pact verification')
  }
  return {
    region_id: fixture.region_id,
    publishable_key: fixture.publishable_key,
    segundazo_publishable_key: fixture.segundazo_publishable_key,
    books: fixture.books.map(({ isbn13 }) => ({ isbn13 })),
    import_book: { isbn13: fixture.import_book.isbn13 },
  }
}

module.exports = { publicPactState }

if (require.main === module) {
  if (process.env.QUALITY_TEST_ENV !== 'docker-local-only' ||
      new URL(process.env.DATABASE_URL).hostname !== 'medusa-db') {
    throw new Error('Pact state export is restricted to the disposable QA database')
  }
  const fixture = JSON.parse(fs.readFileSync('/runtime/fixture.json', 'utf8'))
  process.stdout.write(JSON.stringify(publicPactState(fixture)))
}

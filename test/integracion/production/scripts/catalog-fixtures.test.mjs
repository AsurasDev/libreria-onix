import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { frontendCatalogContract } from '../../fixtures/catalog.mjs';
import { hydrateRetainedBooks, makeBooks } from '../lib/runtime.mjs';

const validIsbn13 = (isbn) => {
  const sum = [...isbn.slice(0, 12)].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0
  );
  return Number(isbn.at(-1)) === (10 - (sum % 10)) % 10;
};

test('genera cinco libros completos, activos y distinguibles', () => {
  const runId = 'PW-RWY-20260820120000';
  const books = makeBooks(runId);

  assert.equal(books.length, 5);
  assert.deepEqual(books.map((book) => book.isbn13), [
    '9797553066508',
    '9799514106193',
    '9794436873628',
    '9794873489222',
    '9790074582601'
  ]);
  assert.deepEqual(books.map((book) => book.price.amount), [14.90, 16.90, 13.50, 18.90, 15.50]);
  assert.deepEqual(books.map((book) => book.stock), [7, 11, 5, 9, 4]);
  assert.equal(new Set(books.map((book) => book.isbn13)).size, 5);
  for (const book of books) {
    assert.match(book.title, new RegExp(`^${runId}`));
    assert.ok(book.subtitle);
    assert.ok(book.author.displayName);
    assert.ok(book.publisher);
    assert.ok(book.description.length > 100);
    assert.ok(book.sourceDescription);
    assert.ok(book.price.amount > 0);
    assert.equal(book.price.currency, 'EUR');
    assert.equal(book.price.territory, 'ES');
    assert.equal(book.price.type, '02');
    assert.ok(book.subjects.length >= 2);
    assert.ok(book.pageCount > 0);
    assert.ok(book.weight > 0);
    assert.equal(book.countryCode, 'CO');
    assert.equal(book.languageCode, 'spa');
    assert.equal(book.year, 2026);
    assert.match(book.coverAssetPath, /^covers\//);
    assert.match(book.author.assetPath, /^authors\//);
    assert.match(book.publisherAssetPath, /^publishers\//);
    assert.equal(book.locationCode, 'warehouse-co');
    assert.equal(book.active, true);
    assert.equal(book.isbn13.length, 13);
    assert.equal(validIsbn13(book.isbn13), true);
  }
});

test('el JSON de contrato frontend coincide byte a byte con la fuente canónica', async () => {
  const stored = await readFile(
    new URL('../../fixtures/frontend-catalog-contract.json', import.meta.url),
    'utf8'
  );
  assert.equal(stored, `${JSON.stringify(frontendCatalogContract(), null, 2)}\n`);
});

test('migra un manifiesto retenido anterior sin perder sus identificadores', () => {
  const [current] = makeBooks('PW-RWY-LEGACY');
  const legacy = { ...current, genre: undefined, collectionSlug: undefined, directus: { bookId: 'book-1' } };
  const [hydrated] = hydrateRetainedBooks('PW-RWY-LEGACY', [legacy]);
  assert.equal(hydrated.genre, 'Ficción');
  assert.equal(hydrated.collectionSlug, 'ficcion');
  assert.deepEqual(hydrated.directus, { bookId: 'book-1' });
});

test('el onix-sync local publica referencias de portada mediante Directus', async () => {
  const runner = await readFile(new URL('../../run-local.sh', import.meta.url), 'utf8');
  const service = runner.slice(
    runner.indexOf('docker run -d --name libreria-onix-e2e-onix-sync'),
    runner.indexOf('wait_for_http http://onix-sync:3000/health')
  );
  assert.match(service, /-e DIRECTUS_PUBLIC_URL=http:\/\/directus:8055/);
});

test('el fixture visual publicado atraviesa la misma barrera de catálogo', async () => {
  const server = await readFile(
    new URL('../../scripts/storefront-contract-api.mjs', import.meta.url),
    'utf8'
  );
  assert.match(server, /catalog_sync_status: 'ready'/);
  assert.match(server, /thumbnail: files\.cover\.assetUrl/);
  assert.doesNotMatch(server, /\/e2e\/catalog/);
});

test('el inventario productivo fuerza una reconciliación síncrona antes de validar', async () => {
  const runtime = await readFile(new URL('../lib/runtime.mjs', import.meta.url), 'utf8');
  assert.match(runtime, /medusaAdminRequest\('\/admin\/catalog\/reconcile'/);
  assert.match(runtime, /reconciled\.result\?\.status !== 'ready'/);
});

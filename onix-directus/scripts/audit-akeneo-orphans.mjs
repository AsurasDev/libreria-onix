import { findAkeneoOrphans } from '../src/akeneo-orphans.mjs';
import { akeneoClientFromEnvironment } from '../src/akeneo-client.mjs';
import { poolFromEnvironment, readBooks } from '../src/directus-read.mjs';

const apply = process.argv.includes('--apply');
const confirmation = 'DELETE_AKENEO_PRODUCTS_NOT_IN_DIRECTUS';

const pool = poolFromEnvironment();
let books;
try {
  books = await readBooks(pool);
} finally {
  await pool.end();
}

if (apply && books.length === 0) {
  throw new Error('Directus no devolvió libros; se cancela la purga para evitar un borrado total accidental.');
}
if (apply && process.env.AKENEO_ORPHAN_PURGE_CONFIRM !== confirmation) {
  throw new Error(`Para purgar define AKENEO_ORPHAN_PURGE_CONFIRM=${confirmation}.`);
}

const akeneo = akeneoClientFromEnvironment();
const products = [];
for await (const product of akeneo.list('products')) products.push(product);

const orphans = findAkeneoOrphans(products, books.map((book) => book.isbn13));
const deleted = [];
if (apply) {
  for (const orphan of orphans) {
    await akeneo.request(`/products/${encodeURIComponent(orphan.identifier)}`, {
      method: 'DELETE'
    });
    deleted.push(orphan.identifier);
  }
}

console.log(JSON.stringify({
  mode: apply ? 'apply' : 'dry-run',
  directusBooks: books.length,
  akeneoProducts: products.length,
  orphans,
  deleted
}, null, 2));

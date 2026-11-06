import { akeneoClientFromEnvironment } from '../../../apps/catalogo-libros/src/akeneo-client.mjs';
import { catalogFixtures } from '../fixtures/catalog.mjs';

const client = akeneoClientFromEnvironment();
const payload = catalogFixtures.map((book) => ({
  identifier: book.isbn13,
  values: {
    marketing_copy: [{ locale: 'es_ES', scope: null, data: book.description }]
  }
}));
const summary = await client.upsertMany('products', payload, { label: 'completar productos' });

if (summary.failed || summary.ok !== payload.length) {
  throw new Error(`Akeneo no aceptó los campos comerciales: ${JSON.stringify(summary)}`);
}

console.log(JSON.stringify({
  target: 'akeneo',
  products: payload.map((book) => book.identifier),
  completed: true
}));

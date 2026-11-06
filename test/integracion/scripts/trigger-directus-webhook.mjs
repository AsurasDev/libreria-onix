import { clientFromEnvironment } from '../../../apps/catalogo-libros/src/directus-client.mjs';
import { fixedIsbns } from '../fixtures/catalog.mjs';

const isbns = [process.env.TRIGGER_ISBN ?? fixedIsbns[0]];
const client = clientFromEnvironment();
await client.login();

const emitted = [];
for (const isbn13 of isbns) {
  const query = new URLSearchParams({
    'filter[isbn13][_eq]': isbn13,
    fields: 'id,isbn13,active',
    limit: '1'
  });
  const response = await client.request(`/items/books?${query}`);
  const book = response.data?.[0];
  if (!book) throw new Error(`Directus no contiene el ISBN ${isbn13}.`);

  // Reescribir el mismo valor es deliberado: emite items.update sin modificar
  // el fixture y permite repetir la prueba tantas veces como sea necesario.
  await client.request(`/items/books/${book.id}`, {
    method: 'PATCH',
    body: { active: book.active }
  });
  emitted.push({ id: book.id, isbn13 });
}

console.log(JSON.stringify({
  ok: true,
  event: 'items.update',
  collection: 'books',
  emitted
}));

import { deleteCanonicalAssets } from '../src/catalog-assets.mjs';
import { canonicalIsbns } from '../src/catalog-fixtures.mjs';
import { clientFromEnvironment } from '../src/directus-client.mjs';

const client = clientFromEnvironment();
await client.login();

const removeItems = async (collection, filter) => {
  const params = new URLSearchParams({ limit: '-1', fields: 'id' });
  for (const [field, operator, value] of filter) {
    params.set(`filter[${field}][${operator}]`, value);
  }
  const items = (await client.request(`/items/${collection}?${params}`)).data;
  for (const item of items) {
    await client.request(`/items/${collection}/${item.id}`, { method: 'DELETE' });
  }
  return items.length;
};

const books = await removeItems('books', [['isbn13', '_in', canonicalIsbns.join(',')]]);
const contributors = await removeItems('contributors', [
  ['name_identifier_scheme', '_eq', 'Librería ONIX']
]);
const organizations = await removeItems('organizations', [
  ['name_identifier_scheme', '_eq', 'Librería ONIX']
]);
const distributor = await removeItems('organizations', [
  ['name', '_eq', 'Distribuciones Medusa — Datos de ejemplo']
]);
const files = await deleteCanonicalAssets(client);

console.log(JSON.stringify({
  books,
  contributors,
  organizations: organizations + distributor,
  files: files.length,
  storageObjectsDeletedByDirectus: files.map((file) => ({ id: file.id, storage: file.storage }))
}, null, 2));

import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { collections } from '../src/schema.mjs';
import { clientFromEnvironment } from '../src/directus-client.mjs';

// Run with an existing Directus administrator and its database connection.
// Only this field/index collection are provisioned; no catalog bootstrap/seeds.
const client = clientFromEnvironment();
await client.login();
const user = await client.request('/users/me?fields=role.policies.policy.admin_access,policies.policy.admin_access');
if (![...(user.data?.role?.policies ?? []), ...(user.data?.policies ?? [])]
  .some(access => access.policy?.admin_access === true)) throw new Error('Se requiere acceso administrativo de Directus.');
const exists = path => client.exists(path, { forbiddenAsMissing: true });
const field = collections.find(c => c.collection === 'books').fields.find(f => f.field === 'content');
if (!await exists('/fields/books/content')) await client.request('/fields/books', { method: 'POST', body: field });
const chunks = collections.find(c => c.collection === 'book_content_chunks');
if (!await exists('/collections/book_content_chunks')) await client.request('/collections', { method: 'POST', body: chunks });
if (!await exists('/relations/book_content_chunks/book_id')) await client.request('/relations', {
  method: 'POST', body: { collection: 'book_content_chunks', field: 'book_id', related_collection: 'books',
    meta: { many_collection: 'book_content_chunks', many_field: 'book_id', one_collection: 'books', one_field: null, one_deselect_action: 'delete' },
    schema: { on_update: 'NO ACTION', on_delete: 'CASCADE' } }
});
const policies = await client.request('/policies?' + new URLSearchParams({
  'filter[name][_eq]': 'Librería ONIX · lector Medusa', fields: 'id', limit: '2'
}));
if (policies.data?.length !== 1) throw new Error('No se encontró una única política del lector Medusa.');
const policy = policies.data[0].id;
const permissions = await client.request('/permissions?' + new URLSearchParams({
  'filter[policy][_eq]': policy, 'filter[collection][_eq]': 'book_content_chunks', 'filter[action][_eq]': 'read', fields: 'id'
}));
if (!permissions.data.length) await client.request('/permissions', { method: 'POST', body: {
  policy, collection: 'book_content_chunks', action: 'read', fields: ['*'], permissions: null
} });
const connectionString = process.env.DIRECTUS_DATABASE_URL;
if (!connectionString) throw new Error('Falta DIRECTUS_DATABASE_URL para instalar el índice y su trigger.');
const db = new pg.Client({ connectionString });
await db.connect();
try {
  await db.query('BEGIN');
  await db.query(await readFile(new URL('../schema/migrations/book-content-index.sql', import.meta.url), 'utf8'));
  await db.query('COMMIT');
} catch (error) { await db.query('ROLLBACK'); throw error; }
finally { await db.end(); }
console.log(JSON.stringify({ ok: true, field: 'books.content', search: 'book_content_chunks' }));

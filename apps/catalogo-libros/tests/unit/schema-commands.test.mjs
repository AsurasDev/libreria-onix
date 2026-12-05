import assert from 'node:assert/strict';
import test from 'node:test';
import * as schema from '../../src/schema.mjs';
import * as fixtures from '../../src/catalog-fixtures.mjs';
import { themaChoices } from '../../src/thema.mjs';
import { executeModule } from '../support/module.mjs';

const script = name => new URL('../../scripts/' + name + '.mjs', import.meta.url);

test('snapshot renders physical constraints and aliases without introducing JSON columns', async () => {
  const run = await executeModule(script('render-snapshot'), { imports: { '../src/schema.mjs': schema } });
  assert.equal(run.error, undefined);
  const snapshot = JSON.parse(run.output.join(''));
  assert.equal(snapshot.vendor, 'postgres');
  assert.equal(snapshot.collections.length, schema.collections.length + 1);
  const isbn = snapshot.fields.find(field => field.collection === 'books' && field.field === 'isbn13');
  assert.equal(isbn.schema.is_unique, true);
  assert.equal(isbn.schema.data_type, 'character varying');
  assert(snapshot.fields.some(field => field.type === 'alias' && field.schema === null));
  assert(!snapshot.fields.some(field => field.type === 'json'));
  assert.equal(snapshot.relations.length, schema.relations.length + schema.fileRelations.length);
  for (const relation of snapshot.relations) assert.equal(relation.schema.foreign_key_column, 'id');
});

test('Thema metadata SQL updates only its three owned fields and escapes literals', async () => {
  const run = await executeModule(script('render-thema-metadata-sql'), { imports: { '../src/schema.mjs': schema } });
  assert.equal(run.error, undefined);
  const sql = run.output.join('');
  assert(sql.startsWith('BEGIN;')); assert(sql.includes('COMMIT;'));
  assert.equal((sql.match(/UPDATE directus_fields/g) ?? []).length, 3);
  assert(sql.includes("collection = 'book_subjects'"));
  const special = { collections: [{ collection: 'book_subjects', fields: [
    { field: 'subject_code', meta: { interface: "it's", options: null, display_options: {}, hidden: true, required: false } },
  ] }] };
  const escaped = await executeModule(script('render-thema-metadata-sql'), { imports: { '../src/schema.mjs': special } });
  assert(escaped.output.join('').includes("'it''s'"));
  assert(escaped.output.join('').includes('hidden = TRUE'));
});

function verifiedSchema() {
  const fields = schema.collections.flatMap(collection => collection.fields.map(field => ({ ...field, collection: collection.collection })));
  return { collections: { data: schema.collections }, fields: { data: fields },
    relations: { data: [...schema.relations, ...schema.fileRelations].map(relation => ({ collection: relation.manyCollection, field: relation.manyField })) },
    books: { data: fixtures.canonicalBooks }, count: { data: [{ count: { id: 1 } }] } };
}

test('verification reports complete schemas and rejects missing collections, relations, samples and choices', async () => {
  const run = async mutate => {
    const remote = verifiedSchema(); mutate?.(remote);
    const client = { login: async () => {}, request: async path => path === '/collections' ? remote.collections
      : path === '/fields' ? remote.fields : path === '/relations' ? remote.relations
      : path.startsWith('/items/books?') ? remote.books : remote.count };
    return executeModule(script('verify-directus'), { imports: {
      '../src/schema.mjs': schema, '../src/catalog-fixtures.mjs': fixtures,
      '../src/thema.mjs': { themaChoices }, '../src/directus-client.mjs': { clientFromEnvironment: () => client },
    } });
  };
  const ok = await run();
  assert.equal(ok.error, undefined); assert.equal(JSON.parse(ok.logs[0]).json_fields, 0);
  for (const mutate of [
    remote => { remote.collections = { data: [] }; },
    remote => { remote.fields.data = [...remote.fields.data, { collection: 'books', field: 'bad', type: 'json' }]; },
    remote => { remote.fields.data = [...remote.fields.data, { collection: 'books', field: 'bad', meta: { interface: 'select-dropdown' } }]; },
    remote => { remote.fields.data = [...remote.fields.data, { collection: 'books', field: 'bad', meta: { interface: 'select-dropdown', options: { choices: [{ value: 'A', text: 'A — prefixed' }] } } }]; },
    remote => { remote.fields.data = remote.fields.data.filter(field => field.field !== 'subject_code'); },
    remote => { remote.relations = { data: [] }; },
    remote => { remote.books = { data: [] }; },
    remote => { remote.count = { data: [{ count: { id: 0 } }] }; },
  ]) {
    const failed = await run(mutate); assert(failed.error);
  }
});

test('asset verification always deletes its temporary file, including after HTTP failure', async () => {
  for (const status of [200, 403, 500]) {
    const deleted = [];
    const client = { login: async () => {}, assetUrl: id => 'https://assets.invalid/' + id,
      request: async (path, options) => { if (options?.method === 'DELETE') deleted.push(path); return { data: [{ id: 'public' }] }; },
      uploadFile: async () => ({ id: 'temporary' }),
    };
    const run = await executeModule(script('verify-public-assets'), { imports: {
      '../src/directus-client.mjs': { clientFromEnvironment: () => client },
      '../src/public-assets-policy.mjs': { catalogAssetTag: 'LIBRERIA-ONIX' },
    }, globals: { fetch: async url => new Response('', { status: url.endsWith('temporary') && status === 500 ? 200 : status }) } });
    assert.deepEqual(deleted, ['/files/temporary']);
    if (status === 200) assert.equal(run.error, undefined); else assert(run.error);
  }
});

test('fixture cleanup restricts deletes to canonical identities and reports storage cleanup', async () => {
  const calls = [];
  const client = { login: async () => {}, request: async (path, options) => {
    calls.push({ path, options }); return { data: [{ id: 'fixture' }] };
  } };
  const run = await executeModule(script('cleanup-catalog-fixtures'), { imports: {
    '../src/catalog-fixtures.mjs': fixtures,
    '../src/directus-client.mjs': { clientFromEnvironment: () => client },
    '../src/catalog-assets.mjs': { deleteCanonicalAssets: async () => [{ id: 'file', storage: 's3' }] },
  } });
  assert.equal(run.error, undefined);
  assert(calls[0].path.includes('filter%5B') || calls[0].path.includes('filter['));
  assert.equal(calls.filter(call => call.options?.method === 'DELETE').length, 4);
  assert.equal(JSON.parse(run.logs[0]).files, 1);
});

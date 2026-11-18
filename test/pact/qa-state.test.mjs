import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { publicPactState } = require('../quality/scripts/export-pact-state.cjs');

test('provider state export excludes customer identities and JWTs', () => {
  const fixture = {
    region_id: 'region-qa',
    publishable_key: 'pk_qa',
    segundazo_publishable_key: 'pk_used_qa',
    books: [{ isbn13: '9780000000002', customer_token: 'private-book-value' }],
    import_book: { isbn13: '9780000000002', customer_id: 'private-id' },
    customer_token: 'private-token',
    other_customer_token: 'private-other-token',
    customer_id: 'private-id',
  };
  const exported = publicPactState(fixture);
  assert.deepEqual(exported.books, [{ isbn13: '9780000000002' }]);
  assert.equal(exported.region_id, 'region-qa');
  assert.equal(JSON.stringify(exported).includes('private-'), false);
  assert.equal('customer_token' in exported, false);
});

test('missing QA fixtures fail instead of fabricating provider state', () => {
  assert.throws(() => publicPactState({}), /Incomplete QA catalog fixture/);
});

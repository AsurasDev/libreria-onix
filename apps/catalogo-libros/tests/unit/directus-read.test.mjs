import assert from 'node:assert/strict';
import test from 'node:test';
import { readBooks, resolveSubjectIsbns } from '../../src/directus-read.mjs';

test('resuelve los UUID de materias y conserva el barrido si falta algún libro', async () => {
  const first = 'c2769321-1879-4947-9878-1ce637fb4bce';
  const second = '5e0988bb-fd02-4c09-8258-ad8b5da5f712';
  const isbn13 = '9788410171015';
  let rows = [{ isbn13 }, { isbn13 }];
  const pool = { async query(sql, params) {
    assert.match(sql, /FROM book_subjects s JOIN books b ON b.id = s.book_id/);
    assert.deepEqual(params, [[first, second]]);
    return { rows };
  } };
  assert.deepEqual(await resolveSubjectIsbns(pool, [first, second.toUpperCase(), second]), [isbn13]);
  rows = [{ isbn13 }];
  assert.equal(await resolveSubjectIsbns(pool, [first, second]), null);
  rows = [{ isbn13 }, { isbn13: null }];
  assert.equal(await resolveSubjectIsbns(pool, [first, second]), null);
  assert.equal(await resolveSubjectIsbns(null, ['invalid']), null);
  assert.equal(await resolveSubjectIsbns(null, []), null);
});

test('el delta conservador relee libros aunque el padre no haya cambiado', async () => {
  let captured;
  const pool = {
    async query(sql, params) {
      captured = { sql, params };
      return { rows: [] };
    }
  };

  const since = '2026-08-19T19:40:00.000Z';
  assert.deepEqual(await readBooks(pool, { since }), []);
  assert.doesNotMatch(captured.sql, /date_updated|date_created/);
  assert.deepEqual(captured.params, []);
  assert.doesNotMatch(captured.sql, /books\.content|books\.\*/);
});

test('el filtro por ISBN sigue parametrizado durante un delta conservador', async () => {
  let captured;
  const pool = {
    async query(sql, params) {
      captured = { sql, params };
      return { rows: [] };
    }
  };

  const isbns = ['9797553066508'];
  await readBooks(pool, { since: '2026-08-19T19:40:00.000Z', isbns });
  assert.match(captured.sql, /books\.isbn13 = ANY\(\$1\)/);
  assert.deepEqual(captured.params, [isbns]);
});

test('la lectura de precios marca únicamente el territorio España incluido', async () => {
  let priceSql = '';
  const pool = {
    async query(sql) {
      if (sql.includes('SELECT books.id')) {
        return { rows: [{ id: 'book-1', isbn13: '9797553066508' }] };
      }
      if (sql.includes('FROM prices p')) {
        priceSql = sql;
        return { rows: [{
          book_id: 'book-1', price_type: '02', amount: '14.9000',
          currency_code: 'EUR', applies_to_spain: true
        }] };
      }
      return { rows: [] };
    }
  };

  const [book] = await readBooks(pool);
  assert.match(priceSql, /pt\.territory_type = 'country'/);
  assert.match(priceSql, /pt\.territory_code = 'ES'/);
  assert.match(priceSql, /pt\.included = TRUE/);
  assert.equal(book.prices[0].applies_to_spain, true);
});

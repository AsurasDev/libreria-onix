import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { provisionThemaSyncQueue } from '../../scripts/provision-thema-sync-queue.mjs';
import { createThemaSyncQueue } from '../../src/thema-sync-queue.mjs';

const first = '9790074582601';
const second = '9794436873628';
const empty = { claimed: 0, succeeded: 0, failed: 0 };

class QueueDatabase extends EventEmitter {
  records = new Map();
  available = true;
  now = 0;
  owner = null;
  inserts = [];
  releases = [];

  async query(sql, [keys] = []) {
    if (sql.includes('CREATE TABLE')) {
      assert.match(sql, /CREATE SCHEMA IF NOT EXISTS onix_sync/);
      assert.match(sql, /CREATE TABLE IF NOT EXISTS onix_sync.thema_queue/);
      assert.match(sql, /DEFAULT clock_timestamp\(\)/);
      this.available = true;
      return;
    }
    if (!this.available) {
      throw Object.assign(new Error('missing schema'), { code: '42P01' });
    }
    if (sql.includes('INSERT INTO')) {
      assert.match(sql, /ON CONFLICT \(isbn\) DO UPDATE SET generation = pending\.generation \+ 1/);
      this.inserts.push(keys);
      for (const isbn of keys) {
        const record = this.records.get(isbn);
        if (record) record.generation += 1;
        else this.records.set(isbn, { isbn, generation: 1, attempts: 0, due: this.now });
      }
      return;
    }
    assert.match(sql, /count\(\*\)/);
    return { rows: [{ isbns: this.records.size - Number(this.records.has('*')), full_scan: this.records.has('*') }] };
  }

  async connect() {
    const connection = new EventEmitter();
    connection.query = async (sql, params) => {
      if (sql.includes('pg_try_advisory_lock')) {
        assert.match(sql, /hashtext\('onix-sync'\), hashtext\('thema-projection'\)/);
        if (this.owner) return { rows: [{ locked: false }] };
        this.owner = connection;
        return { rows: [{ locked: true }] };
      }
      if (sql.includes('pg_advisory_unlock')) {
        assert.match(sql, /hashtext\('onix-sync'\), hashtext\('thema-projection'\)/);
        assert.equal(this.owner, connection);
        if (this.unlockError) throw this.unlockError;
        this.owner = null;
        return { rows: [{ unlocked: true }] };
      }
      assert.equal(this.owner, connection);
      if (!this.available) throw Object.assign(new Error('missing table'), { code: '42P01' });
      if (sql.includes('SELECT isbn, generation')) {
        assert.match(sql, /next_attempt_at <= clock_timestamp\(\)/);
        const records = [...this.records.values()].filter(({ due }) => due <= this.now)
          .sort((a, b) => a.due - b.due || a.isbn.localeCompare(b.isbn));
        return { rows: records.slice(0, params[0]).map((record) => ({ ...record })) };
      }
      if (sql.includes('DELETE FROM')) {
        assert.match(sql, /AND pending\.generation = completed\.generation/);
        params[0].forEach((isbn, index) => {
          if (this.records.get(isbn)?.generation === params[1][index]) this.records.delete(isbn);
        });
        return;
      }
      assert.match(sql, /SET next_attempt_at = clock_timestamp\(\)/);
      assert.match(sql, /AND pending\.generation = failed\.generation/);
      params[0].forEach((isbn, index) => {
        const record = this.records.get(isbn);
        if (record?.generation !== params[1][index]) return;
        record.due = this.now + Math.min(params[3], params[2] * 2 ** record.attempts);
        record.attempts += 1;
      });
    };
    connection.release = (error) => {
      this.releases.push(error);
      if (error && this.owner === connection) this.owner = null;
    };
    return connection;
  }
}

test('confirma la escritura durable de ISBN únicos y no borra una generación nueva', async () => {
  const pool = new QueueDatabase();
  const calls = [];
  const queue = createThemaSyncQueue({ pool, async sync({ isbns }) {
    calls.push(isbns);
    if (calls.length === 1) await queue.enqueue({ isbns: [second] });
  } });
  assert.deepEqual(await queue.enqueue({ isbns: [second, first, first] }), { queued: 2 });
  assert.deepEqual(pool.inserts, [[first, second]]);
  assert.deepEqual(await queue.runOnce(), { claimed: 2, succeeded: 2, failed: 0 });
  assert.deepEqual([...pool.records.keys()], [second]);
  assert.equal(pool.records.get(second).generation, 2);
  assert.deepEqual(await queue.runOnce(), { claimed: 1, succeeded: 1, failed: 0 });
  assert.deepEqual(calls, [[first, second], [second]]);
  assert.equal((await queue.state()).pending, 0);
  await assert.rejects(queue.enqueue({ isbns: ['*'] }), TypeError);
});

test('distingue el catálogo completo de los ISBN y conserva los tiempos de reintento', async () => {
  const pool = new QueueDatabase();
  const calls = [];
  const queue = createThemaSyncQueue({ pool, logger: { warn() {} }, retryBaseMs: 10, retryMaxMs: 18, async sync({ isbns }) {
    calls.push(isbns);
    if (calls.length <= 2) throw new Error('Akeneo no disponible');
    if (isbns?.length === 2) return { failedIsbns: [second] };
  } });
  await queue.enqueue({ isbns: null });
  await queue.enqueue({ isbns: [first, second] });
  assert.deepEqual(await queue.state(), { ready: true, running: false, pending: 3, pendingIsbns: 2, pendingFullScan: true });
  assert.deepEqual(await queue.runOnce(), { claimed: 1, succeeded: 0, failed: 1 });
  assert.deepEqual(await queue.runOnce(), { claimed: 2, succeeded: 0, failed: 2 });
  pool.now = 9;
  await queue.enqueue({ isbns: [second] });
  assert.equal(pool.records.get(second).generation, 2);
  assert.equal(pool.records.get(second).attempts, 1);
  assert.deepEqual(await queue.runOnce(), empty);
  pool.now = 10;
  await queue.runOnce();
  assert.deepEqual(await queue.runOnce(), { claimed: 2, succeeded: 1, failed: 1 });
  assert.equal(pool.records.get(second).due, 28);
  pool.now = 28;
  await queue.runOnce();
  assert.deepEqual(calls, [null, [first, second], null, [first, second], [second]]);
  assert.equal(pool.records.size, 0);
});

test('un fallo de la generación anterior no retrasa una actualización nueva', async () => {
  const pool = new QueueDatabase();
  let fail = true;
  const queue = createThemaSyncQueue({ pool, logger: { warn() {} }, async sync({ isbns }) {
    if (!fail) return;
    fail = false;
    await queue.enqueue({ isbns });
    throw new Error('Fallo temporal al escribir la generación anterior');
  } });
  await queue.enqueue({ isbns: [first] });
  assert.equal((await queue.runOnce()).failed, 1);
  assert.equal(pool.records.get(first).attempts, 0);
  assert.equal((await queue.runOnce()).succeeded, 1);
  assert.equal((await queue.state()).pending, 0);
});

test('una instancia reemplaza a otra y una sesión con desbloqueo incierto se descarta', async () => {
  const pool = new QueueDatabase();
  const { promise, resolve } = Promise.withResolvers();
  const working = Promise.withResolvers();
  const firstWorker = createThemaSyncQueue({ pool, logger: { warn() {} }, async sync() {
    working.resolve();
    await promise;
  } });
  const replacement = createThemaSyncQueue({ pool, sync: async () => assert.fail('el trabajo ya fue aplicado') });
  await firstWorker.enqueue({ isbns: [first] });
  const pending = firstWorker.runOnce();
  await working.promise;
  assert.deepEqual(await replacement.runOnce(), empty);
  assert.equal((await firstWorker.state()).running, true);
  pool.unlockError = new Error('conexión perdida al liberar');
  resolve();
  await pending;
  delete pool.unlockError;
  assert.equal(pool.releases.at(-1)?.message, 'conexión perdida al liberar');
  assert.deepEqual(await replacement.runOnce(), empty);
  assert.equal(pool.owner, null);
});

test('una sesión interrumpida aborta el trabajo y otra instancia reclama el ISBN duradero', async () => {
  const pool = new QueueDatabase();
  const working = Promise.withResolvers();
  const firstWorker = createThemaSyncQueue({ pool, logger: { warn() {} }, async sync({ signal }) {
    const aborted = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    working.resolve();
    await aborted;
  } });
  await firstWorker.enqueue({ isbns: [first] });
  const interrupted = firstWorker.runOnce();
  await working.promise;
  const disconnect = new Error('sesión interrumpida');
  pool.owner.emit('error', disconnect);
  await assert.rejects(interrupted, { code: 'thema_sync_queue_storage_unavailable' });
  assert.equal(pool.releases.at(-1), disconnect);
  assert.equal((await firstWorker.state()).pending, 1);

  const replacement = createThemaSyncQueue({ pool, async sync({ isbns }) {
    assert.deepEqual(isbns, [first]);
  } });
  assert.deepEqual(await replacement.runOnce(), { claimed: 1, succeeded: 1, failed: 0 });
});

test('el worker reconoce el aprovisionamiento sin reiniciar y limita avisos de esquema ausente', async () => {
  const pool = new QueueDatabase();
  const warnings = [];
  const worked = Promise.withResolvers();
  pool.available = false;
  const queue = createThemaSyncQueue({ pool, pollIntervalMs: 5, logger: { warn: (...warning) => warnings.push(warning) },
    sync: async () => { worked.resolve(); } });
  const missing = { code: 'thema_sync_queue_not_provisioned' };
  assert.equal((await queue.state()).error, missing.code);
  await assert.rejects(queue.enqueue({ isbns: [first] }), missing);
  queue.start();
  queue.start();
  try {
    await queue.runOnce().catch(() => {});
    await setTimeout(16);
    assert.equal(warnings.length, 1);
    await provisionThemaSyncQueue(pool);
    await provisionThemaSyncQueue(pool);
    await queue.enqueue({ isbns: [first] });
    await worked.promise;
  } finally {
    await queue.stop();
  }
  assert.equal((await queue.state()).pending, 0);
  assert.equal(pool.listenerCount('error'), 0);
});

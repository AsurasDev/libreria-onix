import assert from 'node:assert/strict';
import test from 'node:test';
import { createCoalescingSyncQueue } from '../../src/sync-queue.mjs';

test('el trabajo persistido se ejecuta por ISBN antes del siguiente barrido', async () => {
  const calls = [];
  let release;
  const active = new Promise(resolve => { release = resolve; });
  const queue = createCoalescingSyncQueue(async options => {
    calls.push(options.isbns);
    if (calls.length === 1) await active;
    return {};
  });
  const first = queue.enqueue({ isbns: ['9788410171015'] });
  await new Promise(resolve => setImmediate(resolve));
  const full = queue.enqueue({});
  const thema = queue.runPriority({ since: null, isbns: ['9788410171039'] });
  release();
  await Promise.all([first, full, thema]);
  assert.deepEqual(calls, [['9788410171015'], ['9788410171039'], null]);
});

test('fusiona ISBN simultáneos en una sola ejecución', async () => {
  const calls = [];
  const queue = createCoalescingSyncQueue(async (options) => {
    calls.push(options);
    return { books: options.isbns.length };
  });

  const [first, second] = await Promise.all([
    queue.enqueue({ isbns: ['9799514106193'] }),
    queue.enqueue({ isbns: ['9797553066508', '9799514106193'] })
  ]);

  assert.deepEqual(calls, [{
    since: null,
    isbns: ['9797553066508', '9799514106193']
  }]);
  assert.equal(first.queue.coalescedRequests, 2);
  assert.deepEqual(first, second);
});

test('un evento sin ISBN fuerza catálogo completo y domina los eventos parciales', async () => {
  const calls = [];
  const queue = createCoalescingSyncQueue(async (options) => {
    calls.push(options);
    return { books: 5 };
  });

  await Promise.all([
    queue.enqueue({ since: '2026-09-14T12:00:00.000Z', isbns: ['9797553066508'] }),
    queue.enqueue({ since: '2026-09-14T11:00:00.000Z', isbns: null })
  ]);

  assert.deepEqual(calls, [{
    since: '2026-09-14T11:00:00.000Z',
    isbns: null
  }]);
  assert.deepEqual(queue.state(), {
    running: false,
    pending: 0,
    pendingFullScan: false,
    pendingIsbns: 0
  });
});

test('los eventos que llegan durante una ejecución forman una única pasada siguiente', async () => {
  const calls = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
  const queue = createCoalescingSyncQueue(async (options) => {
    calls.push(options);
    if (calls.length === 1) await firstGate;
    return { books: options.isbns?.length ?? 5 };
  });

  const first = queue.enqueue({ isbns: ['9797553066508'] });
  await new Promise((resolve) => setImmediate(resolve));
  const second = queue.enqueue({ isbns: ['9799514106193'] });
  const third = queue.enqueue({ isbns: ['9794436873628'] });
  releaseFirst();
  await Promise.all([first, second, third]);

  assert.deepEqual(calls, [
    { since: null, isbns: ['9797553066508'] },
    { since: null, isbns: ['9794436873628', '9799514106193'] }
  ]);
});

test('el estado pendiente conserva el delta más antiguo y expone sus ISBN', async () => {
  const calls = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
  const queue = createCoalescingSyncQueue(async (options) => {
    calls.push(options);
    if (calls.length === 1) await firstGate;
    return { books: options.isbns.length };
  });

  const first = queue.enqueue({ since: '2026-09-14T10:00:00.000Z', isbns: ['9790074582601'] });
  await new Promise((resolve) => setImmediate(resolve));
  const second = queue.enqueue({ since: '2026-09-14T11:00:00.000Z', isbns: ['9794436873628'] });
  const third = queue.enqueue({ since: '2026-09-14T12:00:00.000Z', isbns: ['9797553066508'] });
  const fourth = queue.enqueue({ isbns: ['9799514106193'] });

  assert.deepEqual(queue.state(), {
    running: true,
    pending: 3,
    pendingFullScan: false,
    pendingIsbns: 3
  });
  releaseFirst();
  await Promise.all([first, second, third, fourth]);
  assert.deepEqual(calls, [
    { since: '2026-09-14T10:00:00.000Z', isbns: ['9790074582601'] },
    {
      since: '2026-09-14T11:00:00.000Z',
      isbns: ['9794436873628', '9797553066508', '9799514106193']
    }
  ]);
});

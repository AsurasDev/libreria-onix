const normalizeIsbns = (isbns) => {
  if (!Array.isArray(isbns) || isbns.length === 0) return null;
  return [...new Set(isbns.map(String))].sort();
};

const mergeSince = (current, incoming) => {
  if (!current) return incoming ?? null;
  if (!incoming) return current;
  return new Date(current) <= new Date(incoming) ? current : incoming;
};

/**
 * Serializa sincronizaciones y fusiona todos los webhooks recibidos mientras
 * una pasada está en curso. Una petición de catálogo completo domina cualquier
 * lista de ISBN para garantizar que el último evento deje el PIM consistente.
 */
export function createCoalescingSyncQueue(sync) {
  let running = false;
  let pending = null;
  let worker = null;
  const priority = [];

  const state = () => ({
    running,
    pending: pending?.waiters.length ?? 0,
    pendingFullScan: pending?.fullScan ?? false,
    pendingIsbns: pending?.fullScan ? 0 : (pending?.isbns.size ?? 0)
  });

  const ensurePending = () => {
    if (!pending) {
      pending = {
        fullScan: false,
        isbns: new Set(),
        since: null,
        waiters: []
      };
    }
    return pending;
  };

  const merge = (options, waiter) => {
    const batch = ensurePending();
    const isbns = normalizeIsbns(options.isbns);
    if (isbns === null) {
      batch.fullScan = true;
      batch.isbns.clear();
    } else if (!batch.fullScan) {
      for (const isbn of isbns) batch.isbns.add(isbn);
    }
    batch.since = mergeSince(batch.since, options.since ?? null);
    batch.waiters.push(waiter);
  };

  const run = async () => {
    while (priority.length || pending) {
      const targeted = priority.shift();
      if (targeted) {
        running = true;
        try {
          targeted.resolve(await sync(targeted.options));
        } catch (error) {
          targeted.reject(error);
        } finally {
          running = false;
        }
        continue;
      }
      const batch = pending;
      pending = null;
      running = true;
      const executedOptions = {
        since: batch.since,
        isbns: batch.fullScan ? null : [...batch.isbns].sort()
      };
      try {
        const report = await sync(executedOptions);
        const result = {
          report,
          options: executedOptions,
          queue: { coalescedRequests: batch.waiters.length }
        };
        for (const waiter of batch.waiters) waiter.resolve(result);
      } catch (error) {
        for (const waiter of batch.waiters) waiter.reject(error);
      } finally {
        running = false;
      }
    }
    worker = null;
  };

  const enqueue = (options = {}) => new Promise((resolve, reject) => {
    merge(options, { resolve, reject });
    if (!worker) worker = Promise.resolve().then(run);
  });

  // A confirmed durable job cannot be absorbed by an unrelated full scan.
  const runPriority = options => new Promise((resolve, reject) => {
    priority.push({ options, resolve, reject });
    if (!worker) worker = Promise.resolve().then(run);
  });

  return { enqueue, runPriority, state };
}

export const THEMA_SYNC_QUEUE_TABLE = 'onix_sync.thema_queue';
const FULL_SCAN = '*';
const LOCK = "hashtext('onix-sync'), hashtext('thema-projection')";
const ISBN = /^97[89]\d{10}$/;
const EMPTY_BATCH = Object.freeze({ claimed: 0, succeeded: 0, failed: 0 });

export class ThemaSyncQueueUnavailableError extends Error {
  constructor(cause) {
    const missing = ['42P01', '3F000'].includes(cause?.code);
    super(missing
      ? 'La cola Thema requiere aprovisionamiento. Ejecute provision-thema-sync-queue.mjs.'
      : 'El almacenamiento de la cola Thema no está disponible.', { cause });
    this.name = 'ThemaSyncQueueUnavailableError';
    this.code = missing ? 'thema_sync_queue_not_provisioned' : 'thema_sync_queue_storage_unavailable';
  }
}

function queueKeys(isbns) {
  if (isbns === null) return [FULL_SCAN];
  if (!Array.isArray(isbns) || !isbns.length || isbns.some((isbn) => typeof isbn !== 'string' || !ISBN.test(isbn))) {
    throw new TypeError('La cola Thema requiere ISBN-13 válidos o una reconciliación completa.');
  }
  return [...new Set(isbns)].sort();
}

function failedRows(claimed, report) {
  const failed = report?.failedIsbns ?? [];
  if (!Array.isArray(failed) || failed.some((isbn) => typeof isbn !== 'string' || !ISBN.test(isbn))) {
    throw new Error('El sincronizador devolvió una lista de ISBN fallidos no válida.');
  }
  if (claimed[0].isbn === FULL_SCAN) return failed.length ? claimed : [];
  const failedSet = new Set(failed);
  const rows = claimed.filter(({ isbn }) => failedSet.has(isbn));
  if (rows.length !== failedSet.size) {
    throw new Error('El sincronizador devolvió fallos de ISBN ajenos al lote.');
  }
  return rows;
}

export function createThemaSyncQueue({
  pool,
  sync,
  logger = console,
  pollIntervalMs = 5_000,
  batchSize = 50,
  retryBaseMs = 5_000,
  retryMaxMs = 300_000,
}) {
  let timer = null;
  let active = null;
  let running = false;
  let lastStorageWarning = null;

  function warnStorage(error) {
    const unavailable = error instanceof ThemaSyncQueueUnavailableError
      ? error
      : new ThemaSyncQueueUnavailableError(error);
    const warning = unavailable.cause?.code ?? unavailable.code;
    if (lastStorageWarning === warning) return;
    lastStorageWarning = warning;
    logger.warn(unavailable.message, warning);
  }

  async function enqueue({ isbns }) {
    const keys = queueKeys(isbns);
    try {
      await pool.query(
        `INSERT INTO ${THEMA_SYNC_QUEUE_TABLE} AS pending (isbn)
         SELECT isbn FROM unnest($1::text[]) AS requested(isbn) ORDER BY isbn
         ON CONFLICT (isbn) DO UPDATE SET generation = pending.generation + 1`,
        [keys],
      );
    } catch (error) {
      throw new ThemaSyncQueueUnavailableError(error);
    }
    if (timer) poll();
    return { queued: keys.length };
  }

  async function state() {
    try {
      const { rows: [counts] } = await pool.query(
        `SELECT count(*) FILTER (WHERE isbn <> $1)::int AS isbns,
                coalesce(bool_or(isbn = $1), false) AS full_scan
         FROM ${THEMA_SYNC_QUEUE_TABLE}`,
        [FULL_SCAN],
      );
      return {
        ready: true,
        running,
        pending: counts.isbns + Number(counts.full_scan),
        pendingIsbns: counts.isbns,
        pendingFullScan: counts.full_scan,
      };
    } catch (error) {
      return {
        ready: false,
        running,
        pending: 0,
        pendingIsbns: 0,
        pendingFullScan: false,
        error: new ThemaSyncQueueUnavailableError(error).code,
      };
    }
  }

  async function processBatch() {
    const client = await pool.connect().catch((error) => {
      throw new ThemaSyncQueueUnavailableError(error);
    });
    const controller = new AbortController();
    let locked = false;
    let discard;
    const onClientError = (error) => {
      discard = error;
      controller.abort(error);
    };
    client.on('error', onClientError);
    try {
      const result = await client.query(`SELECT pg_try_advisory_lock(${LOCK}) AS locked`);
      locked = result.rows[0].locked;
      if (!locked) return EMPTY_BATCH;

      const { rows } = await client.query(
        `SELECT isbn, generation FROM ${THEMA_SYNC_QUEUE_TABLE}
         WHERE next_attempt_at <= clock_timestamp()
         ORDER BY next_attempt_at, isbn LIMIT $1`,
        [batchSize],
      );
      if (!rows.length) return EMPTY_BATCH;

      running = true;
      const fullScan = rows[0].isbn === FULL_SCAN;
      const claimed = fullScan ? [rows[0]] : rows.filter(({ isbn }) => isbn !== FULL_SCAN);
      const isbns = fullScan ? null : claimed.map(({ isbn }) => isbn);
      let failures;
      try {
        failures = failedRows(claimed, await sync({ isbns, signal: controller.signal }));
      } catch (error) {
        failures = claimed;
        logger.warn('Sincronización de la cola Thema fallida; se volverá a intentar.', error?.code ?? error?.name);
      }
      controller.signal.throwIfAborted();

      const failed = new Set(failures);
      const successes = claimed.filter((row) => !failed.has(row));
      if (successes.length) {
        await client.query(
          `DELETE FROM ${THEMA_SYNC_QUEUE_TABLE} AS pending
           USING unnest($1::text[], $2::bigint[]) AS completed(isbn, generation)
           WHERE pending.isbn = completed.isbn AND pending.generation = completed.generation`,
          [successes.map(({ isbn }) => isbn), successes.map(({ generation }) => generation)],
        );
      }
      if (failures.length) {
        await client.query(
          `UPDATE ${THEMA_SYNC_QUEUE_TABLE} AS pending
           SET next_attempt_at = clock_timestamp() +
               least($4::double precision, $3::double precision * power(2, least(attempts, 30))) * interval '1 millisecond',
               attempts = attempts + 1
           FROM unnest($1::text[], $2::bigint[]) AS failed(isbn, generation)
           WHERE pending.isbn = failed.isbn AND pending.generation = failed.generation`,
          [failures.map(({ isbn }) => isbn), failures.map(({ generation }) => generation), retryBaseMs, retryMaxMs],
        );
      }
      return { claimed: claimed.length, succeeded: successes.length, failed: failures.length };
    } catch (error) {
      // An interrupted lock request may have acquired it before the reply was lost.
      if (!locked) discard ??= error;
      throw new ThemaSyncQueueUnavailableError(error);
    } finally {
      running = false;
      if (locked && !discard) {
        try {
          const { rows: [result] } = await client.query(`SELECT pg_advisory_unlock(${LOCK}) AS unlocked`);
          if (!result.unlocked) discard = new Error('No se liberó el bloqueo de la cola Thema.');
        } catch (error) {
          discard = error;
        }
        if (discard) warnStorage(discard);
      }
      client.removeListener('error', onClientError);
      // Never return a session with an uncertain advisory-lock state to the pool.
      client.release(discard);
    }
  }

  function runOnce() {
    active ??= processBatch().finally(() => { active = null; });
    return active;
  }

  function poll() {
    void runOnce().then(
      () => { lastStorageWarning = null; },
      warnStorage,
    );
  }

  function start() {
    if (timer) return;
    pool.on('error', warnStorage);
    timer = setInterval(poll, pollIntervalMs);
    timer.unref();
    poll();
  }

  async function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
      pool.removeListener('error', warnStorage);
    }
    await active?.catch(() => {});
  }

  return { enqueue, state, runOnce, start, stop };
}

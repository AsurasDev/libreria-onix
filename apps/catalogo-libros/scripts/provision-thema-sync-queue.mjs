import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMA_SYNC_QUEUE_TABLE } from '../src/thema-sync-queue.mjs';

export async function provisionThemaSyncQueue(pool) {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS onix_sync;
    CREATE TABLE IF NOT EXISTS ${THEMA_SYNC_QUEUE_TABLE} (
      isbn text PRIMARY KEY CHECK (isbn = '*' OR isbn ~ '^97[89][0-9]{10}$'),
      generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
      attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX IF NOT EXISTS thema_queue_due_idx
      ON ${THEMA_SYNC_QUEUE_TABLE} (next_attempt_at, isbn);
  `);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { poolFromEnvironment } = await import('../src/directus-read.mjs');
  const pool = poolFromEnvironment();
  try {
    await provisionThemaSyncQueue(pool);
    console.log('Cola Thema aprovisionada.');
  } finally {
    await pool.end();
  }
}

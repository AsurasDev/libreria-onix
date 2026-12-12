import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { poolFromEnvironment, resolveSubjectIsbns } from './src/directus-read.mjs';
import { createCoalescingSyncQueue } from './src/sync-queue.mjs';
import { createThemaSyncQueue } from './src/thema-sync-queue.mjs';
import { handleThemaRequest } from './src/thema-routes.mjs';
import { startThemaProvision } from './src/thema-provision.mjs';

const directusFromEnvironment = async () => {
  const { clientFromEnvironment } = await import('./src/directus-client.mjs');
  const client = clientFromEnvironment();
  await client.login();
  return client;
};

const syncProducts = async (options) => {
  const { syncProducts: execute } = await import('./scripts/sync-akeneo-products.mjs');
  return execute(options);
};

/**
 * Disparador HTTP del sincronizador ONIX → Akeneo.
 *
 * Existe para que n8n orqueste sin tener que saber nada del modelo: llama a un
 * endpoint, recibe un informe en JSON y decide qué hacer con el resultado.
 */

const PORT = Number(process.env.PORT ?? 3000);
const SECRET = process.env.SYNC_SECRET;

const json = (response, status, body) => {
  const payload = JSON.stringify(body, null, 2);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload)
  });
  response.end(payload);
};


const readBody = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
};

// Directus guarda un libro y sus relaciones en varias escrituras. Los webhooks
// que llegan durante una sincronización se fusionan en una única pasada
// siguiente, evitando 409 y manteniendo la última versión completa del libro.
export function createSyncServer({
  sync = syncProducts,
  secret = SECRET,
  directus = directusFromEnvironment,
  themaProvision = { status: () => 'disabled' },
  themaPool = null
} = {}) {
  const syncQueue = createCoalescingSyncQueue(sync);
  const authorized = (request) => !secret || request.headers.authorization === `Bearer ${secret}`;
  const themaQueue = themaPool && createThemaSyncQueue({
    pool: themaPool,
    batchSize: 1,
    async sync({ isbns, signal }) {
      const report = await syncQueue.runPriority({ since: null, isbns, signal });
      if (report.products.failed || report.associations.failed) {
        throw new Error('Akeneo no confirmó toda la sincronización Thema.');
      }
      console.log(JSON.stringify({ event: 'thema-sync-completed', isbns, products: report.products.ok }));
      return {};
    }
  });

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === '/health') {
      return json(response, 200, {
        ok: true,
        service: 'onix-akeneo-sync',
        queue: syncQueue.state(),
        thema_provision: themaProvision.status(),
        thema_sync: themaQueue ? await themaQueue.state() : { ready: false }
      });
    }

    if (url.pathname.startsWith('/thema/')) {
      if (!authorized(request)) {
        return json(response, 401, { error: 'Falta o no coincide el bearer de SYNC_SECRET.' });
      }
      try {
        const body = request.method === 'POST' ? await readBody(request) : undefined;
        const { status, body: payload } = await handleThemaRequest({
          method: request.method, url, body, directus
        });
        return json(response, status, payload);
      } catch (error) {
        console.error('Clasificación Thema fallida:', error);
        return json(response, 502, { error: error.message });
      }
    }

    if (url.pathname === '/celesa/verify') {
      if (!secret || !authorized(request)) return json(response,401,{error:'Se requiere autenticación.'});
      if (request.method !== 'POST') return json(response,405,{error:'Usa POST.'});
      try {
        const {verifyCelesaCases} = await import('./src/celesa-status.mjs');
        const body = await readBody(request);
        const reports = await verifyCelesaCases(body.cases);
        return json(response,200,{reports});
      } catch {
        return json(response,400,{error:'Casos de verificación inválidos o configuración incompleta.'});
      }
    }

    const asyncSync = url.pathname === '/sync/products/async';
    if (!asyncSync && url.pathname !== '/sync/products') {
      return json(response, 404, { error: 'Ruta no encontrada.' });
    }
    if (request.method !== 'POST') {
      return json(response, 405, { error: 'Usa POST.' });
    }
    if (!authorized(request)) {
      return json(response, 401, { error: 'Falta o no coincide el bearer de SYNC_SECRET.' });
    }
    const body = (await readBody(request)) ?? {};
    const startedAt = new Date().toISOString();

    // Deployment can enable the new intake after the additive migration. An
    // explicit Thema event never falls back to an in-memory acknowledgement.
    if (asyncSync && Object.hasOwn(body, 'book_subject_ids')) {
      if (!secret) return json(response, 401, { error: 'Se requiere autenticación.' });
      if (!Array.isArray(body.book_subject_ids)) {
        return json(response, 400, { error: 'book_subject_ids debe ser una lista.' });
      }
      if (!themaQueue) return json(response, 503, { error: 'Cola Thema no disponible.' });

      try {
        const isbns = await resolveSubjectIsbns(themaPool, body.book_subject_ids);
        await themaQueue.enqueue({ isbns });
        return json(response, 202, {
          accepted: true,
          startedAt,
          options: { since: null, isbns },
          queue: await themaQueue.state()
        });
      } catch (error) {
        console.error('No se pudo guardar el evento Thema:', error.code ?? 'storage_error');
        return json(response, 503, { error: 'Cola Thema no disponible.' });
      }
    }

    const options = {
      since: body.since ?? url.searchParams.get('since') ?? null,
      isbns: body.isbns ?? (url.searchParams.get('isbn')?.split(',') ?? null)
    };

    if (asyncSync) {
      syncQueue.enqueue(options).then(({ report, queue }) => {
        const failed = report.products.failed + report.associations.failed;
        console.log(JSON.stringify({
          event: 'async-sync-completed',
          startedAt,
          failed,
          queue,
          products: report.products.ok,
          associations: report.associations.ok
        }));
      }).catch((error) => {
        console.error('Sincronización asíncrona fallida:', error);
      });
      return json(response, 202, {
        accepted: true,
        startedAt,
        options,
        queue: syncQueue.state()
      });
    }

    try {
      const result = await syncQueue.enqueue(options);
      const { report } = result;
      const failed = report.products.failed + report.associations.failed;
      json(response, failed ? 207 : 200, {
        startedAt,
        options: result.options,
        queue: result.queue,
        report
      });
    } catch (error) {
      console.error('Sincronización fallida:', error);
      json(response, 500, { startedAt, options, error: error.message });
    }
  });
  if (themaQueue) {
    server.once('listening', () => themaQueue.start());
    server.once('close', () => void themaQueue.stop());
  }
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Columnas IA y Flow de Thema en cada despliegue, solo si se activa.
  const themaProvision = startThemaProvision({
    enabled: process.env.THEMA_PROVISION_ON_START === 'true',
    connect: directusFromEnvironment
  });
  const themaPool = process.env.DIRECTUS_DATABASE_URL || process.env.DATABASE_URL
    ? poolFromEnvironment({ connectionTimeoutMillis: 1500, queryTimeoutMillis: 2000 })
    : null;
  const server = createSyncServer({ themaProvision, themaPool });
  if (themaPool) server.once('close', () => void themaPool.end());
  server.listen(PORT, () => {
    console.log(`Sincronizador ONIX → Akeneo escuchando en :${PORT}`);
    if (!SECRET) console.warn('AVISO: SYNC_SECRET no está definido, el endpoint queda abierto.');
  });
}

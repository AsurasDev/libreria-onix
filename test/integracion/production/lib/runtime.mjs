import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { catalogFixtures, LOCATION_CODE } from '../../fixtures/catalog.mjs';
import {
  n8nWebhookFlowId,
  n8nWebhookOperationId,
  n8nWebhookPath
} from '../../../../apps/catalogo-libros/src/n8n-webhook-flow.mjs';

const execFileAsync = promisify(execFile);

export const DIRECTUS_URL = process.env.DIRECTUS_URL ?? '';
export const AKENEO_URL = process.env.AKENEO_BASE_URL ?? '';
export const STOREFRONT_URL = process.env.STOREFRONT_URL ?? '';
export const MEDUSA_BACKEND_URL = process.env.MEDUSA_BACKEND_URL ?? '';

export const railway = {
  project: process.env.RAILWAY_PROJECT,
  directusDatabaseService: process.env.RAILWAY_DIRECTUS_DATABASE_SERVICE,
  n8nService: process.env.RAILWAY_N8N_SERVICE,
  medusaDatabaseService: process.env.RAILWAY_MEDUSA_DATABASE_SERVICE,
  environment: process.env.RAILWAY_ENVIRONMENT ?? 'production'
};

export const workflow = {
  directusToAkeneo: process.env.N8N_DIRECTUS_TO_AKENEO_WORKFLOW_NAME,
  akeneoToMedusa: process.env.N8N_AKENEO_TO_MEDUSA_WORKFLOW_NAME
};

export const makeRunId = () => process.env.RUN_ID
  ?? `PW-RWY-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`;

export const makeBooks = (runId, count = 5) => catalogFixtures.slice(0, count).map((fixture, index) => {
  const sequence = String(index + 1).padStart(2, '0');
  return {
    ...fixture,
    sequence,
    title: `${runId} · ${fixture.title}`,
    active: true,
    identityKey: `${runId.toLowerCase()}:${sequence}`,
    recordReference: `${runId}:${sequence}`,
    author: { ...fixture.author },
    locationCode: LOCATION_CODE,
    productForm: 'BA',
    format: 'Libro impreso',
    languageCode: 'spa',
    language: 'Español',
    publicationDate: '2026-08-19',
    year: 2026,
    countryCode: 'CO',
    height: 230,
    width: 150,
    editionType: 'NED',
    editionNumber: 1,
    editionStatement: 'Primera edición',
    audienceCode: '01',
    completion: fixture.description
  };
});

export function hydrateRetainedBooks(runId, retainedBooks) {
  const canonicalByIsbn = new Map(makeBooks(runId).map((book) => [book.isbn13, book]));
  return retainedBooks.map((book) => {
    const canonical = canonicalByIsbn.get(book.isbn13);
    if (!canonical) throw new Error(`ISBN retenido fuera del catálogo canónico: ${book.isbn13}.`);
    const retained = Object.fromEntries(
      Object.entries(book).filter(([, value]) => value !== undefined)
    );
    return {
      ...canonical,
      ...retained,
      author: { ...canonical.author, ...(book.author ?? {}) }
    };
  });
}

export const artifactDirectory = (runId) =>
  new URL(`../../../.production-integration/${runId}/`, import.meta.url);

export const manifestPath = (runId) => new URL('manifest.json', artifactDirectory(runId));

export async function writeJson(path, value) {
  await mkdir(new URL('.', path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export function requireEnvironment(names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Faltan variables: ${missing.join(', ')}`);
}

const railwayEnvironment = () => ({
  ...process.env,
  RAILWAY_CALLER: 'skill:use-railway@1.2.1',
  RAILWAY_AGENT_SESSION: process.env.RAILWAY_AGENT_SESSION
    ?? 'railway-skill-libreria-production-e2e'
});

const transientRailwayFailure = (error) => /(?:timed? out|timeout|ECONNRESET|EAI_AGAIN|ENETUNREACH|503|502|backboard\.railway\.com)/i.test(
  [error?.message, error?.stderr, error?.stdout].filter(Boolean).join('\n')
);

async function execRailway(args, { timeout, attempts = 4 }) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await execFileAsync('railway', args, {
        env: railwayEnvironment(),
        timeout,
        maxBuffer: 20 * 1024 * 1024
      });
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !transientRailwayFailure(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2_000));
    }
  }
  throw lastError;
}

export async function railwayCommand(args, { timeout = 10 * 60 * 1000 } = {}) {
  const resolvedArgs = [...args];
  for (const selector of ['-p', '--project']) {
    const index = resolvedArgs.indexOf(selector);
    const project = index >= 0 ? resolvedArgs[index + 1] : null;
    if (project && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(project)) {
      const { stdout } = await execRailway(['list', '--json'], { timeout });
      const match = JSON.parse(stdout).find((candidate) => candidate.name === project);
      if (!match) throw new Error(`Railway no encontró el proyecto ${project}.`);
      resolvedArgs[index + 1] = match.id;
    }
  }
  const { stdout, stderr } = await execRailway(resolvedArgs, { timeout });
  return { stdout, stderr };
}

const sqliteModule = '/usr/local/lib/node_modules/n8n/node_modules/.pnpm/'
  + 'sqlite3@5.1.7/node_modules/sqlite3';

export async function latestWorkflowExecution(workflowName) {
  const code = `
    const sqlite3 = require(${JSON.stringify(sqliteModule)}).verbose();
    const db = new sqlite3.Database(
      "/home/node/.n8n/database.sqlite",
      sqlite3.OPEN_READONLY
    );
    db.get(
      "SELECT e.id,e.workflowId,e.mode,e.status,e.finished,e.startedAt,e.stoppedAt " +
      "FROM execution_entity e JOIN workflow_entity w ON w.id=e.workflowId " +
      "WHERE w.name=? ORDER BY e.id DESC LIMIT 1",
      ${JSON.stringify(workflowName)},
      (error, row) => {
        if (error) throw error;
        console.log(JSON.stringify(row ?? null));
        db.close();
      }
    );
  `;
  const { stdout } = await railwayCommand([
    'ssh',
    '-p', railway.project,
    '-e', railway.environment,
    '-s', railway.n8nService,
    'node', '-e', code
  ]);
  const line = stdout.trim().split('\n').filter(Boolean).at(-1);
  return line ? JSON.parse(line) : null;
}

export async function n8nWorkflowState(workflowName) {
  const code = `
    const sqlite3 = require(${JSON.stringify(sqliteModule)}).verbose();
    const db = new sqlite3.Database(
      "/home/node/.n8n/database.sqlite",
      sqlite3.OPEN_READONLY
    );
    db.get(
      "SELECT id,name,active,versionId,activeVersionId,nodes FROM workflow_entity WHERE name=? LIMIT 1",
      ${JSON.stringify(workflowName)},
      (error, row) => {
        if (error) throw error;
        if (row) {
          const nodes = JSON.parse(row.nodes || "[]");
          row.triggerTypes = nodes
            .filter((node) => /(?:Trigger|webhook)$/i.test(node.type))
            .map((node) => node.type);
          row.webhookPaths = nodes
            .filter((node) => node.type === "n8n-nodes-base.webhook")
            .map((node) => node.parameters?.path)
            .filter(Boolean);
          delete row.nodes;
        }
        console.log(JSON.stringify(row ?? null));
        db.close();
      }
    );
  `;
  const { stdout } = await railwayCommand([
    'ssh',
    '-p', railway.project,
    '-e', railway.environment,
    '-s', railway.n8nService,
    'node', '-e', code
  ]);
  const line = stdout.trim().split('\n').filter(Boolean).at(-1);
  return line ? JSON.parse(line) : null;
}

export async function waitForWorkflowExecution(
  workflowName,
  { after, afterId, timeoutMs = 20 * 60 * 1000, intervalMs = 20_000 } = {}
) {
  const threshold = new Date(after ?? 0).getTime();
  const thresholdId = Number(afterId ?? 0);
  const started = Date.now();
  let lastTerminalFailure = null;
  while (Date.now() - started < timeoutMs) {
    const execution = await latestWorkflowExecution(workflowName);
    const executionTime = execution?.startedAt
      ? Date.parse(`${execution.startedAt.replace(' ', 'T')}Z`)
      : 0;
    if (executionTime >= threshold && Number(execution?.id ?? 0) > thresholdId) {
      if (execution.status === 'success') return execution;
      if (!['new', 'running', 'waiting', 'queued'].includes(execution.status)) {
        // Un alta completa de libro emite varios eventos. Una proyección temprana
        // puede fallar antes de que existan todas las relaciones, pero el último
        // webhook debe terminar correctamente con el estado consolidado.
        lastTerminalFailure = execution;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(
    `n8n no ejecutó ${workflowName} correctamente dentro del tiempo esperado.`
      + (lastTerminalFailure
        ? ` Última ejecución: ${lastTerminalFailure.id}/${lastTerminalFailure.status}.`
        : '')
  );
}

const quoteSql = (value) => `'${String(value).replaceAll("'", "''")}'`;

async function psql(project, service, sql) {
  const singleLineSql = sql
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
  const encodedSql = Buffer.from(singleLineSql, 'utf8').toString('base64');
  const { stdout } = await railwayCommand([
    'ssh',
    '-p', project,
    '-e', railway.environment,
    '-s', service,
    'sh', '-lc',
    `printf %s ${encodedSql} | base64 -d | psql "$DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1`
  ]);
  return stdout.trim().split('\n').at(-1);
}

export async function directusCount(isbns) {
  const list = isbns.map(quoteSql).join(', ');
  return Number(await psql(
    railway.project,
    railway.directusDatabaseService,
    `SELECT count(*) FROM books WHERE isbn13 IN (${list});`
  ));
}

export async function directusN8nWebhookState() {
  const output = await psql(
    railway.project,
    railway.directusDatabaseService,
    `SELECT jsonb_build_object(
       'id', flow.id,
       'name', flow.name,
       'status', flow.status,
       'trigger', flow.trigger,
       'options', flow.options,
       'operationId', operation.id,
       'operationType', operation.type,
       'operationOptions', operation.options
     )::text
     FROM directus_flows flow
     LEFT JOIN directus_operations operation ON operation.id = flow.operation
     WHERE flow.id = ${quoteSql(n8nWebhookFlowId)}
       AND operation.id = ${quoteSql(n8nWebhookOperationId)}
     LIMIT 1;`
  );
  if (!output) return null;
  const state = JSON.parse(output);
  return { ...state, expectedWebhookPath: n8nWebhookPath };
}

export async function directusPriceRows(isbns) {
  const list = isbns.map(quoteSql).join(', ');
  const output = await psql(
    railway.project,
    railway.directusDatabaseService,
    `SELECT COALESCE(jsonb_agg(jsonb_build_object(
       'isbn13', b.isbn13,
       'priceType', p.price_type,
       'amount', p.amount,
       'currency', p.currency_code,
       'territoryType', pt.territory_type,
       'territory', pt.territory_code,
       'included', pt.included
     ) ORDER BY b.isbn13), '[]'::jsonb)::text
     FROM books b
     JOIN book_supplies bs ON bs.book_id = b.id
     JOIN prices p ON p.book_supply_id = bs.id
     JOIN price_territories pt ON pt.price_id = p.id
     WHERE b.isbn13 IN (${list});`
  );
  return JSON.parse(output || '[]');
}

export async function minioObjectExists(objectKey) {
  if (!objectKey) return false;
  const { stdout } = await railwayCommand([
    'ssh',
    '-p', railway.project,
    '-e', railway.environment,
    '-s', process.env.RAILWAY_MINIO_SERVICE,
    'sh', '-lc',
    'if mc stat "local/$MINIO_BUCKET/$1" >/dev/null 2>&1; then echo 1; else echo 0; fi',
    'sh', objectKey
  ]);
  return stdout.trim().split('\n').at(-1) === '1';
}

export async function minioObjectsExist(objectKeys) {
  if (!objectKeys.length) return true;
  const { stdout } = await railwayCommand([
    'ssh',
    '-p', railway.project,
    '-e', railway.environment,
    '-s', process.env.RAILWAY_MINIO_SERVICE,
    'sh', '-lc',
    'for object_key; do if ! mc stat "local/$MINIO_BUCKET/$object_key" >/dev/null 2>&1; then echo 0; exit 0; fi; done; echo 1',
    'sh', ...objectKeys
  ]);
  return stdout.trim().split('\n').at(-1) === '1';
}

export async function assertMinioPrivate() {
  await railwayCommand([
    'ssh',
    '-p', railway.project,
    '-e', railway.environment,
    '-s', process.env.RAILWAY_MINIO_SERVICE,
    'sh', '-lc',
    'case "$(mc anonymous get local/$MINIO_BUCKET 2>&1)" in *private*) exit 0 ;; *) exit 1 ;; esac'
  ]);
  return true;
}

export async function deleteDirectusBooks(isbns) {
  if (!isbns.length) return 0;
  const list = isbns.map(quoteSql).join(', ');
  return Number(await psql(
    railway.project,
    railway.directusDatabaseService,
    `WITH deleted AS (DELETE FROM books WHERE isbn13 IN (${list}) RETURNING 1) SELECT count(*) FROM deleted;`
  ));
}

export async function deleteDirectusFixtures({ contributorIds = [], organizationIds = [] } = {}) {
  const deleted = { contributors: 0, organizations: 0 };
  if (contributorIds.length) {
    const list = contributorIds.map(quoteSql).join(', ');
    deleted.contributors = Number(await psql(
      railway.project,
      railway.directusDatabaseService,
      `WITH deleted AS (DELETE FROM contributors WHERE id IN (${list}) RETURNING 1) SELECT count(*) FROM deleted;`
    ));
  }
  if (organizationIds.length) {
    const list = organizationIds.map(quoteSql).join(', ');
    deleted.organizations = Number(await psql(
      railway.project,
      railway.directusDatabaseService,
      `WITH deleted AS (DELETE FROM organizations WHERE id IN (${list}) RETURNING 1) SELECT count(*) FROM deleted;`
    ));
  }
  return deleted;
}

export async function findDirectusFixtureIds(books = []) {
  if (!books.length) return { contributorIds: [], organizationIds: [], fileIds: [] };
  const authorIdentifiers = books.map((book) => `${book.recordReference}:AUTHOR`);
  const publisherIdentifiers = books.map((book) => `${book.recordReference}:PUBLISHER`);
  const isbns = books.map((book) => book.isbn13);
  const [contributors, organizations, files] = await Promise.all([
    psql(
      railway.project,
      railway.directusDatabaseService,
      `SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)::text FROM contributors
       WHERE name_identifier IN (${authorIdentifiers.map(quoteSql).join(', ')});`
    ),
    psql(
      railway.project,
      railway.directusDatabaseService,
      `SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)::text FROM organizations
       WHERE name_identifier IN (${publisherIdentifiers.map(quoteSql).join(', ')});`
    ),
    psql(
      railway.project,
      railway.directusDatabaseService,
      `SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)::text FROM directus_files
       WHERE EXISTS (
         SELECT 1
         FROM jsonb_array_elements_text(COALESCE(tags::jsonb, '[]'::jsonb)) tag(value)
         WHERE tag.value IN (${isbns.map(quoteSql).join(', ')})
       );`
    )
  ]);
  return {
    contributorIds: JSON.parse(contributors || '[]'),
    organizationIds: JSON.parse(organizations || '[]'),
    fileIds: JSON.parse(files || '[]')
  };
}

let directusToken;

async function authenticateDirectus() {
  requireEnvironment(['DIRECTUS_URL', 'DIRECTUS_EMAIL', 'DIRECTUS_PASSWORD']);
  if (directusToken) return directusToken;
  const response = await fetch(`${DIRECTUS_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.DIRECTUS_EMAIL,
      password: process.env.DIRECTUS_PASSWORD,
      mode: 'json'
    })
  });
  if (!response.ok) throw new Error(`Login API Directus: ${response.status}`);
  directusToken = (await response.json()).data.access_token;
  return directusToken;
}

export async function deleteDirectusFiles(fileIds = []) {
  const statuses = {};
  const existing = new Set(await directusFilesRemaining(fileIds));
  for (const fileId of fileIds) {
    if (!existing.has(fileId)) {
      statuses[fileId] = 404;
      continue;
    }
    const response = await fetch(`${DIRECTUS_URL}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await authenticateDirectus()}` }
    });
    if (![204, 404].includes(response.status)) {
      throw new Error(`Borrar archivo Directus ${fileId}: ${response.status}`);
    }
    statuses[fileId] = response.status;
  }
  return statuses;
}

export async function directusFilesRemaining(fileIds = []) {
  if (!fileIds.length) return [];
  const output = await psql(
    railway.project,
    railway.directusDatabaseService,
    `SELECT COALESCE(jsonb_agg(id), '[]'::jsonb)::text
     FROM directus_files
     WHERE id IN (${fileIds.map(quoteSql).join(', ')});`
  );
  return JSON.parse(output || '[]');
}

let medusaAdminToken;

async function authenticateMedusaAdmin() {
  requireEnvironment(['MEDUSA_BACKEND_URL', 'MEDUSA_ADMIN_EMAIL', 'MEDUSA_ADMIN_PASSWORD']);
  if (medusaAdminToken) return medusaAdminToken;
  const response = await fetch(`${MEDUSA_BACKEND_URL}/auth/user/emailpass`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.MEDUSA_ADMIN_EMAIL,
      password: process.env.MEDUSA_ADMIN_PASSWORD
    })
  });
  if (!response.ok) throw new Error(`Login admin Medusa: ${response.status}`);
  medusaAdminToken = (await response.json()).token;
  if (!medusaAdminToken) throw new Error('Medusa no devolvió token admin.');
  return medusaAdminToken;
}

async function medusaAdminRequest(path, options = {}) {
  const response = await fetch(`${MEDUSA_BACKEND_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${await authenticateMedusaAdmin()}`,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`Medusa admin ${options.method ?? 'GET'} ${path}: ${response.status} ${JSON.stringify(body)}`);
  }
  return body;
}

export async function medusaStockLocation(code = LOCATION_CODE) {
  const body = await medusaAdminRequest('/admin/stock-locations?limit=100');
  const locations = body.stock_locations ?? body.locations ?? [];
  const location = locations.find((candidate) => (
    candidate.name === code || candidate.metadata?.code === code
  ));
  if (!location) throw new Error(`Medusa no tiene la ubicación ${code}.`);
  return location;
}

export async function upsertMedusaInventory(book) {
  const location = await medusaStockLocation(book.locationCode);
  const search = await medusaAdminRequest(
    `/admin/inventory-items?sku=${encodeURIComponent(book.isbn13)}&limit=10`
  );
  let item = (search.inventory_items ?? []).find((candidate) => candidate.sku === book.isbn13);
  if (!item) {
    const created = await medusaAdminRequest('/admin/inventory-items', {
      method: 'POST',
      body: {
        sku: book.isbn13,
        title: book.isbn13,
        description: book.isbn13,
        requires_shipping: true,
        location_levels: [{
          location_id: location.id,
          stocked_quantity: book.stock
        }]
      }
    });
    item = created.inventory_item;
  } else {
    await medusaAdminRequest(
      `/admin/inventory-items/${item.id}/location-levels/${location.id}`,
      { method: 'POST', body: { stocked_quantity: book.stock } }
    );
  }
  const reconciled = await medusaAdminRequest('/admin/catalog/reconcile', {
    method: 'POST',
    body: { inventory_item_id: item.id }
  });
  if (reconciled.result?.status !== 'ready') {
    throw new Error(
      `Reconciliación Medusa incompleta para ${book.isbn13}: ${JSON.stringify(reconciled.result)}`
    );
  }
  return {
    itemId: item.id,
    sku: book.isbn13,
    stock: book.stock,
    locationId: location.id,
    locationCode: book.locationCode,
    reconciliation: reconciled.result
  };
}

export async function deleteMedusaInventory(itemIds = []) {
  const statuses = {};
  for (const itemId of itemIds) {
    const response = await fetch(
      `${MEDUSA_BACKEND_URL}/admin/inventory-items/${encodeURIComponent(itemId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${await authenticateMedusaAdmin()}` }
      }
    );
    if (![200, 204, 404].includes(response.status)) {
      throw new Error(`Borrar inventario Medusa ${itemId}: ${response.status}`);
    }
    statuses[itemId] = response.status;
  }
  return statuses;
}

export async function deleteMedusaProducts(productIds = []) {
  const statuses = {};
  for (const productId of productIds) {
    const response = await fetch(
      `${MEDUSA_BACKEND_URL}/admin/products/${encodeURIComponent(productId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${await authenticateMedusaAdmin()}` }
      }
    );
    if (![200, 204, 404].includes(response.status)) {
      throw new Error(`Borrar producto Medusa ${productId}: ${response.status}`);
    }
    statuses[productId] = response.status;
  }
  return statuses;
}

export async function medusaInventory(isbns) {
  const list = isbns.map(quoteSql).join(', ');
  const output = await psql(
    railway.project,
    railway.medusaDatabaseService,
    `SELECT COALESCE(jsonb_agg(to_jsonb(result) ORDER BY result.sku), '[]'::jsonb)::text
     FROM (
       SELECT item.id, item.sku, item.title, item.description,
              COALESCE(
                jsonb_agg(jsonb_build_object(
                  'id', level.id,
                  'location_id', level.location_id,
                  'stocked_quantity', level.stocked_quantity
                )) FILTER (WHERE level.id IS NOT NULL AND level.deleted_at IS NULL),
                '[]'::jsonb
              ) AS levels
       FROM inventory_item item
       LEFT JOIN inventory_level level ON level.inventory_item_id = item.id
       WHERE item.deleted_at IS NULL AND item.sku IN (${list})
       GROUP BY item.id
     ) result;`
  );
  return JSON.parse(output || '[]');
}

export async function medusaCount(isbns) {
  const list = isbns.map(quoteSql).join(', ');
  return Number(await psql(
    railway.project,
    railway.medusaDatabaseService,
    `SELECT count(*) FROM product WHERE deleted_at IS NULL AND metadata->>'akeneo_code' IN (${list});`
  ));
}

export async function medusaCurrencyEquivalence(sourceCurrency, targetCurrency) {
  const output = await psql(
    railway.project,
    railway.medusaDatabaseService,
    `SELECT COALESCE(jsonb_agg(to_jsonb(result)), '[]'::jsonb)::text
     FROM (
       SELECT id, source_currency AS "sourceCurrency",
              target_currency AS "targetCurrency", rate, source, effective_at AS "effectiveAt"
       FROM currency_equivalence
       WHERE deleted_at IS NULL
         AND source_currency = ${quoteSql(sourceCurrency.toUpperCase())}
         AND target_currency = ${quoteSql(targetCurrency.toUpperCase())}
     ) result;`
  );
  return JSON.parse(output || '[]');
}

export async function medusaProducts(isbns) {
  const list = isbns.map(quoteSql).join(', ');
  const output = await psql(
    railway.project,
    railway.medusaDatabaseService,
    `SELECT COALESCE(jsonb_agg(to_jsonb(result) ORDER BY result.isbn13), '[]'::jsonb)::text
     FROM (
       SELECT p.id AS "productId", p.metadata->>'akeneo_code' AS "isbn13", p.title, p.subtitle,
              p.description, p.status, p.thumbnail, p.metadata,
              min(variant.id) AS "variantId",
              min(variant.sku) AS sku,
              COALESCE(
                jsonb_agg(DISTINCT jsonb_build_object(
                  'amount', price.amount,
                  'currency', upper(price.currency_code)
                )) FILTER (WHERE price.id IS NOT NULL),
                '[]'::jsonb
              ) AS prices,
              COALESCE(
                jsonb_agg(DISTINCT jsonb_build_object(
                  'name', category.name,
                  'handle', category.handle,
                  'parent_handle', parent_category.handle,
                  'image', category.metadata->>'image',
                  'logo', category.metadata->>'logo',
                  'bio', category.metadata->>'bio'
                )) FILTER (WHERE category.id IS NOT NULL),
                '[]'::jsonb
              ) AS categories
       FROM product p
       LEFT JOIN product_variant variant
         ON variant.product_id = p.id AND variant.deleted_at IS NULL
       LEFT JOIN product_variant_price_set link
         ON link.variant_id = variant.id AND link.deleted_at IS NULL
       LEFT JOIN price
         ON price.price_set_id = link.price_set_id AND price.deleted_at IS NULL
       LEFT JOIN product_category_product category_link
         ON category_link.product_id = p.id
       LEFT JOIN product_category category
         ON category.id = category_link.product_category_id
        AND category.deleted_at IS NULL
       LEFT JOIN product_category parent_category
         ON parent_category.id = category.parent_category_id
        AND parent_category.deleted_at IS NULL
       WHERE p.deleted_at IS NULL
         AND p.metadata->>'akeneo_code' IN (${list})
       GROUP BY p.id
     ) result;`
  );
  return JSON.parse(output || '[]');
}

export async function waitForMedusaProducts(isbns, expected = isbns.length, timeoutMs = 20 * 60 * 1000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const products = await medusaProducts(isbns);
    if (products.length === expected) return products;
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  throw new Error(`Medusa no alcanzó ${expected} producto(s) para la ejecución.`);
}

export async function waitForMedusaCatalogStatus(
  isbns,
  expectedStatus,
  timeoutMs = 5 * 60 * 1000
) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const products = await medusaProducts(isbns);
    if (
      products.length === isbns.length
      && products.every((product) => product.metadata?.catalog_sync_status === expectedStatus)
    ) return products;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`Medusa no dejó los ${isbns.length} libros en ${expectedStatus}.`);
}

let akeneoToken;

const transientAkeneoStatus = new Set([429, 502, 503, 504]);
const transientAkeneoError = (error) => /(?:fetch failed|timeout|ECONNRESET|EAI_AGAIN|ENETUNREACH)/i.test(
  [error?.message, error?.cause?.message, error?.cause?.code].filter(Boolean).join(' ')
);

async function fetchAkeneo(url, options) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (attempt < 4 && transientAkeneoStatus.has(response.status)) {
        await response.body?.cancel().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, attempt * 1_500));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt === 4 || !transientAkeneoError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1_500));
    }
  }
  throw lastError;
}

export async function authenticateAkeneo() {
  requireEnvironment([
    'AKENEO_CLIENT_ID',
    'AKENEO_CLIENT_SECRET',
    'AKENEO_USERNAME',
    'AKENEO_PASSWORD'
  ]);
  if (akeneoToken) return akeneoToken;
  const credentials = Buffer.from(
    `${process.env.AKENEO_CLIENT_ID}:${process.env.AKENEO_CLIENT_SECRET}`
  ).toString('base64');
  const response = await fetchAkeneo(`${AKENEO_URL}/api/oauth/v1/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'password',
      username: process.env.AKENEO_USERNAME,
      password: process.env.AKENEO_PASSWORD
    })
  });
  if (!response.ok) throw new Error(`Login API Akeneo: ${response.status}`);
  akeneoToken = (await response.json()).access_token;
  return akeneoToken;
}

export async function akeneoProduct(isbn13) {
  const response = await fetchAkeneo(`${AKENEO_URL}/api/rest/v1/products/${isbn13}`, {
    headers: { Authorization: `Bearer ${await authenticateAkeneo()}` }
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Producto Akeneo ${isbn13}: ${response.status}`);
  return response.json();
}

export async function akeneoProductIdentifiers() {
  const token = await authenticateAkeneo();
  const identifiers = [];
  let next = `${AKENEO_URL}/api/rest/v1/products?limit=100&pagination_type=page&page=1`;
  while (next) {
    const response = await fetchAkeneo(next, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Listar productos Akeneo: ${response.status}`);
    const body = await response.json();
    identifiers.push(...(body?._embedded?.items ?? []).map((product) => product.identifier));
    next = body?._links?.next?.href ?? null;
  }
  return identifiers.filter(Boolean).sort();
}

export async function akeneoCatalogStructure() {
  const token = await authenticateAkeneo();
  const get = async (path) => fetchAkeneo(`${AKENEO_URL}/api/rest/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const cover = await get('/attributes/onix_cover_url');
  if (!cover.ok) throw new Error(`Akeneo no tiene onix_cover_url: ${cover.status}`);
  const forbidden = [
    'onix_cover',
    'onix_author_photo_url',
    'onix_publisher_logo_url',
    'onix_author_bio'
  ];
  const absent = {};
  for (const code of forbidden) {
    const response = await get(`/attributes/${code}`);
    if (response.status !== 404) {
      throw new Error(`El atributo retirado ${code} aún existe (HTTP ${response.status}).`);
    }
    absent[code] = true;
  }
  const familyResponse = await get('/families/libro');
  if (!familyResponse.ok) throw new Error(`Akeneo no tiene familia libro: ${familyResponse.status}`);
  const family = await familyResponse.json();
  for (const code of forbidden) {
    if ((family.attributes ?? []).includes(code)) {
      throw new Error(`La familia libro aún referencia ${code}.`);
    }
  }
  const channelResponse = await get('/channels/ecommerce');
  if (!channelResponse.ok) throw new Error(`Akeneo no tiene canal ecommerce: ${channelResponse.status}`);
  const channel = await channelResponse.json();
  return {
    coverUrlAttribute: true,
    forbiddenAttributesAbsent: absent,
    family: family.code,
    currencies: channel.currencies ?? []
  };
}

export async function deleteAkeneoProduct(isbn13) {
  const response = await fetchAkeneo(`${AKENEO_URL}/api/rest/v1/products/${isbn13}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${await authenticateAkeneo()}` }
  });
  if (![204, 404].includes(response.status)) {
    throw new Error(`Borrado Akeneo ${isbn13}: ${response.status}`);
  }
  return response.status;
}

export async function disableAkeneoProduct(isbn13) {
  const response = await fetchAkeneo(`${AKENEO_URL}/api/rest/v1/products/${isbn13}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${await authenticateAkeneo()}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ enabled: false })
  });
  if (!response.ok) throw new Error(`Desactivar producto Akeneo ${isbn13}: ${response.status}`);
  return response.status;
}

export async function waitForAkeneo(
  isbn13,
  timeoutMs = 20 * 60 * 1000,
  predicate = () => true
) {
  const started = Date.now();
  let lastTransientError;
  while (Date.now() - started < timeoutMs) {
    try {
      const product = await akeneoProduct(isbn13);
      if (product && predicate(product)) return product;
    } catch (error) {
      if (!transientAkeneoError(error)) throw error;
      lastTransientError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  throw new Error(
    `Akeneo no recibió la proyección completa de ${isbn13} en ${Math.round(timeoutMs / 60_000)} minutos.`
      + (lastTransientError ? ' La API tuvo errores transitorios durante la espera.' : '')
  );
}

export async function waitForAkeneoDescription(isbn13, expected, timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const product = await akeneoProduct(isbn13);
      const value = product?.values?.marketing_copy?.[0]?.data ?? '';
      if (value.replace(/<[^>]+>/g, '').trim() === expected) return product;
    } catch (error) {
      if (!transientAkeneoError(error)) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`Akeneo no confirmó la descripción comercial esperada para ${isbn13}.`);
}

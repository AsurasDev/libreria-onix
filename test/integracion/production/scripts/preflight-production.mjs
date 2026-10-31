import {
  AKENEO_URL,
  DIRECTUS_URL,
  MEDUSA_BACKEND_URL,
  STOREFRONT_URL,
  railway,
  railwayCommand,
  requireEnvironment,
} from '../lib/runtime.mjs';

requireEnvironment([
  'DIRECTUS_URL',
  'AKENEO_BASE_URL',
  'MEDUSA_BACKEND_URL',
  'STOREFRONT_URL',
  'N8N_URL',
  'RAILWAY_PROJECT',
  'RAILWAY_DIRECTUS_SERVICE',
  'RAILWAY_DIRECTUS_DATABASE_SERVICE',
  'RAILWAY_DIRECTUS_REDIS_SERVICE',
  'RAILWAY_N8N_SERVICE',
  'RAILWAY_AKENEO_SERVICE',
  'RAILWAY_MINIO_SERVICE',
  'RAILWAY_MEDUSA_SERVICE',
  'RAILWAY_MEDUSA_DATABASE_SERVICE',
]);

const serviceNames = [
  process.env.RAILWAY_DIRECTUS_SERVICE,
  process.env.RAILWAY_DIRECTUS_DATABASE_SERVICE,
  process.env.RAILWAY_DIRECTUS_REDIS_SERVICE,
  process.env.RAILWAY_N8N_SERVICE,
  process.env.RAILWAY_AKENEO_SERVICE,
  process.env.RAILWAY_MINIO_SERVICE,
  process.env.RAILWAY_MEDUSA_SERVICE,
  process.env.RAILWAY_MEDUSA_DATABASE_SERVICE,
];

const states = {};
for (const service of serviceNames) {
  const { stdout } = await railwayCommand([
    'service', 'status',
    '-p', railway.project,
    '-e', railway.environment,
    '-s', service,
    '--json',
  ]);
  const state = JSON.parse(stdout);
  if (state.status !== 'SUCCESS' || state.stopped) {
    throw new Error(`Preflight: ${service} no está saludable (${state.status ?? 'sin despliegue'}).`);
  }
  states[service] = state.status;
}

const orderSql = Buffer.from(
  'SELECT count(*) FROM "order" WHERE deleted_at IS NULL;',
  'utf8'
).toString('base64');
const { stdout: orderOutput } = await railwayCommand([
  'ssh',
  '-p', railway.project,
  '-e', railway.environment,
  '-s', railway.medusaDatabaseService,
  'sh', '-lc',
  `printf %s ${orderSql} | base64 -d | psql "$DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1`,
]);
const orders = Number(orderOutput.trim().split('\n').at(-1));
if (orders !== 0) {
  throw new Error(`Preflight detenido: Medusa tiene ${orders} pedido(s); se exige orders=0.`);
}

await railwayCommand([
  'ssh',
  '-p', railway.project,
  '-e', railway.environment,
  '-s', process.env.RAILWAY_MINIO_SERVICE,
  'sh', '-lc',
  'case "$(mc anonymous get local/$MINIO_BUCKET 2>&1)" in *private*) exit 0 ;; *) exit 1 ;; esac',
]);

const endpoints = [
  ['Directus', `${DIRECTUS_URL}/server/ping`, [200]],
  ['Akeneo', `${AKENEO_URL}/`, [200, 301, 302]],
  ['Medusa', `${MEDUSA_BACKEND_URL}/health`, [200]],
  ['Storefront', `${STOREFRONT_URL}/co`, [200]],
  ['n8n', `${process.env.N8N_URL}/healthz`, [200]],
];
for (const [name, url, expected] of endpoints) {
  const response = await fetch(url, { redirect: 'manual' });
  if (!expected.includes(response.status)) {
    throw new Error(`Preflight: ${name} respondió HTTP ${response.status}.`);
  }
}

process.stdout.write(`${JSON.stringify({ ok: true, orders, services: states })}\n`);

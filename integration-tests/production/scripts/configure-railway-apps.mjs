import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const requestedProject = process.argv[2] ?? 'libreria-medusa';
const environment = process.env.RAILWAY_ENVIRONMENT ?? 'production';
const required = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name}.`);
  return value.replace(/\/$/, '');
};

const directusUrl = required('DIRECTUS_URL');
const akeneoUrl = required('AKENEO_BASE_URL');
const n8nUrl = required('N8N_URL');
const medusaUrl = required('MEDUSA_BACKEND_URL');
const storefrontUrl = required('STOREFRONT_URL');
const railwayEnv = {
  ...process.env,
  RAILWAY_CALLER: 'skill:use-railway@1.2.1',
  RAILWAY_AGENT_SESSION: process.env.RAILWAY_AGENT_SESSION
    ?? 'railway-skill-libreria-production-migration'
};

async function resolveProject(value) {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value)) return value;
  const { stdout } = await execFileAsync('railway', ['list', '--json'], {
    env: railwayEnv,
    maxBuffer: 16 * 1024 * 1024
  });
  const match = JSON.parse(stdout).find((candidate) => candidate.name === value);
  if (!match) throw new Error(`Railway no encontró el proyecto ${value}.`);
  return match.id;
}

const project = await resolveProject(requestedProject);

const setFromStdin = (service, name, value) => new Promise((resolve, reject) => {
  const child = spawn('railway', [
    'variable', 'set', name,
    '--stdin', '--skip-deploys', '--json',
    '--project', project,
    '--environment', environment,
    '--service', service
  ], { env: railwayEnv, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('error', reject);
  child.on('close', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`No se pudo configurar ${service}.${name}: ${stderr.trim()}`));
  });
  child.stdin.end(value);
});

async function setMany(service, variables) {
  for (const [name, value] of Object.entries(variables)) {
    await setFromStdin(service, name, value);
  }
}

await setMany('Directus', {
  PUBLIC_URL: directusUrl,
  N8N_DIRECTUS_WEBHOOK_URL:
    'http://${{n8n.RAILWAY_PRIVATE_DOMAIN}}:5678/webhook/onix-directus-akeneo-v1',
  DIRECTUS_WEBHOOK_SECRET: '${{onix-sync.SYNC_SECRET}}',
  FLOWS_ENV_ALLOW_LIST: 'N8N_DIRECTUS_WEBHOOK_URL,DIRECTUS_WEBHOOK_SECRET'
});

await setMany('Akeneo', {
  PORT: '8080',
  APP_ENV: 'prod',
  APP_DEBUG: '0',
  AKENEO_PIM_URL: akeneoUrl,
  APP_DATABASE_HOST: '${{Akeneo-MySQL.RAILWAY_PRIVATE_DOMAIN}}',
  APP_DATABASE_PORT: '3306',
  APP_DATABASE_NAME: '${{Akeneo-MySQL.MYSQL_DATABASE}}',
  APP_DATABASE_USER: '${{Akeneo-MySQL.MYSQL_USER}}',
  APP_DATABASE_PASSWORD: '${{Akeneo-MySQL.MYSQL_PASSWORD}}',
  APP_INDEX_HOSTS: 'http://${{Akeneo-Elasticsearch.RAILWAY_PRIVATE_DOMAIN}}:9200'
});

await setMany('onix-sync', {
  PORT: '3000',
  DIRECTUS_DATABASE_URL:
    'postgresql://postgres:${{Directus-PostGIS.POSTGRES_PASSWORD}}@${{Directus-PostGIS.RAILWAY_PRIVATE_DOMAIN}}:5432/railway',
  DIRECTUS_PUBLIC_URL: directusUrl,
  DIRECTUS_STORAGE_LOCATION: 's3',
  AKENEO_BASE_URL: 'http://${{Akeneo.RAILWAY_PRIVATE_DOMAIN}}:8080',
  SEED_SAMPLE_DATA: '0'
});

await setMany('n8n', {
  DB_TYPE: 'sqlite',
  PORT: '5678',
  N8N_PORT: '5678',
  N8N_LISTEN_ADDRESS: '0.0.0.0',
  N8N_PROTOCOL: 'https',
  N8N_HOST: new URL(n8nUrl).hostname,
  N8N_EDITOR_BASE_URL: n8nUrl,
  N8N_WEBHOOK_URL: `${n8nUrl}/`,
  N8N_BLOCK_ENV_ACCESS_IN_NODE: 'false',
  N8N_RUNNERS_GRANT_TOKEN_TTL: '120',
  N8N_RUNNERS_TASK_TIMEOUT: '300',
  N8N_CONCURRENCY_PRODUCTION_LIMIT: '2',
  N8N_SAFE_START: 'true',
  N8N_ALLOWED_WORKFLOW_NAME:
    process.env.N8N_DIRECTUS_TO_AKENEO_WORKFLOW_NAME
      ?? '01 · ONIX (Directus) → Akeneo',
  N8N_RETIRED_WORKFLOW_NAME:
    process.env.N8N_AKENEO_TO_MEDUSA_WORKFLOW_NAME
      ?? '02 · RETIRADO · Akeneo → Medusa',
  ONIX_SYNC_URL: 'http://${{onix-sync.RAILWAY_PRIVATE_DOMAIN}}:3000',
  DIRECTUS_WEBHOOK_SECRET: '${{onix-sync.SYNC_SECRET}}',
  AKENEO_BASE_URL: 'http://${{Akeneo.RAILWAY_PRIVATE_DOMAIN}}:8080',
  N8N_SECURE_COOKIE: 'true'
});

await setMany('backend', {
  DIRECTUS_URL: 'http://${{Directus.RAILWAY_PRIVATE_DOMAIN}}:8055',
  DIRECTUS_PUBLIC_URL: directusUrl,
  AKENEO_BASE_URL: 'http://${{Akeneo.RAILWAY_PRIVATE_DOMAIN}}:8080',
  EUR_COP_RATE: process.env.EUR_COP_RATE ?? '3800',
  STORE_CORS: `${storefrontUrl},${medusaUrl}`,
  ADMIN_CORS: medusaUrl,
  AUTH_CORS: `${storefrontUrl},${medusaUrl}`
});

await setMany('storefront', {
  NEXT_PUBLIC_BASE_URL: storefrontUrl,
  NEXT_PUBLIC_MEDUSA_BACKEND_URL: medusaUrl
});

process.stdout.write(JSON.stringify({
  project: requestedProject,
  environment,
  configured: ['Directus', 'Akeneo', 'onix-sync', 'n8n', 'backend', 'storefront']
}) + '\n');

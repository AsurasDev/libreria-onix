import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const requestedProject = process.argv[2] ?? 'libreria-medusa';
const environment = process.env.RAILWAY_ENVIRONMENT ?? 'production';
const configOnly = process.env.RAILWAY_CONFIG_ONLY === '1';
const onlyN8n = process.env.RAILWAY_ONLY_N8N === '1';
const onlyStorefront = process.env.RAILWAY_ONLY_STOREFRONT === '1';
const railwayEnv = {
  ...process.env,
  RAILWAY_CALLER: 'skill:use-railway@1.2.1',
  RAILWAY_AGENT_SESSION: process.env.RAILWAY_AGENT_SESSION
    ?? 'railway-skill-libreria-production-migration'
};

const services = {
  postgis: 'Directus-PostGIS',
  redis: 'Directus-Redis',
  directus: 'Directus',
  mysql: 'Akeneo-MySQL',
  elasticsearch: 'Akeneo-Elasticsearch',
  minio: 'MinIO',
  n8n: 'n8n',
  storefront: 'storefront'
};

const railway = (args, options = {}) => execFileAsync('railway', args, {
  env: railwayEnv,
  maxBuffer: 16 * 1024 * 1024,
  ...options
});

async function resolveProject(value) {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value)) return value;
  const { stdout } = await railway(['list', '--json']);
  const match = JSON.parse(stdout).find((candidate) => candidate.name === value);
  if (!match) throw new Error(`Railway no encontró el proyecto ${value}.`);
  return match.id;
}

const project = await resolveProject(requestedProject);

async function listVariables(service) {
  const { stdout } = await railway([
    'variable', 'list', '--json',
    '--project', project,
    '--environment', environment,
    '--service', service
  ]);
  return JSON.parse(stdout);
}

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

async function ensureSecret(service, name) {
  const current = await listVariables(service);
  if (current[name]) return;
  await setFromStdin(service, name, randomBytes(36).toString('base64url'));
}

if (!configOnly && !onlyN8n && !onlyStorefront) {
  await setMany(services.postgis, {
    POSTGRES_USER: 'postgres',
    POSTGRES_DB: 'railway',
    PGDATA: '/var/lib/postgresql/data/pgdata',
    PGUSER: 'postgres',
    PGDATABASE: 'railway',
    PGHOST: '${{RAILWAY_PRIVATE_DOMAIN}}',
    PGPORT: '5432',
    PGPASSWORD: '${{POSTGRES_PASSWORD}}',
    DATABASE_URL:
      'postgresql://postgres:${{POSTGRES_PASSWORD}}@${{RAILWAY_PRIVATE_DOMAIN}}:5432/railway'
  });
  await ensureSecret(services.postgis, 'POSTGRES_PASSWORD');

  await ensureSecret(services.redis, 'REDIS_PASSWORD');

  await setMany(services.mysql, {
    MYSQL_DATABASE: 'akeneo',
    MYSQL_USER: 'akeneo'
  });
  await ensureSecret(services.mysql, 'MYSQL_PASSWORD');
  await ensureSecret(services.mysql, 'MYSQL_ROOT_PASSWORD');

  await setMany(services.elasticsearch, {
    'discovery.type': 'single-node',
    'xpack.security.enabled': 'false',
    'node.store.allow_mmap': 'false',
    'indices.id_field_data.enabled': 'true',
    ES_JAVA_OPTS: '-Xms512m -Xmx512m',
    RAILWAY_RUN_UID: '0'
  });

  await setMany(services.minio, {
    MINIO_ROOT_USER: 'onix-minio',
    MINIO_BUCKET: 'onix-catalog'
  });
  await ensureSecret(services.minio, 'MINIO_ROOT_PASSWORD');

  await setMany(services.directus, {
    PORT: '8055',
    DB_CLIENT: 'pg',
    DB_CONNECTION_STRING:
      'postgresql://postgres:${{Directus-PostGIS.POSTGRES_PASSWORD}}@directus-postgis.railway.internal:5432/railway',
    CACHE_ENABLED: 'true',
    CACHE_AUTO_PURGE: 'true',
    CACHE_STORE: 'redis',
    SYNCHRONIZATION_STORE: 'redis',
    REDIS:
      'redis://default:${{Directus-Redis.REDIS_PASSWORD}}@directus-redis.railway.internal:6379',
    STORAGE_LOCATIONS: 's3',
    STORAGE_S3_DRIVER: 's3',
    STORAGE_S3_KEY: '${{MinIO.MINIO_ROOT_USER}}',
    STORAGE_S3_SECRET: '${{MinIO.MINIO_ROOT_PASSWORD}}',
    STORAGE_S3_BUCKET: '${{MinIO.MINIO_BUCKET}}',
    STORAGE_S3_REGION: 'us-east-1',
    STORAGE_S3_ENDPOINT: 'http://minio.railway.internal:9000',
    STORAGE_S3_FORCE_PATH_STYLE: 'true',
    WEBSOCKETS_ENABLED: 'true',
    IP_TRUST_PROXY: 'true',
    LOG_STYLE: 'raw'
  });
  await ensureSecret(services.directus, 'SECRET');
}

const { stdout: serviceListOutput } = await railway([
  'service', 'list', '--json', '--project', project, '--environment', environment
]);
const serviceIds = Object.fromEntries(
  JSON.parse(serviceListOutput).map((service) => [service.name, service.id])
);

const edit = (service, path, value) => new Promise((resolve, reject) => {
  const [section, field] = path.split('.');
  const serviceId = serviceIds[service];
  if (!serviceId) return reject(new Error(`No existe el servicio ${service}.`));
  const patch = JSON.stringify({
    services: { [serviceId]: { [section]: { [field]: value } } }
  });
  const child = spawn('railway', [
    'environment', 'edit',
    '--project', project,
    '--environment', environment,
    '--message', `Configure ${service}: ${path}`,
    '--json'
  ], { env: railwayEnv, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('error', reject);
  child.on('close', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`No se pudo configurar ${service}.${path}: ${stderr.trim()}`));
  });
  child.stdin.end(patch);
});

if (!onlyN8n && !onlyStorefront) {
  await edit(
    services.redis,
    'deploy.startCommand',
    '/bin/sh -c "rm -rf $RAILWAY_VOLUME_MOUNT_PATH/lost+found/ && exec docker-entrypoint.sh redis-server --requirepass $REDIS_PASSWORD --save 60 1 --dir $RAILWAY_VOLUME_MOUNT_PATH"'
  );
  await edit(
    services.mysql,
    'deploy.startCommand',
    'docker-entrypoint.sh mysqld --log-bin-trust-function-creators=1'
  );
  await edit(services.minio, 'deploy.startCommand', '');
}
// Los clones se mantuvieron congelados con `tail -f /dev/null` durante el corte.
// Restablecer el comando vacío devuelve el control al ENTRYPOINT/CMD versionado.
if (!onlyStorefront) {
  await edit(services.n8n, 'deploy.startCommand', '');
  await edit(services.n8n, 'deploy.healthcheckPath', '/healthz');
}
if (!onlyN8n) {
  await edit(services.storefront, 'deploy.startCommand', '');
  await edit(services.storefront, 'deploy.healthcheckPath', '/co');
}
if (!onlyN8n && !onlyStorefront) {
  await edit(services.directus, 'deploy.healthcheckPath', '/server/ping');
}

const images = {
  [services.postgis]: 'postgis/postgis:17-3.5',
  [services.redis]: 'redis:8.2.1',
  [services.directus]: 'directus/directus:12.1.1',
  [services.mysql]: 'mysql:8.0.34'
};

if (!onlyN8n && !onlyStorefront) {
  for (const [service, image] of Object.entries(images)) {
    await railway([
      'service', 'source', 'connect',
      '--project', project,
      '--environment', environment,
      '--service', service,
      '--image', image,
      '--json'
    ]);
  }
}

process.stdout.write(JSON.stringify({
  project: requestedProject,
  environment,
  configured: onlyN8n
    ? [services.n8n]
    : onlyStorefront
      ? [services.storefront]
      : [...Object.keys(images), services.storefront]
}) + '\n');

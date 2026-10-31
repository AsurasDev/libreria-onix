import { mkdir, writeFile } from 'node:fs/promises';
import {
  artifactDirectory,
  makeRunId,
  railway,
  railwayCommand,
  requireEnvironment,
} from '../lib/runtime.mjs';

requireEnvironment([
  'RAILWAY_PROJECT',
  'RAILWAY_DIRECTUS_DATABASE_SERVICE',
  'RAILWAY_AKENEO_DATABASE_SERVICE',
  'RAILWAY_MEDUSA_DATABASE_SERVICE',
  'RAILWAY_N8N_SERVICE',
  'RAILWAY_MINIO_SERVICE',
  'RAILWAY_MINIO_BUCKET',
]);

const runId = makeRunId();
if (!/^PW-RWY-[A-Za-z0-9-]+$/.test(runId)) throw new Error(`RUN_ID no válido: ${runId}`);

async function ssh(service, script, args = []) {
  const { stdout } = await railwayCommand([
    'ssh', '-p', railway.project, '-e', railway.environment, '-s', service,
    'sh', '-lc', script, 'onix-backup', runId, ...args,
  ]);
  return stdout.trim().split('\n').filter(Boolean).at(-1) ?? '';
}

const postgres = async (service, label) => ssh(service, String.raw`
  set -eu
  target="$RAILWAY_VOLUME_MOUNT_PATH/onix-backups"
  mkdir -p "$target"
  file="$target/$1-$2.dump"
  pg_dump "$DATABASE_URL" -Fc -f "$file"
  sha256sum "$file"
`, [label]);

const backups = {
  directusPostgres: await postgres(
    process.env.RAILWAY_DIRECTUS_DATABASE_SERVICE,
    'directus-postgres'
  ),
  medusaPostgres: await postgres(
    process.env.RAILWAY_MEDUSA_DATABASE_SERVICE,
    'medusa-postgres'
  ),
  akeneoMysql: await ssh(process.env.RAILWAY_AKENEO_DATABASE_SERVICE, String.raw`
    set -eu
    target="$RAILWAY_VOLUME_MOUNT_PATH/onix-backups"
    mkdir -p "$target"
    file="$target/$1-akeneo-mysql.sql.gz"
    mysqldump --single-transaction --routines --events \
      -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" | gzip > "$file"
    sha256sum "$file"
  `),
  n8n: await ssh(process.env.RAILWAY_N8N_SERVICE, String.raw`
    set -eu
    source="$(printenv N8N_USER_FOLDER || true)"
    [ -n "$source" ] || source=/home/node/.n8n
    target="$source/onix-backups/$1"
    mkdir -p "$target"
    cp "$source"/database.sqlite* "$target"/
    cp "$source/config" "$target"/config 2>/dev/null || true
    sha256sum "$target"/database.sqlite
  `),
  minio: await ssh(process.env.RAILWAY_MINIO_SERVICE, String.raw`
    set -eu
    [ "$2" != onix-backups ]
    mc mb --ignore-existing local/onix-backups >/dev/null
    mc anonymous set none local/onix-backups >/dev/null
    source_count="$(mc ls --recursive "local/$2/" | wc -l | tr -d ' ')"
    if [ "$source_count" -gt 0 ]; then
      mc mirror --overwrite "local/$2" "local/onix-backups/$1" >/dev/null
    fi
    count="$(mc ls --recursive "local/onix-backups/$1/" | wc -l | tr -d ' ')"
    printf '%s objects\n' "$count"
  `, [process.env.RAILWAY_MINIO_BUCKET]),
};

const result = { runId, createdAt: new Date().toISOString(), backups };
await mkdir(artifactDirectory(runId), { recursive: true });
await writeFile(
  new URL('backup.json', artifactDirectory(runId)),
  `${JSON.stringify(result, null, 2)}\n`,
  'utf8'
);
process.stdout.write(`${JSON.stringify(result)}\n`);

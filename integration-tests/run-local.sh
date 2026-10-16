#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME_DIR="$ROOT_DIR/.local-integration"
NETWORK="libreria-onix-e2e-network"
TOOLS_IMAGE="libreria-onix-e2e-tools:local"
AKENEO_IMAGE="libreria-onix-e2e-akeneo:local"
N8N_IMAGE="libreria-onix-e2e-n8n:local"
MEDUSA_IMAGE="libreria-onix-e2e-medusa:local"
MEDUSA_BASE_IMAGE="libreria-onix-e2e-medusa-base:local"
STOREFRONT_IMAGE="libreria-onix-e2e-storefront:local"
PLAYWRIGHT_IMAGE="libreria-onix-e2e-playwright:local"
CONTRACT_NETWORK="libreria-onix-e2e-contract-network"
MINIO_IMAGE="libreria-onix-e2e-minio:2025-04-22"
MINIO_MC_IMAGE="libreria-onix-e2e-mc:2025-04-16"
WORKFLOW_01_ID="LibreriaOnixE2E01"
DIRECTUS_EMAIL="admin@example.com"
DIRECTUS_PASSWORD="Directus-local-2026!"
DIRECTUS_SERVICE_TOKEN="directus-local-medusa-static-2026"
AKENEO_PASSWORD="Akeneo-local-2026!"
MEDUSA_ADMIN_EMAIL="admin@medusa.local"
MEDUSA_ADMIN_PASSWORD="Medusa-local-2026!"
MINIO_ROOT_USER="onix-minio"
MINIO_ROOT_PASSWORD="onix-minio-local-2026"
MINIO_BUCKET="directus-assets"
SYNC_SECRET="onix-local-sync-secret"
N8N_WEBHOOK_PATH="onix-directus-akeneo-v1"

cleanup() {
  if [ "${KEEP_CONTAINERS:-0}" = "1" ]; then
    echo "KEEP_CONTAINERS=1: se conserva el entorno para inspección."
    return
  fi
  "$ROOT_DIR/integration-tests/cleanup-local.sh"
}
trap cleanup EXIT

log() {
  printf '\n── %s ──\n' "$1"
}

wait_for_http() {
  local url="$1"
  local label="$2"
  local attempts="${3:-120}"
  local container="${4:-}"
  local target_network="${5:-$NETWORK}"
  local i
  for ((i = 1; i <= attempts; i++)); do
    if docker run --rm --network "$target_network" "$TOOLS_IMAGE" \
      node -e 'fetch(process.argv[1]).then(r => process.exit(r.status < 500 ? 0 : 1)).catch(() => process.exit(1))' \
      "$url" >/dev/null 2>&1; then
      echo "$label listo."
      return 0
    fi
    if [ -n "$container" ] && [ "$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null || true)" != "true" ]; then
      echo "$label se detuvo antes de estar listo." >&2
      docker logs --tail 120 "$container" >&2 || true
      return 1
    fi
    sleep 2
  done
  echo "$label no estuvo listo a tiempo." >&2
  return 1
}

latest_n8n_execution() {
  docker exec -e WORKFLOW_NAME='E2E local · ONIX (Directus) → Akeneo' \
    libreria-onix-e2e-n8n node -e '
      const sqlite3 = require(
        "/usr/local/lib/node_modules/n8n/node_modules/.pnpm/sqlite3@5.1.7/node_modules/sqlite3"
      ).verbose();
      const db = new sqlite3.Database(
        "/home/node/.n8n/database.sqlite",
        sqlite3.OPEN_READONLY
      );
      db.get(
        "SELECT e.id,e.mode,e.status,e.finished,e.startedAt,e.stoppedAt " +
        "FROM execution_entity e JOIN workflow_entity w ON w.id=e.workflowId " +
        "WHERE w.name=? ORDER BY e.id DESC LIMIT 1",
        process.env.WORKFLOW_NAME,
        (error, row) => {
          if (error) throw error;
          console.log(JSON.stringify(row ?? null));
          db.close();
        }
      );
    '
}

execution_field() {
  local execution="$1"
  local field="$2"
  node -e '
    const value = JSON.parse(process.argv[1] || "null");
    process.stdout.write(String(value?.[process.argv[2]] ?? ""));
  ' "$execution" "$field"
}

wait_for_n8n_success_after() {
  local after_id="$1"
  local output_file="$2"
  local attempts="${3:-180}"
  local execution id status i
  for ((i = 1; i <= attempts; i++)); do
    execution="$(latest_n8n_execution)"
    id="$(execution_field "$execution" id)"
    status="$(execution_field "$execution" status)"
    if [ -n "$id" ] && [ "$id" -gt "$after_id" ] && [ "$status" = "success" ]; then
      printf '%s\n' "$execution" > "$output_file"
      printf '%s' "$id"
      return 0
    fi
    sleep 2
  done
  echo "n8n no completó un webhook correcto después de la ejecución $after_id." >&2
  latest_n8n_execution >&2 || true
  return 1
}

wait_for_n8n_webhook() {
  local attempts="${1:-120}"
  local status i
  for ((i = 1; i <= attempts; i++)); do
    status="$(docker run --rm --network "$NETWORK" \
      -e N8N_WEBHOOK_URL="http://n8n:5678/webhook/$N8N_WEBHOOK_PATH" \
      "$TOOLS_IMAGE" node -e '
        fetch(process.env.N8N_WEBHOOK_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event: "webhook.readiness" }),
          signal: AbortSignal.timeout(10000)
        }).then((response) => process.stdout.write(String(response.status)))
          .catch(() => process.exit(1));
      ' 2>/dev/null || true)"
    if [ -n "$status" ] && [ "$status" != "404" ]; then
      echo "Webhook n8n registrado."
      return 0
    fi
    sleep 2
  done
  echo "n8n quedó saludable, pero no registró el webhook $N8N_WEBHOOK_PATH." >&2
  docker logs --tail 120 libreria-onix-e2e-n8n >&2 || true
  return 1
}

wait_for_sync_idle() {
  local attempts="${1:-180}"
  local i
  for ((i = 1; i <= attempts; i++)); do
    if docker run --rm --network "$NETWORK" "$TOOLS_IMAGE" node -e '
      fetch("http://onix-sync:3000/health")
        .then((response) => response.json())
        .then((body) => {
          const queue = body.queue ?? {};
          process.exit(queue.running === false && (queue.pending ?? 0) === 0 ? 0 : 1);
        })
        .catch(() => process.exit(1));
    ' >/dev/null 2>&1; then
      echo "Cola onix-sync procesada."
      return 0
    fi
    sleep 2
  done
  echo "onix-sync no vació la cola de webhooks a tiempo." >&2
  docker logs --tail 120 libreria-onix-e2e-onix-sync >&2 || true
  return 1
}

akeneo_env=(
  -e AKENEO_BASE_URL=http://akeneo:8080
  -e AKENEO_USERNAME=admin
  -e AKENEO_PASSWORD="$AKENEO_PASSWORD"
)

mkdir -p "$RUNTIME_DIR"
"$ROOT_DIR/integration-tests/cleanup-local.sh" >/dev/null

log "Construir imágenes locales"
docker build --target server -f "$ROOT_DIR/integration-tests/docker/minio-source.Dockerfile" -t "$MINIO_IMAGE" "$ROOT_DIR"
docker build --target client -f "$ROOT_DIR/integration-tests/docker/minio-source.Dockerfile" -t "$MINIO_MC_IMAGE" "$ROOT_DIR"
docker build -f "$ROOT_DIR/integration-tests/docker/onix-tools.Dockerfile" \
  -t "$TOOLS_IMAGE" "$ROOT_DIR"
docker build --platform linux/amd64 --load \
  -f "$ROOT_DIR/integration-tests/docker/akeneo-api.Dockerfile" \
  -t "$AKENEO_IMAGE" "$ROOT_DIR"
docker build -f "$ROOT_DIR/integration-tests/docker/n8n.Dockerfile" \
  -t "$N8N_IMAGE" "$ROOT_DIR"
# El migrador de Medusa 2.x se bloquea en Linux ARM64 antes de la primera
# migración. Railway usa x86_64 y la prueba local replica esa arquitectura.
docker build --platform linux/amd64 --load \
  -t "$MEDUSA_BASE_IMAGE" "$ROOT_DIR/libreria-medusa/apps/backend"
docker build --platform linux/amd64 --load \
  -f "$ROOT_DIR/integration-tests/docker/medusa-local.Dockerfile" \
  --build-arg MEDUSA_BASE_IMAGE="$MEDUSA_BASE_IMAGE" \
  -t "$MEDUSA_IMAGE" "$ROOT_DIR"

docker network create "$NETWORK" >/dev/null
for volume in \
  libreria-onix-e2e-directus-db-data \
  libreria-onix-e2e-minio-data \
  libreria-onix-e2e-mysql-data \
  libreria-onix-e2e-elasticsearch-data \
  libreria-onix-e2e-medusa-db-data \
  libreria-onix-e2e-medusa-redis-data \
  libreria-onix-e2e-n8n-data; do
  docker volume create "$volume" >/dev/null
done

log "MinIO privado, Directus y PostgreSQL"
docker run -d --name libreria-onix-e2e-directus-db --network "$NETWORK" \
  --network-alias directus-db \
  --health-cmd='pg_isready -U directus -d directus' --health-interval=2s --health-retries=30 \
  -v libreria-onix-e2e-directus-db-data:/var/lib/postgresql/data \
  -e POSTGRES_DB=directus -e POSTGRES_USER=directus -e POSTGRES_PASSWORD=directus \
  postgres:17-alpine >/dev/null

docker run -d --name libreria-onix-e2e-minio --network "$NETWORK" \
  --network-alias minio \
  -v libreria-onix-e2e-minio-data:/data \
  -e MINIO_ROOT_USER="$MINIO_ROOT_USER" \
  -e MINIO_ROOT_PASSWORD="$MINIO_ROOT_PASSWORD" \
  "$MINIO_IMAGE" server /data --console-address :9001 >/dev/null
wait_for_http http://minio:9000/minio/health/live MinIO 60 libreria-onix-e2e-minio

docker run --rm --network "$NETWORK" --entrypoint /bin/sh "$MINIO_MC_IMAGE" -c \
  "mc alias set local http://minio:9000 '$MINIO_ROOT_USER' '$MINIO_ROOT_PASSWORD' >/dev/null && mc mb --ignore-existing local/$MINIO_BUCKET >/dev/null && mc anonymous set none local/$MINIO_BUCKET >/dev/null"

docker run -d --name libreria-onix-e2e-directus --network "$NETWORK" \
  --network-alias directus \
  -e KEY=local-directus-key -e SECRET=local-directus-secret \
  -e MAX_PAYLOAD_SIZE=20mb \
  -e ACCESS_TOKEN_TTL=2h \
  -e ADMIN_EMAIL="$DIRECTUS_EMAIL" -e ADMIN_PASSWORD="$DIRECTUS_PASSWORD" \
  -e DB_CLIENT=pg -e DB_HOST=directus-db -e DB_PORT=5432 \
  -e DB_DATABASE=directus -e DB_USER=directus -e DB_PASSWORD=directus \
  -e PUBLIC_URL=http://directus:8055 \
  -e STORAGE_LOCATIONS=s3 \
  -e STORAGE_S3_DRIVER=s3 \
  -e STORAGE_S3_KEY="$MINIO_ROOT_USER" \
  -e STORAGE_S3_SECRET="$MINIO_ROOT_PASSWORD" \
  -e STORAGE_S3_BUCKET="$MINIO_BUCKET" \
  -e STORAGE_S3_REGION=us-east-1 \
  -e STORAGE_S3_ENDPOINT=http://minio:9000 \
  -e STORAGE_S3_FORCE_PATH_STYLE=true \
  -e N8N_DIRECTUS_WEBHOOK_URL="http://n8n:5678/webhook/$N8N_WEBHOOK_PATH" \
  -e DIRECTUS_WEBHOOK_SECRET="$SYNC_SECRET" \
  -e FLOWS_ENV_ALLOW_LIST=N8N_DIRECTUS_WEBHOOK_URL,DIRECTUS_WEBHOOK_SECRET \
  directus/directus:12.1.1 >/dev/null

wait_for_http http://directus:8055/server/health Directus 90 libreria-onix-e2e-directus

docker run --rm --network "$NETWORK" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_EMAIL="$DIRECTUS_EMAIL" \
  -e DIRECTUS_PASSWORD="$DIRECTUS_PASSWORD" \
  -e SEED_SAMPLE_DATA=0 \
  "$TOOLS_IMAGE" npm run bootstrap

docker run --rm --network "$NETWORK" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_EMAIL="$DIRECTUS_EMAIL" \
  -e DIRECTUS_PASSWORD="$DIRECTUS_PASSWORD" \
  -e MINIO_INTERNAL_URL=http://minio:9000 \
  -e MINIO_BUCKET="$MINIO_BUCKET" \
  -e SEED_REPORT_PATH=/runtime/directus-seed.json \
  -v "$RUNTIME_DIR:/runtime" \
  "$TOOLS_IMAGE" node integration-tests/seed-directus.mjs

log "MySQL, Elasticsearch y Akeneo"
docker run -d --name libreria-onix-e2e-mysql --network "$NETWORK" \
  --network-alias mysql \
  --health-cmd='mysqladmin ping -h localhost -u root -proot-local' --health-interval=3s --health-retries=40 \
  -v libreria-onix-e2e-mysql-data:/var/lib/mysql \
  -e MYSQL_ROOT_PASSWORD=root-local \
  -e MYSQL_DATABASE=akeneo -e MYSQL_USER=akeneo -e MYSQL_PASSWORD=akeneo \
  mysql:8.0.34 \
  --innodb-buffer-pool-size=128M \
  --key-buffer-size=16M \
  --performance-schema=OFF >/dev/null

# QEMU x86 sobre Apple Silicon provoca SIGSEGV en el compilador C1 de la
# JVM 23. Railway x86 nativo no necesita esta mitigación; la prueba local
# usa C2 directamente para conservar rendimiento y estabilidad.
docker run -d --name libreria-onix-e2e-elasticsearch --network "$NETWORK" \
  --network-alias elasticsearch \
  -v libreria-onix-e2e-elasticsearch-data:/usr/share/elasticsearch/data \
  -e discovery.type=single-node \
  -e xpack.security.enabled=false \
  -e xpack.ml.enabled=false \
  -e node.store.allow_mmap=false \
  -e 'CLI_JAVA_OPTS=-XX:-TieredCompilation' \
  -e 'ES_JAVA_OPTS=-Xms256m -Xmx256m -XX:-TieredCompilation' \
  docker.elastic.co/elasticsearch/elasticsearch:8.17.0 >/dev/null

docker run -d --platform linux/amd64 --name libreria-onix-e2e-akeneo --network "$NETWORK" \
  --network-alias akeneo \
  -e APP_DATABASE_HOST=mysql -e APP_DATABASE_PORT=3306 \
  -e APP_DATABASE_NAME=akeneo -e APP_DATABASE_USER=akeneo -e APP_DATABASE_PASSWORD=akeneo \
  -e APP_INDEX_HOSTS=http://elasticsearch:9200 \
  -e APP_SECRET=akeneo-local-secret \
  -e AKENEO_PIM_URL=http://akeneo:8080 \
  -e AKENEO_ADMIN_USERNAME=admin \
  -e AKENEO_ADMIN_EMAIL=admin@example.com \
  -e AKENEO_ADMIN_PASSWORD="$AKENEO_PASSWORD" \
  -e AKENEO_DEPENDENCY_WAIT_ATTEMPTS=600 \
  "$AKENEO_IMAGE" >/dev/null

wait_for_http http://akeneo:8080/api/oauth/v1/token "Akeneo API" 900 libreria-onix-e2e-akeneo

oauth_output="$(docker exec libreria-onix-e2e-akeneo sh -lc \
  'su -s /bin/sh www-data -c "APP_ENV=prod php bin/console pim:oauth-server:create-client onix-sync --no-interaction --env=prod"')"
AKENEO_CLIENT_ID="$(printf '%s\n' "$oauth_output" | sed -nE \
  -e 's/^client_id:[[:space:]]*([^[:space:]]+).*/\1/p' \
  -e 's/.*public id[ :]+([^, ]+).*/\1/p' | tail -1)"
AKENEO_CLIENT_SECRET="$(printf '%s\n' "$oauth_output" | sed -nE \
  's/^secret:[[:space:]]*([^[:space:]]+).*/\1/p' | tail -1)"
if [ -z "$AKENEO_CLIENT_ID" ] || [ -z "$AKENEO_CLIENT_SECRET" ]; then
  echo "No se pudieron leer las credenciales OAuth generadas por Akeneo." >&2
  exit 1
fi
AKENEO_BASIC_AUTH="Basic $(printf '%s' "$AKENEO_CLIENT_ID:$AKENEO_CLIENT_SECRET" | base64 | tr -d '\n')"
akeneo_env+=(
  -e AKENEO_CLIENT_ID="$AKENEO_CLIENT_ID"
  -e AKENEO_CLIENT_SECRET="$AKENEO_CLIENT_SECRET"
)

# La API REST de Akeneo permite consultar monedas/locales, pero su activación
# pertenece a la interfaz interna. En este catálogo efímero se habilitan antes
# de asociarlos al canal ecommerce.
docker exec -e MYSQL_PWD=akeneo libreria-onix-e2e-mysql \
  mysql -u akeneo -D akeneo -e \
  "UPDATE pim_catalog_currency SET is_activated = 1 WHERE code IN ('COP', 'EUR'); UPDATE pim_catalog_locale SET is_activated = 1 WHERE code = 'es_ES';"

docker run --rm --network "$NETWORK" "${akeneo_env[@]}" \
  "$TOOLS_IMAGE" node scripts/sync-akeneo-structure.mjs --skip-options
docker exec libreria-onix-e2e-akeneo sh -lc \
  'su -s /bin/sh www-data -c "APP_ENV=prod php bin/console onix:catalog:retire-attributes --no-interaction --env=prod"'
docker run --rm --network "$NETWORK" "${akeneo_env[@]}" \
  "$TOOLS_IMAGE" node integration-tests/setup-akeneo.mjs

log "onix-sync y n8n por webhook"
docker run -d --name libreria-onix-e2e-onix-sync --network "$NETWORK" \
  --network-alias onix-sync \
  -e DIRECTUS_DATABASE_URL=postgresql://directus:directus@directus-db:5432/directus \
  -e DIRECTUS_PUBLIC_URL=http://directus:8055 \
  -e AKENEO_BASE_URL=http://akeneo:8080 \
  -e AKENEO_CLIENT_ID="$AKENEO_CLIENT_ID" \
  -e AKENEO_CLIENT_SECRET="$AKENEO_CLIENT_SECRET" \
  -e AKENEO_USERNAME=admin -e AKENEO_PASSWORD="$AKENEO_PASSWORD" \
  -e SYNC_SECRET="$SYNC_SECRET" \
  "$TOOLS_IMAGE" >/dev/null
wait_for_http http://onix-sync:3000/health onix-sync 60 libreria-onix-e2e-onix-sync

docker run --rm --network "$NETWORK" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_EMAIL="$DIRECTUS_EMAIL" \
  -e DIRECTUS_PASSWORD="$DIRECTUS_PASSWORD" \
  -e DIRECTUS_SERVICE_TOKEN="$DIRECTUS_SERVICE_TOKEN" \
  "$TOOLS_IMAGE" node -e '
    const base = process.env.DIRECTUS_URL;
    const response = await fetch(`${base}/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: process.env.DIRECTUS_EMAIL, password: process.env.DIRECTUS_PASSWORD })
    });
    if (!response.ok) process.exit(1);
    const access = (await response.json()).data.access_token;
    const me = await fetch(`${base}/users/me?fields=id`, {
      headers: { authorization: `Bearer ${access}` }
    });
    if (!me.ok) process.exit(1);
    const userId = (await me.json()).data.id;
    const patched = await fetch(`${base}/users/${userId}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
      body: JSON.stringify({ token: process.env.DIRECTUS_SERVICE_TOKEN })
    });
    if (!patched.ok) process.exit(1);
    const verified = await fetch(`${base}/items/books?limit=1&fields=id`, {
      headers: { authorization: `Bearer ${process.env.DIRECTUS_SERVICE_TOKEN}` }
    });
    if (!verified.ok) process.exit(1);
  '
DIRECTUS_TOKEN="$DIRECTUS_SERVICE_TOKEN"

docker run --rm \
  -e TEST_WORKFLOW_01_ID="$WORKFLOW_01_ID" \
  -v "$RUNTIME_DIR:/runtime" \
  "$TOOLS_IMAGE" node integration-tests/prepare-n8n-workflow.mjs

docker volume create libreria-onix-e2e-n8n-data >/dev/null
docker run --rm --network "$NETWORK" \
  -v libreria-onix-e2e-n8n-data:/home/node/.n8n \
  -v "$RUNTIME_DIR:/fixtures:ro" \
  -e N8N_ENCRYPTION_KEY=local-n8n-encryption-key-2026 \
"$N8N_IMAGE" import:workflow --input=/fixtures/workflow-01-e2e.json

docker run --rm --network "$NETWORK" \
  -v libreria-onix-e2e-n8n-data:/home/node/.n8n \
  -e N8N_ENCRYPTION_KEY=local-n8n-encryption-key-2026 \
  "$N8N_IMAGE" update:workflow --id="$WORKFLOW_01_ID" --active=true

docker run -d --name libreria-onix-e2e-n8n --network "$NETWORK" \
  --network-alias n8n \
  -v libreria-onix-e2e-n8n-data:/home/node/.n8n \
  -e N8N_ENCRYPTION_KEY=local-n8n-encryption-key-2026 \
  -e NODE_OPTIONS=--max-old-space-size=640 \
  -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
  -e N8N_RUNNERS_GRANT_TOKEN_TTL=120 \
  -e N8N_RUNNERS_TASK_TIMEOUT=300 \
  -e N8N_CONCURRENCY_PRODUCTION_LIMIT=2 \
  -e N8N_DIAGNOSTICS_ENABLED=false \
  -e N8N_PERSONALIZATION_ENABLED=false \
  -e N8N_PROTOCOL=http \
  -e N8N_HOST=n8n \
  -e N8N_PORT=5678 \
  -e N8N_WEBHOOK_URL=http://n8n:5678/ \
  -e DIRECTUS_WEBHOOK_SECRET="$SYNC_SECRET" \
  -e ONIX_SYNC_URL=http://onix-sync:3000 \
  -e ONIX_SYNC_SECRET="$SYNC_SECRET" \
  "$N8N_IMAGE" start >/dev/null
wait_for_http http://n8n:5678/healthz n8n 180 libreria-onix-e2e-n8n
wait_for_n8n_webhook 120

log "Instalar Event Hook Directus → webhook n8n"
docker run --rm --network "$NETWORK" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_EMAIL="$DIRECTUS_EMAIL" \
  -e DIRECTUS_PASSWORD="$DIRECTUS_PASSWORD" \
  "$TOOLS_IMAGE" npm run provision:n8n-webhook

log "Rechazar un webhook que no esté firmado por Directus"
docker run --rm --network "$NETWORK" \
  -e N8N_WEBHOOK_URL="http://n8n:5678/webhook/$N8N_WEBHOOK_PATH" \
  "$TOOLS_IMAGE" node -e '
    const response = await fetch(process.env.N8N_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event: "items.update", collection: "books", payload: {} })
    });
    if (response.status === 404) throw new Error("El webhook n8n todavía no estaba registrado.");
    if (response.ok) throw new Error("n8n aceptó un webhook Directus sin firma.");
    console.log(JSON.stringify({ ok: true, unauthorizedStatus: response.status }));
  '

UNAUTHORIZED_EXECUTION="$(latest_n8n_execution)"
UNAUTHORIZED_EXECUTION_ID="$(execution_field "$UNAUTHORIZED_EXECUTION" id)"
UNAUTHORIZED_EXECUTION_ID="${UNAUTHORIZED_EXECUTION_ID:-0}"

log "Primera ejecución por webhook: Directus → n8n → Akeneo"
docker run --rm --network "$NETWORK" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_EMAIL="$DIRECTUS_EMAIL" \
  -e DIRECTUS_PASSWORD="$DIRECTUS_PASSWORD" \
  "$TOOLS_IMAGE" node integration-tests/trigger-directus-webhook.mjs
FIRST_EXECUTION_ID="$(wait_for_n8n_success_after \
  "$UNAUTHORIZED_EXECUTION_ID" "$RUNTIME_DIR/n8n-first.log")"
wait_for_sync_idle 180
docker run --rm --network "$NETWORK" "${akeneo_env[@]}" \
  -e AKENEO_WAIT_TIMEOUT_MS=240000 \
  "$TOOLS_IMAGE" node integration-tests/wait-akeneo-products.mjs

log "Completar el producto en Akeneo"
docker run --rm --network "$NETWORK" "${akeneo_env[@]}" \
  "$TOOLS_IMAGE" node integration-tests/complete-akeneo.mjs

log "Segunda ejecución por webhook: preservar autoridad comercial de Akeneo"
docker run --rm --network "$NETWORK" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_EMAIL="$DIRECTUS_EMAIL" \
  -e DIRECTUS_PASSWORD="$DIRECTUS_PASSWORD" \
  "$TOOLS_IMAGE" node integration-tests/trigger-directus-webhook.mjs
wait_for_n8n_success_after \
  "$FIRST_EXECUTION_ID" "$RUNTIME_DIR/n8n-second.log" >/dev/null
wait_for_sync_idle 180

# n8n y onix-sync ya demostraron las dos pasadas del webhook. Se detienen
# antes de arrancar Medusa para reservar memoria a sus migraciones locales.
docker stop libreria-onix-e2e-n8n libreria-onix-e2e-onix-sync >/dev/null

log "Medusa real e inventario"
docker run -d --name libreria-onix-e2e-medusa-db --network "$NETWORK" \
  --network-alias medusa-db \
  --health-cmd='pg_isready -U medusa -d medusa' --health-interval=2s --health-retries=40 \
  -v libreria-onix-e2e-medusa-db-data:/var/lib/postgresql/data \
  -e POSTGRES_DB=medusa -e POSTGRES_USER=medusa -e POSTGRES_PASSWORD=medusa \
  postgres:16-alpine >/dev/null

docker run -d --name libreria-onix-e2e-medusa-redis --network "$NETWORK" \
  --network-alias medusa-redis \
  --health-cmd='redis-cli ping' --health-interval=2s --health-retries=30 \
  -v libreria-onix-e2e-medusa-redis-data:/data \
  redis:7.4-alpine >/dev/null

docker run -d --name libreria-onix-e2e-medusa --network "$NETWORK" \
  --network-alias medusa \
  -e NODE_ENV=production \
  -e MEDUSA_DISABLE_TELEMETRY=true \
  -e MEDUSA_LOCAL_QEMU_MIGRATION=1 \
  -e PORT=9000 \
  -e DATABASE_URL='postgresql://medusa:medusa@medusa-db:5432/medusa?sslmode=disable' \
  -e REDIS_URL=redis://medusa-redis:6379 \
  -e STORE_CORS=http://localhost:8000 \
  -e ADMIN_CORS=http://localhost:9000 \
  -e AUTH_CORS=http://localhost:9000 \
  -e JWT_SECRET=onix-local-medusa-jwt \
  -e COOKIE_SECRET=onix-local-medusa-cookie \
  -e AKENEO_BASE_URL=http://akeneo:8080 \
  -e AKENEO_CLIENT_ID="$AKENEO_CLIENT_ID" \
  -e AKENEO_CLIENT_SECRET="$AKENEO_CLIENT_SECRET" \
  -e AKENEO_USERNAME=admin \
  -e AKENEO_PASSWORD="$AKENEO_PASSWORD" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e DIRECTUS_PUBLIC_URL=http://directus:8055 \
  -e DIRECTUS_TOKEN="$DIRECTUS_TOKEN" \
  -e EUR_COP_RATE=3800 \
  "$MEDUSA_IMAGE" >/dev/null
wait_for_http http://medusa:9000/health Medusa 180 libreria-onix-e2e-medusa

docker exec libreria-onix-e2e-medusa \
  npx medusa exec src/migration-scripts/initial-data-seed.js
docker exec libreria-onix-e2e-medusa \
  npx medusa user -e "$MEDUSA_ADMIN_EMAIL" -p "$MEDUSA_ADMIN_PASSWORD"

log "Crear inventario con la API Admin nativa de Medusa"
docker run --rm --network "$NETWORK" \
  -v "$RUNTIME_DIR:/runtime" \
  -e MEDUSA_BASE_URL=http://medusa:9000 \
  -e MEDUSA_ADMIN_EMAIL="$MEDUSA_ADMIN_EMAIL" \
  -e MEDUSA_ADMIN_PASSWORD="$MEDUSA_ADMIN_PASSWORD" \
  -e INVENTORY_REPORT_PATH=/runtime/inventory.json \
  "$TOOLS_IMAGE" node integration-tests/seed-medusa-inventory.mjs

log "Reconciliación idempotente y casos frontera de inventario"
docker run --rm --network "$NETWORK" \
  -v "$RUNTIME_DIR:/runtime" \
  -e MEDUSA_BASE_URL=http://medusa:9000 \
  -e MEDUSA_ADMIN_EMAIL="$MEDUSA_ADMIN_EMAIL" \
  -e MEDUSA_ADMIN_PASSWORD="$MEDUSA_ADMIN_PASSWORD" \
  -e BOUNDARY_REPORT_PATH=/runtime/medusa-boundaries.json \
  "$TOOLS_IMAGE" node integration-tests/exercise-medusa-boundaries.mjs

MEDUSA_PUBLISHABLE_KEY="$(docker exec libreria-onix-e2e-medusa-db \
  psql -U medusa -d medusa -X -A -t -c \
  "SELECT token FROM api_key WHERE type = 'publishable' AND revoked_at IS NULL LIMIT 1;")"
if [ -z "$MEDUSA_PUBLISHABLE_KEY" ]; then
  echo "Medusa no creó la clave publicable del storefront." >&2
  exit 1
fi

log "Verificación de datos antes de las compilaciones de frontend"
docker run --rm --network "$NETWORK" \
  -v "$RUNTIME_DIR:/runtime" \
  -e DIRECTUS_DATABASE_URL=postgresql://directus:directus@directus-db:5432/directus \
  "${akeneo_env[@]}" \
  -e DIRECTUS_URL=http://directus:8055 \
  -e MEDUSA_DATABASE_URL=postgresql://medusa:medusa@medusa-db:5432/medusa \
  -e MEDUSA_BASE_URL=http://medusa:9000 \
  -e MEDUSA_PUBLISHABLE_KEY="$MEDUSA_PUBLISHABLE_KEY" \
  -e SEED_REPORT_PATH=/runtime/directus-seed.json \
  -e BOUNDARY_REPORT_PATH=/runtime/medusa-boundaries.json \
  -e REPORT_PATH=/runtime/report.json \
  "$TOOLS_IMAGE" node integration-tests/verify-state.mjs

# Las comprobaciones de datos ya terminaron. Liberar los servicios que el
# storefront/Playwright no necesitan evita que sus compilaciones desplacen a
# Medusa en motores Docker locales con 4 GiB.
docker stop \
  libreria-onix-e2e-akeneo \
  libreria-onix-e2e-elasticsearch \
  libreria-onix-e2e-mysql >/dev/null

log "Storefront real y fixture publicado de contrato"
docker build -f "$ROOT_DIR/integration-tests/docker/storefront.Dockerfile" \
  --build-arg NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
  --build-arg NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY="$MEDUSA_PUBLISHABLE_KEY" \
  --build-arg NEXT_PUBLIC_BASE_URL=http://storefront:8000 \
  -t "$STOREFRONT_IMAGE" "$ROOT_DIR"
docker build -f "$ROOT_DIR/integration-tests/docker/playwright.Dockerfile" \
  -t "$PLAYWRIGHT_IMAGE" "$ROOT_DIR"

docker run -d --name libreria-onix-e2e-storefront --network "$NETWORK" \
  --network-alias storefront \
  -e NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
  -e NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY="$MEDUSA_PUBLISHABLE_KEY" \
  -e NEXT_PUBLIC_BASE_URL=http://storefront:8000 \
  -e NEXT_PUBLIC_DEFAULT_REGION=co \
  "$STOREFRONT_IMAGE" >/dev/null
wait_for_http http://storefront:8000/co Storefront 120 libreria-onix-e2e-storefront

docker network create "$CONTRACT_NETWORK" >/dev/null
docker network connect --alias directus "$CONTRACT_NETWORK" libreria-onix-e2e-directus
docker run -d --name libreria-onix-e2e-contract-api --network "$CONTRACT_NETWORK" \
  --network-alias medusa \
  -v "$RUNTIME_DIR:/runtime:ro" \
  -e SEED_REPORT_PATH=/runtime/directus-seed.json \
  -e PORT=9000 \
  "$TOOLS_IMAGE" node integration-tests/storefront-contract-api.mjs >/dev/null
wait_for_http http://medusa:9000/health "API de contrato" 30 libreria-onix-e2e-contract-api "$CONTRACT_NETWORK"

docker run -d --name libreria-onix-e2e-storefront-contract --network "$CONTRACT_NETWORK" \
  --network-alias storefront-contract \
  -e NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://medusa:9000 \
  -e NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY="$MEDUSA_PUBLISHABLE_KEY" \
  -e NEXT_PUBLIC_BASE_URL=http://storefront-contract:8000 \
  -e NEXT_PUBLIC_DEFAULT_REGION=co \
  "$STOREFRONT_IMAGE" >/dev/null
wait_for_http http://storefront-contract:8000/co "Storefront de contrato" 120 \
  libreria-onix-e2e-storefront-contract "$CONTRACT_NETWORK"

log "Playwright: región, precios COP y metadatos visuales públicos"
docker create --name libreria-onix-e2e-playwright --network "$NETWORK" \
  -v "$RUNTIME_DIR:/runtime" \
  -e STOREFRONT_URL=http://storefront:8000 \
  -e STOREFRONT_CONTRACT_URL=http://storefront-contract:8000 \
  -e PLAYWRIGHT_ARTIFACT_DIR=/runtime \
  "$PLAYWRIGHT_IMAGE" >/dev/null
docker network connect "$CONTRACT_NETWORK" libreria-onix-e2e-playwright
docker start -a libreria-onix-e2e-playwright

echo
echo "✓ Prueba completa: Directus → n8n → Akeneo → inventario/Medusa real funciona."
echo "  Informe: $RUNTIME_DIR/report.json"

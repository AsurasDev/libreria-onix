#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
TEST_DIR="$ROOT_DIR/test/integracion/production"
ENV_FILE="$TEST_DIR/.env"
ARTIFACT_ROOT="$ROOT_DIR/.production-integration"
RETENTION_FILE="$ARTIFACT_ROOT/last-retained-run.json"
RETAIN_LAST_RUN="${RETAIN_LAST_RUN:-1}"
RESUME_RETAINED_RUN="${RESUME_RETAINED_RUN:-0}"
RUN_ID="${RUN_ID:-PW-RWY-$(date -u +%Y%m%d%H%M%S)}"

[[ "$RUN_ID" =~ ^PW-RWY-[A-Za-z0-9-]+$ ]] || {
  echo "RUN_ID no válido: $RUN_ID" >&2
  exit 1
}
case "$RETAIN_LAST_RUN" in
  0|1) ;;
  *) echo "RETAIN_LAST_RUN debe ser 0 o 1." >&2; exit 1 ;;
esac
case "$RESUME_RETAINED_RUN" in
  0|1) ;;
  *) echo "RESUME_RETAINED_RUN debe ser 0 o 1." >&2; exit 1 ;;
esac
export RUN_ID

[ -f "$ENV_FILE" ] || {
  echo "Falta $ENV_FILE. Créalo a partir de .env.example." >&2
  exit 1
}

cd "$TEST_DIR"
npm install --ignore-scripts
node --env-file="$ENV_FILE" scripts/preflight-production.mjs
if [ "$RESUME_RETAINED_RUN" -eq 1 ]; then
  resume_backup_id="${RUN_ID}-RESUME-$(date -u +%Y%m%d%H%M%S)"
  RUN_ID="$resume_backup_id" node --env-file="$ENV_FILE" scripts/backup-production.mjs
else
  node --env-file="$ENV_FILE" scripts/backup-production.mjs
fi
node --env-file="$ENV_FILE" scripts/provision-directus-n8n-webhook.mjs
node --env-file="$ENV_FILE" scripts/ensure-akeneo-commercial-field.mjs

account_provisioned=0
remove_technical_account() {
  local status="$?"
  trap - EXIT INT TERM
  if [ "$account_provisioned" -eq 1 ]; then
    if ! ./scripts/deprovision-directus-e2e.sh "$ENV_FILE"; then
      echo "No se pudo retirar la cuenta técnica Directus." >&2
      status=1
    fi
  fi
  exit "$status"
}
trap remove_technical_account EXIT INT TERM

./scripts/provision-directus-medusa-reader.sh "$ENV_FILE"
./scripts/provision-medusa-e2e.sh "$ENV_FILE"
account_provisioned=1
./scripts/provision-directus-e2e.sh "$ENV_FILE"

# La limpieza usa la cuenta técnica Directus, por eso se ejecuta después de
# aprovisionarla y antes de que Playwright cree los cinco libros nuevos.
previous_run_id="$(node scripts/retention-state.mjs read "$RETENTION_FILE")"
if [ "$RESUME_RETAINED_RUN" -eq 1 ]; then
  [ "$previous_run_id" = "$RUN_ID" ] || {
    echo "No se puede reanudar $RUN_ID: el lote retenido es ${previous_run_id:-ninguno}." >&2
    exit 1
  }
  previous_manifest="$ARTIFACT_ROOT/$RUN_ID/manifest.json"
  [ -f "$previous_manifest" ] || {
    echo "No se puede reanudar $RUN_ID: falta su manifest." >&2
    exit 1
  }
  echo "Reanudando ejecución retenida: $RUN_ID"
elif [ -n "$previous_run_id" ]; then
  previous_manifest="$ARTIFACT_ROOT/$previous_run_id/manifest.json"
  [ -f "$previous_manifest" ] || {
    echo "El puntero retenido $previous_run_id no tiene manifest; se detiene para no dejar datos huérfanos." >&2
    exit 1
  }
  echo "Limpiando ejecución anterior retenida: $previous_run_id"
  node --env-file="$ENV_FILE" scripts/cleanup.mjs "$previous_manifest"
  node scripts/retention-state.mjs clear "$RETENTION_FILE"
fi

# Se registra antes de Playwright: si la prueba falla parcialmente, la siguiente
# ejecución también podrá limpiar de forma segura los ISBN de su manifiesto.
if [ "$RESUME_RETAINED_RUN" -eq 0 ]; then
  node scripts/retention-state.mjs set "$RETENTION_FILE" "$RUN_ID"
fi

npm run test:playwright

if [ "$RETAIN_LAST_RUN" -eq 0 ]; then
  current_manifest="$ARTIFACT_ROOT/$RUN_ID/manifest.json"
  node --env-file="$ENV_FILE" scripts/cleanup.mjs "$current_manifest"
  node scripts/retention-state.mjs clear "$RETENTION_FILE"
else
  echo "Ejecución retenida para inspección: $RUN_ID"
  echo "Se limpiará automáticamente al iniciar la próxima ejecución."
fi

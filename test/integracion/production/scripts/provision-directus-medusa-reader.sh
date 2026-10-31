#!/usr/bin/env bash
set -Eeuo pipefail

ENV_FILE="${1:-.env}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

PROJECT="${RAILWAY_PROJECT:?Falta RAILWAY_PROJECT}"
ENVIRONMENT="${RAILWAY_ENVIRONMENT:-production}"
DATABASE_SERVICE="${RAILWAY_DIRECTUS_DATABASE_SERVICE:?Falta RAILWAY_DIRECTUS_DATABASE_SERVICE}"
MEDUSA_SERVICE="${RAILWAY_MEDUSA_SERVICE:?Falta RAILWAY_MEDUSA_SERVICE}"
SESSION_ID="${RAILWAY_AGENT_SESSION:?Falta RAILWAY_AGENT_SESSION}"
DIRECTUS_MEDUSA_TOKEN="${DIRECTUS_MEDUSA_TOKEN:?Falta DIRECTUS_MEDUSA_TOKEN}"

PROJECT_ID="$(
  RAILWAY_CALLER=skill:use-railway@1.2.1 \
  RAILWAY_AGENT_SESSION="$SESSION_ID" \
  railway list --json | node -e '
    let input = "";
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => {
      const project = JSON.parse(input).find((item) => item.name === process.argv[1]);
      if (!project) process.exit(2);
      process.stdout.write(project.id);
    });
  ' "$PROJECT"
)"

{
  printf '%s\n' "$DIRECTUS_MEDUSA_TOKEN"
  sed -n '1,$p' "$SCRIPT_DIR/directus-medusa-reader.sql"
} | RAILWAY_CALLER=skill:use-railway@1.2.1 \
    RAILWAY_AGENT_SESSION="$SESSION_ID" \
    railway ssh -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$DATABASE_SERVICE" \
      sh -lc '
        IFS= read -r DIRECTUS_MEDUSA_TOKEN
        export DIRECTUS_MEDUSA_TOKEN
        exec psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1
      '

printf '%s' "$DIRECTUS_MEDUSA_TOKEN" | \
  RAILWAY_CALLER=skill:use-railway@1.2.1 \
  RAILWAY_AGENT_SESSION="$SESSION_ID" \
  railway variable set DIRECTUS_TOKEN --stdin --skip-deploys --json \
    -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$MEDUSA_SERVICE" >/dev/null

echo "Lector Directus → Medusa aprovisionado con permisos de solo lectura."

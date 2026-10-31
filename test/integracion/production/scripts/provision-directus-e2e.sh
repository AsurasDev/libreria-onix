#!/usr/bin/env bash
set -Eeuo pipefail

ENV_FILE="${1:-.env}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROLE_ID="5a271b1e-2ee7-4c63-9f5b-0c521b9f6101"

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

PROJECT="${RAILWAY_PROJECT:?Falta RAILWAY_PROJECT}"
ENVIRONMENT="${RAILWAY_ENVIRONMENT:-production}"
DIRECTUS_SERVICE="${RAILWAY_DIRECTUS_SERVICE:?Falta RAILWAY_DIRECTUS_SERVICE}"
DATABASE_SERVICE="${RAILWAY_DIRECTUS_DATABASE_SERVICE:?Falta RAILWAY_DIRECTUS_DATABASE_SERVICE}"
REDIS_SERVICE="${RAILWAY_DIRECTUS_REDIS_SERVICE:?Falta RAILWAY_DIRECTUS_REDIS_SERVICE}"
SESSION_ID="${RAILWAY_AGENT_SESSION:?Falta RAILWAY_AGENT_SESSION}"

PROJECT_ID="$(
  RAILWAY_CALLER=skill:use-railway@1.2.1 \
  RAILWAY_AGENT_SESSION="$SESSION_ID" \
  railway list --json | node -e '
    let input = "";
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => {
      const match = JSON.parse(input).find((item) => item.name === process.argv[1]);
      if (!match) process.exit(2);
      process.stdout.write(match.id);
    });
  ' "$PROJECT"
)"

case "$DIRECTUS_EMAIL" in
  onix-e2e-*@example.com) ;;
  *) echo "DIRECTUS_EMAIL debe ser una cuenta técnica onix-e2e-*@example.com" >&2; exit 1 ;;
esac

RAILWAY_CALLER=skill:use-railway@1.2.1 \
RAILWAY_AGENT_SESSION="$SESSION_ID" \
railway ssh -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$DATABASE_SERVICE" \
  sh -lc 'psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1' \
  < "$SCRIPT_DIR/directus-e2e-policy.sql"

set_password() {
  local action="$1"
  printf '%s\n' "$DIRECTUS_PASSWORD" | \
    RAILWAY_CALLER=skill:use-railway@1.2.1 \
    RAILWAY_AGENT_SESSION="$SESSION_ID" \
    railway ssh -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$DIRECTUS_SERVICE" \
      sh -lc '
        IFS= read -r e2e_password
        if [ "$1" = "create" ]; then
          exec npx directus users create --email "$2" --password "$e2e_password" --role "$3"
        fi
        exec npx directus users passwd --email "$2" --password "$e2e_password"
      ' sh "$action" "$DIRECTUS_EMAIL" "$ROLE_ID"
}

if ! set_password passwd; then
  set_password create
fi

RAILWAY_CALLER=skill:use-railway@1.2.1 \
RAILWAY_AGENT_SESSION="$SESSION_ID" \
railway ssh -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$DATABASE_SERVICE" \
  sh -lc 'psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v e2e_email="$1" -v role_id="$2"' \
  sh "$DIRECTUS_EMAIL" "$ROLE_ID" \
  < "$SCRIPT_DIR/directus-e2e-user.sql"

RAILWAY_CALLER=skill:use-railway@1.2.1 \
RAILWAY_AGENT_SESSION="$SESSION_ID" \
railway ssh -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$REDIS_SERVICE" \
  sh -lc 'redis-cli -a "$REDIS_PASSWORD" --no-auth-warning EVAL "local c='\''0'\''; local n=0; repeat local r=redis.call('\''SCAN'\'',c,'\''MATCH'\'','\''permissions:*'\'','\''COUNT'\'',100); c=r[1]; for _,k in ipairs(r[2]) do n=n+redis.call('\''DEL'\'',k) end until c=='\''0'\''; return n" 0' \
  >/dev/null

node --env-file="$ENV_FILE" "$SCRIPT_DIR/check-directus-login.mjs"

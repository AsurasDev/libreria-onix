#!/usr/bin/env bash
set -Eeuo pipefail

ENV_FILE="${1:-.env}"

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

PROJECT="${RAILWAY_PROJECT:?Falta RAILWAY_PROJECT}"
ENVIRONMENT="${RAILWAY_ENVIRONMENT:-production}"
MEDUSA_SERVICE="${RAILWAY_MEDUSA_SERVICE:?Falta RAILWAY_MEDUSA_SERVICE}"
SESSION_ID="${RAILWAY_AGENT_SESSION:?Falta RAILWAY_AGENT_SESSION}"
: "${MEDUSA_BACKEND_URL:?Falta MEDUSA_BACKEND_URL}"
: "${MEDUSA_ADMIN_EMAIL:?Falta MEDUSA_ADMIN_EMAIL}"
: "${MEDUSA_ADMIN_PASSWORD:?Falta MEDUSA_ADMIN_PASSWORD}"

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

check_login() {
  node --input-type=module -e '
    const response = await fetch(`${process.env.MEDUSA_BACKEND_URL}/auth/user/emailpass`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: process.env.MEDUSA_ADMIN_EMAIL,
        password: process.env.MEDUSA_ADMIN_PASSWORD
      })
    });
    if (!response.ok) process.exit(1);
    const body = await response.json();
    if (!body.token) process.exit(1);
  '
}

if check_login; then
  echo "Cuenta técnica Medusa verificada."
  exit 0
fi

printf '%s\n' "$MEDUSA_ADMIN_PASSWORD" | \
  RAILWAY_CALLER=skill:use-railway@1.2.1 \
  RAILWAY_AGENT_SESSION="$SESSION_ID" \
  railway ssh -p "$PROJECT_ID" -e "$ENVIRONMENT" -s "$MEDUSA_SERVICE" \
    sh -lc '
      IFS= read -r medusa_password
      exec npx medusa user -e "$1" -p "$medusa_password"
    ' sh "$MEDUSA_ADMIN_EMAIL" >/dev/null

check_login
echo "Cuenta técnica Medusa aprovisionada y autenticación verificada."

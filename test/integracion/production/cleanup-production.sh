#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
TEST_DIR="$ROOT_DIR/test/integracion/production"
ENV_FILE="$TEST_DIR/.env"

: "${MANIFEST_PATH:?Define MANIFEST_PATH con el manifest.json que se va a limpiar.}"
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE" >&2; exit 1; }

cd "$TEST_DIR"
node --env-file="$ENV_FILE" scripts/cleanup.mjs "$MANIFEST_PATH"

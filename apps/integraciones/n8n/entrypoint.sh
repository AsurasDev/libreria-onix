#!/bin/sh
set -e

FOLDER="${N8N_USER_FOLDER:-/home/node/.n8n}"
mkdir -p "$FOLDER"
chown -R node:node "$FOLDER"

# La imagen base puede pasar "n8n" como CMD; Railway puede no pasar nada.
[ "$1" = "n8n" ] && shift
[ "$#" -eq 0 ] && set -- start

run_as_node() {
  if command -v su-exec >/dev/null 2>&1; then
    su-exec node "$@"
  elif command -v gosu >/dev/null 2>&1; then
    gosu node "$@"
  else
    su node -s /bin/sh -c 'exec "$@"' sh "$@"
  fi
}

# El volumen de n8n sobrevive a los despliegues. Desactiva el flujo retirado
# antes de abrir el puerto para que nunca vuelva a escribir directamente en
# Medusa durante un reinicio o una recuperación de Railway.
if [ "${N8N_SAFE_START:-false}" = "true" ]; then
  run_as_node node /usr/local/bin/n8n-safe-start.mjs
fi

if command -v su-exec >/dev/null 2>&1; then
  exec su-exec node n8n "$@"
elif command -v gosu >/dev/null 2>&1; then
  exec gosu node n8n "$@"
else
  # BusyBox trae `setpriv` sin --reuid, así que se descarta a propósito.
  exec su node -s /bin/sh -c "n8n $*"
fi

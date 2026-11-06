#!/bin/zsh
cd "${0:A:h}"
docker compose up -d
if [[ -f .commerce.env ]] && docker network inspect libreria-onix-e2e-network >/dev/null 2>&1; then
  docker compose -f compose.yaml -f compose.commerce.yaml up -d --no-deps commerce-bridge
fi
echo 'ERPNext: http://127.0.0.1:8088/desk/libreria-demo'

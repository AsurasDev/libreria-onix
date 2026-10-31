#!/usr/bin/env sh
set -eu

containers="
libreria-onix-e2e-n8n
libreria-onix-e2e-playwright
libreria-onix-e2e-playwright-timeout
libreria-onix-e2e-storefront-contract
libreria-onix-e2e-contract-api
libreria-onix-e2e-storefront
libreria-onix-e2e-medusa
libreria-onix-e2e-medusa-before-directus-query-fix
libreria-onix-e2e-medusa-before-race-fix
libreria-onix-e2e-medusa-wrong-oauth
libreria-onix-e2e-medusa-redis
libreria-onix-e2e-medusa-db
libreria-onix-e2e-onix-sync
libreria-onix-e2e-akeneo
libreria-onix-e2e-elasticsearch
libreria-onix-e2e-elasticsearch-crashed
libreria-onix-e2e-elasticsearch-java-tool-ignored
libreria-onix-e2e-mysql
libreria-onix-e2e-directus
libreria-onix-e2e-minio
libreria-onix-e2e-directus-db
"

for container in $containers; do
  docker rm -f "$container" >/dev/null 2>&1 || true
done

volumes="
libreria-onix-e2e-n8n-data
libreria-onix-e2e-medusa-redis-data
libreria-onix-e2e-medusa-db-data
libreria-onix-e2e-elasticsearch-data
libreria-onix-e2e-mysql-data
libreria-onix-e2e-minio-data
libreria-onix-e2e-directus-db-data
"

for volume in $volumes; do
  docker volume rm "$volume" >/dev/null 2>&1 || true
done
docker network rm libreria-onix-e2e-network >/dev/null 2>&1 || true
docker network rm libreria-onix-e2e-contract-network >/dev/null 2>&1 || true

echo "Recursos locales de libreria-onix-e2e eliminados."

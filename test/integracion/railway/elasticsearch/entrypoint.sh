#!/bin/bash
set -euo pipefail

data_path="${RAILWAY_VOLUME_MOUNT_PATH:-/usr/share/elasticsearch/data}"
mkdir -p "$data_path"
chown -R 1000:0 "$data_path"

exec setpriv --reuid=1000 --regid=0 --init-groups -- \
  /usr/local/bin/docker-entrypoint.sh "$@"

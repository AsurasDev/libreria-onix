#!/bin/sh
set -eu

: "${MINIO_ROOT_USER:?Falta MINIO_ROOT_USER}"
: "${MINIO_ROOT_PASSWORD:?Falta MINIO_ROOT_PASSWORD}"
: "${MINIO_BUCKET:?Falta MINIO_BUCKET}"

minio server /data --console-address :9001 &
minio_pid=$!

stop_minio() {
  kill -TERM "$minio_pid" 2>/dev/null || true
  wait "$minio_pid" 2>/dev/null || true
}
trap stop_minio INT TERM

until mc alias set local http://127.0.0.1:9000 \
  "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; do
  if ! kill -0 "$minio_pid" 2>/dev/null; then
    wait "$minio_pid"
    exit 1
  fi
  sleep 1
done

mc mb --ignore-existing "local/$MINIO_BUCKET" >/dev/null
mc anonymous set none "local/$MINIO_BUCKET" >/dev/null
wait "$minio_pid"


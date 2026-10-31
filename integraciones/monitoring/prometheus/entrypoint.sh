#!/bin/sh
set -eu
chown -R nobody:nobody /prometheus
exec su -s /bin/sh nobody -c 'exec /bin/prometheus --config.file=/etc/prometheus/prometheus.yml --storage.tsdb.path=/prometheus --storage.tsdb.retention.time=15d --storage.tsdb.retention.size=2GB --web.listen-address=[::]:9090'

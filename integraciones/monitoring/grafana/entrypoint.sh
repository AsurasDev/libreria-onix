#!/bin/sh
set -eu
chown -R grafana:root /var/lib/grafana
exec su -s /bin/sh grafana -c 'exec /run.sh'

#!/bin/sh
set -eu
chown -R nobody:nobody /alertmanager
exec su -s /bin/sh nobody -c 'exec /bin/alertmanager --config.file=/etc/alertmanager/alertmanager.yml --storage.path=/alertmanager --web.listen-address=[::]:9093 --cluster.listen-address='

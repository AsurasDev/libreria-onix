#!/bin/bash
# Docker honors the base image's sites/logs VOLUME declarations: these paths
# are mounts, so the Railway entrypoint cannot replace them with symlinks.
set -euo pipefail
[[ "$DB_HOST" == erp-db && "$ERP_COMPANY" == 'Pruebas Integracion Libreria' ]] || exit 2
cd /home/frappe/frappe-bench
mkdir -p sites logs
cp /opt/sites-initial/apps.txt sites/apps.txt
rm -rf sites/assets
cp -a /home/frappe/frappe-bench/assets sites/assets
chown -R frappe:frappe sites logs
runuser -u frappe -- env/bin/python /opt/libreria/production_config.py
if [[ ! -f sites/frontend/site_config.json ]]; then
  runuser -u frappe -- bench new-site frontend --db-host "$DB_HOST" --db-port 3306 --db-root-password "$DB_ROOT_PASSWORD" --mariadb-user-host-login-scope '%' --admin-password "$ERP_ADMIN_PASSWORD" --install-app erpnext --set-default
fi
runuser -u frappe -- bench --site frontend migrate
runuser -u frappe -- env/bin/python /opt/libreria/production_init.py
runuser -u frappe -- env/bin/python /opt/libreria/setup_commerce.py
runuser -u frappe -- env/bin/python /opt/libreria/setup_fx.py
runuser -u frappe -- bench --site frontend install-app bookstore_imports
runuser -u frappe -- bench --site frontend execute bookstore_imports.setup.install
runuser -u frappe -- bench --site frontend enable-scheduler
supervisor_config=/etc/bookstore-supervisord.conf
if [[ -n "${ERP_INVENTORY_RELAY_STORES:-}" ]]; then
    # Expose only the native commerce worker's sanitized log to the QA runner.
    sed '/^\[program:commerce\]/,$ s#stdout_logfile=/dev/fd/1#stdout_logfile=/home/frappe/frappe-bench/logs/commerce-relay.log#' \
        "$supervisor_config" > logs/quality-supervisord.conf
    supervisor_config=logs/quality-supervisord.conf
fi
exec env/bin/supervisord -c "$supervisor_config"

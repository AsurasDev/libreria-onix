#!/bin/bash
set -euo pipefail
cd /home/frappe/frappe-bench
mkdir -p /data/sites /data/logs
# Assets belong to this image; preserve only tenant data across deployments.
cp /opt/sites-initial/apps.txt /data/sites/apps.txt
rm -rf /data/sites/assets
cp -a /home/frappe/frappe-bench/assets /data/sites/assets
rm -rf sites logs
ln -s /data/sites sites
ln -s /data/logs logs
chown -R frappe:frappe /data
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
exec env/bin/supervisord -c /etc/bookstore-supervisord.conf

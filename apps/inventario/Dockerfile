FROM frappe/erpnext:v16.36.1
USER root
RUN /home/frappe/frappe-bench/env/bin/pip install --no-cache-dir supervisor==4.3.0
COPY scripts /opt/libreria
COPY bookstore_imports /home/frappe/frappe-bench/apps/bookstore_imports
RUN /home/frappe/frappe-bench/env/bin/pip install --no-cache-dir -e /home/frappe/frappe-bench/apps/bookstore_imports && chown -R frappe:frappe /home/frappe/frappe-bench/apps/bookstore_imports
COPY entrypoint.sh /usr/local/bin/bookstore-entrypoint
COPY supervisord.conf /etc/bookstore-supervisord.conf
RUN chmod +x /usr/local/bin/bookstore-entrypoint && cp -a /home/frappe/frappe-bench/sites /opt/sites-initial
RUN printf '\nbookstore_imports\n' >> /opt/sites-initial/apps.txt
ENV COMMERCE_SEED_LOCAL=0 BACKEND=127.0.0.1:8000 SOCKETIO=127.0.0.1:9000 NGINX_LISTEN_PORT=8080 FRAPPE_SITE_NAME_HEADER=frontend
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/bookstore-entrypoint"]

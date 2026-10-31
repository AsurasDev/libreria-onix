FROM prom/alertmanager:v0.28.1
COPY alertmanager/alertmanager.yml /etc/alertmanager/alertmanager.yml
CMD ["--config.file=/etc/alertmanager/alertmanager.yml", "--storage.path=/alertmanager", "--web.listen-address=[::]:9093", "--cluster.listen-address="]

USER root
COPY alertmanager/entrypoint.sh /entrypoint.sh
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
CMD []

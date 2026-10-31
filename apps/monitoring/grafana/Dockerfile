FROM grafana/grafana:12.2.1
COPY grafana/provisioning /etc/grafana/provisioning
COPY grafana/dashboards /opt/literaria-dashboards
ENV GF_PATHS_PROVISIONING=/etc/grafana/provisioning GF_USERS_ALLOW_SIGN_UP=false GF_AUTH_ANONYMOUS_ENABLED=false GF_ANALYTICS_REPORTING_ENABLED=false GF_ANALYTICS_CHECK_FOR_UPDATES=false
# Dashboards live outside the persistent volume so upgrades remain reproducible.
USER root
RUN sed -i 's|/var/lib/grafana/dashboards|/opt/literaria-dashboards|' /etc/grafana/provisioning/dashboards/default.yml
USER 472

USER root
COPY grafana/entrypoint.sh /entrypoint.sh
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
CMD []

FROM docker.io/n8nio/n8n:2.35.3@sha256:31375a4f730081a139bba2d379bf2efaa8e662cc9e131d12bb5e15859d4f0282

USER root
COPY apps/integraciones/n8n/entrypoint.sh /usr/local/bin/local-test-entrypoint.sh
RUN chmod +x /usr/local/bin/local-test-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/local-test-entrypoint.sh"]

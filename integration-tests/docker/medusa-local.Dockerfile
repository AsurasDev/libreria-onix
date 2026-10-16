ARG MEDUSA_BASE_IMAGE=libreria-onix-e2e-medusa-base:local
FROM ${MEDUSA_BASE_IMAGE}

COPY integration-tests/docker/patch-medusa-local-migrator.mjs /tmp/patch-medusa-local-migrator.mjs
RUN node /tmp/patch-medusa-local-migrator.mjs \
    && rm /tmp/patch-medusa-local-migrator.mjs

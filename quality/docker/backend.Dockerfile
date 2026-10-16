FROM libreria-quality-backend-base:local
COPY integration-tests/docker/patch-medusa-local-migrator.mjs /tmp/patch.mjs
RUN node /tmp/patch.mjs

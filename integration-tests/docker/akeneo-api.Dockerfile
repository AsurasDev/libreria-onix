FROM akeneo/pim-php-dev:8.3

USER root
WORKDIR /srv/pim

ENV APP_ENV=prod \
    APP_DEBUG=0 \
    COMPOSER_ALLOW_SUPERUSER=1 \
    COMPOSER_MEMORY_LIMIT=4G \
    PHP_CONF_MEMORY_LIMIT=2G \
    XDEBUG_MODE=off

COPY akeneo-pim/composer.json akeneo-pim/composer.lock ./
RUN composer install \
    --no-dev \
    --no-interaction \
    --no-progress \
    --prefer-dist \
    --optimize-autoloader

COPY akeneo-pim/ ./
COPY integration-tests/docker/akeneo-api-entrypoint.sh /usr/local/bin/akeneo-api-entrypoint
RUN chmod +x /usr/local/bin/akeneo-api-entrypoint \
    && mkdir -p /srv/pim/var \
    && chown -R www-data:www-data /srv/pim/var

EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/akeneo-api-entrypoint"]

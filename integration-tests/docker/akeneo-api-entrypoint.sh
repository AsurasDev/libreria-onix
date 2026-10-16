#!/bin/sh
set -eu

required_variables="APP_DATABASE_HOST APP_DATABASE_NAME APP_DATABASE_USER APP_DATABASE_PASSWORD APP_INDEX_HOSTS APP_SECRET AKENEO_PIM_URL AKENEO_ADMIN_PASSWORD"
for variable_name in $required_variables; do
    eval "variable_value=\${$variable_name:-}"
    if [ -z "$variable_value" ]; then
        echo "Falta la variable requerida: $variable_name" >&2
        exit 1
    fi
done

APP_DATABASE_PORT="${APP_DATABASE_PORT:-3306}"
AKENEO_ADMIN_USERNAME="${AKENEO_ADMIN_USERNAME:-admin}"
AKENEO_ADMIN_EMAIL="${AKENEO_ADMIN_EMAIL:-admin@example.com}"
AKENEO_DEPENDENCY_WAIT_ATTEMPTS="${AKENEO_DEPENDENCY_WAIT_ATTEMPTS:-300}"
export APP_DATABASE_PORT
export MYSQL_PWD="$APP_DATABASE_PASSWORD"

attempt=0
until mysqladmin ping \
    --host="$APP_DATABASE_HOST" \
    --port="$APP_DATABASE_PORT" \
    --user="$APP_DATABASE_USER" \
    --silent; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt "$AKENEO_DEPENDENCY_WAIT_ATTEMPTS" ] || {
        echo "MySQL no estuvo listo tras $AKENEO_DEPENDENCY_WAIT_ATTEMPTS intentos." >&2
        exit 1
    }
    sleep 2
done

elasticsearch_url="${APP_INDEX_HOSTS%%,*}"
case "$elasticsearch_url" in
    http://*|https://*) ;;
    *) elasticsearch_url="http://$elasticsearch_url" ;;
esac

attempt=0
until curl --fail --silent \
    "${elasticsearch_url%/}/_cluster/health?wait_for_status=yellow&timeout=5s" \
    >/dev/null; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt "$AKENEO_DEPENDENCY_WAIT_ATTEMPTS" ] || {
        echo "Elasticsearch no estuvo listo tras $AKENEO_DEPENDENCY_WAIT_ATTEMPTS intentos." >&2
        curl --silent --show-error "${elasticsearch_url%/}/_cluster/health" >&2 || true
        exit 1
    }
    sleep 2
done

configuration_tables="$(mysql \
    --host="$APP_DATABASE_HOST" \
    --port="$APP_DATABASE_PORT" \
    --user="$APP_DATABASE_USER" \
    --batch --skip-column-names \
    --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '${APP_DATABASE_NAME}' AND table_name = 'pim_configuration';")"

install_markers=0
if [ "$configuration_tables" != "0" ]; then
    install_markers="$(mysql \
        --host="$APP_DATABASE_HOST" \
        --port="$APP_DATABASE_PORT" \
        --user="$APP_DATABASE_USER" \
        --database="$APP_DATABASE_NAME" \
        --batch --skip-column-names \
        --execute="SELECT COUNT(*) FROM pim_configuration WHERE code = 'install_data';")"
fi

if [ "$install_markers" = "0" ]; then
    echo "Instalando la base y los índices de Akeneo..."
    su -s /bin/sh www-data -c \
        "APP_ENV=prod php bin/console pim:installer:check-requirements --no-interaction --env=prod"
    su -s /bin/sh www-data -c \
        "APP_ENV=prod php bin/console pim:installer:db --doNotDropDatabase --catalog vendor/akeneo/pim-community-dev/src/Akeneo/Platform/Bundle/InstallerBundle/Resources/fixtures/minimal --no-interaction --env=prod"

    existing_admin="$(mysql \
        --host="$APP_DATABASE_HOST" \
        --port="$APP_DATABASE_PORT" \
        --user="$APP_DATABASE_USER" \
        --database="$APP_DATABASE_NAME" \
        --batch --skip-column-names \
        --execute="SELECT COUNT(*) FROM oro_user WHERE username = '${AKENEO_ADMIN_USERNAME}';")"
    if [ "$existing_admin" = "0" ]; then
        su -s /bin/sh www-data -c \
            "APP_ENV=prod php bin/console pim:user:create '${AKENEO_ADMIN_USERNAME}' '${AKENEO_ADMIN_PASSWORD}' '${AKENEO_ADMIN_EMAIL}' Akeneo Admin en_US --admin --no-interaction --env=prod"
    fi
fi

mkdir -p /srv/pim/var/cache /srv/pim/var/logs
chown -R www-data:www-data /srv/pim/var
su -s /bin/sh www-data -c \
    "APP_ENV=prod php bin/console cache:warmup --no-debug --env=prod"

echo "Akeneo API disponible en el puerto 8080."
exec su -s /bin/sh www-data -c \
    "APP_ENV=prod php -d variables_order=EGPCS -S 0.0.0.0:8080 -t public public/index.php"

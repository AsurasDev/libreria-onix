#!/bin/sh
set -eu

case "${1:-incremental}" in
    incremental|initialize) mode="${1:-incremental}" ;;
    *) echo "Usage: akeneo-data-quality [incremental|initialize]" >&2; exit 2 ;;
esac
if [ "$#" -gt 1 ]; then
    echo "Usage: akeneo-data-quality [incremental|initialize]" >&2
    exit 2
fi

cd /srv/pim
if [ "$(id -u)" -eq 0 ]; then
    exec runuser -u www-data -- "$0" "$mode"
fi

# The scheduled service uses an already installed PIM and its existing indexes.
: "${APP_DATABASE_HOST:?}" "${APP_DATABASE_NAME:?}" "${APP_DATABASE_USER:?}" "${APP_DATABASE_PASSWORD:?}"
: "${APP_INDEX_HOSTS:?}" "${APP_SECRET:?}" "${AKENEO_PIM_URL:?}"
export APP_DATABASE_PORT="${APP_DATABASE_PORT:-3306}"

case "$mode" in
    initialize) preparation="initialize-products-evaluations" ;;
    incremental) preparation="prepare-evaluations" ;;
esac

timeout --kill-after=30s 45m php bin/console "pim:data-quality-insights:$preparation" --env=prod --no-interaction --no-ansi
exec timeout --kill-after=30s 45m php bin/console pim:data-quality-insights:evaluate-all-products --env=prod --no-interaction --no-ansi

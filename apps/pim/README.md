Akeneo PIM Community Standard Edition
=====================================

Welcome to Akeneo PIM.

This repository is used to create a new PIM project based on Akeneo PIM.

If you want to contribute to the Akeneo PIM (and we will be pleased if you do!), you can fork the repository https://github.com/akeneo/pim-community-dev and submit a pull request.

Installation instructions
-------------------------

### Development Installation with Docker

## Requirements
 - Docker 19+
 - docker-compose >= 1.24
 - make

## Creating a project and starting the PIM
The following steps will install Akeneo PIM in the current directory (must be empty) and launch it from there:

```bash
$ docker run -u www-data -v $(pwd):/srv/pim -w /srv/pim --rm akeneo/pim-php-dev:8.3 \
    php /usr/local/bin/composer create-project --prefer-dist \
    akeneo/pim-community-standard /srv/pim "v2026.3"
```
```
$ make

```

The PIM will be available on http://localhost:8080/, with `admin/admin` as default credentials.

To shutdown your PIM: `make down`

### Installation without Docker


```bash
$ php /usr/local/bin/composer create-project --prefer-dist akeneo/pim-community-standard /srv/pim "dev-master@dev"
```

You will need to change the `.env` file to configure the access to your MySQL and ES server.

Once done, you can run:

```
$ NO_DOCKER=true make
```

For more details, please follow https://docs.akeneo.com/master/install_pim

Upgrade instructions
--------------------

To upgrade Akeneo PIM to a newer version, please follow:
https://docs.akeneo.com/master/migrate_pim/index.html

Changelog
---------
You can check out the changelog files in https://github.com/akeneo/pim-community-dev.

Railway deployment
------------------

This fork contains a production-oriented, single-container runtime for Railway.
It builds the Akeneo 2026.3 backend and frontend, serves the application with
Nginx and PHP-FPM, and runs the Symfony Messenger worker under Supervisor.

The Railway project needs three services:

* this repository as the `akeneo` service, with a persistent volume mounted at
  `/srv/pim/var`;
* MySQL `8.0.34`, with a volume mounted at `/var/lib/mysql`;
* Elasticsearch `8.17.0`, with a volume mounted at
  `/usr/share/elasticsearch/data` and `node.store.allow_mmap=false`.

The application entrypoint waits for both dependencies and only runs the
destructive Akeneo installer when its completed-install marker is absent.
Subsequent deployments preserve the database and uploaded files.

Akeneo 2026.3's generic `pim:install` command defaults to a fixture path that
does not exist in the Standard distribution. The runtime therefore follows
the production target from Akeneo's own `std-build/Makefile` and passes the
packaged `minimal` catalog explicitly to `pim:installer:db`.

Railway mounts volumes as root. Elasticsearch must run with
`RAILWAY_RUN_UID=0` and a start command that fixes ownership before dropping
privileges again:

```bash
bash -lc 'chown -R elasticsearch:root /usr/share/elasticsearch/data && exec runuser -u elasticsearch -- /usr/local/bin/docker-entrypoint.sh eswrapper'
```

The runtime also disables PHP-FPM's `clear_env` setting. Without that change,
CLI installation commands see Railway's variables but web requests fall back
to the distribution's `.env` hosts (`mysql` and `elasticsearch`).

## Calificación programada en Railway

`railway-data-quality.ts` define el servicio **Akeneo Data Quality** en
`libreria-medusa`. Reutiliza la imagen de `apps/pim` y las variables de
conexión del servicio Akeneo. Railway lo inicia cada hora al minuto 10 y el
contenedor termina cuando se agotan las evaluaciones pendientes. La misma
imagen sigue sirviendo el PIM web mediante su arranque habitual.

La persona operadora puede activar el servicio después de fusionar y verificar
el despliegue de Akeneo desde `develop`. Desde la raíz del monorepo, prepara
el SDK de Railway en un directorio local y revisa el plan para el proyecto y
entorno elegidos. Usa el ID del proyecto `libreria-medusa` como
`AKENEO_RAILWAY_PROJECT_ID` y el ID del entorno como `AKENEO_RAILWAY_ENV_ID`.

```sh
mkdir -p .local-quality/akeneo-railway-iac
npm install railway@3.22.0 --prefix .local-quality/akeneo-railway-iac --no-save --no-package-lock
cp apps/pim/railway-data-quality.ts .local-quality/akeneo-railway-iac/
cd .local-quality/akeneo-railway-iac
railway config plan --file railway-data-quality.ts --project "$AKENEO_RAILWAY_PROJECT_ID" --environment "$AKENEO_RAILWAY_ENV_ID"
```

En la primera activación, el plan debe mostrar una creación y cero cambios o
eliminaciones. Inicializa una vez las evaluaciones del catálogo existente y
espera a que el comando termine antes de activar el horario.

```sh
railway ssh --project "$AKENEO_RAILWAY_PROJECT_ID" --environment "$AKENEO_RAILWAY_ENV_ID" --service Akeneo -- /usr/local/bin/akeneo-data-quality initialize
```

Cuando la inicialización termine con código 0 y una ficha existente muestre
su nota, aplica el plan y confirma el horario en Railway.

```sh
railway config apply --file railway-data-quality.ts --project "$AKENEO_RAILWAY_PROJECT_ID" --environment "$AKENEO_RAILWAY_ENV_ID"
railway cron list --project "$AKENEO_RAILWAY_PROJECT_ID" --environment "$AKENEO_RAILWAY_ENV_ID" --service "Akeneo Data Quality"
```

Comprueba una nota A–E de una ficha existente y, tras un ciclo programado,
la de una ficha nueva o modificada para el canal e idioma que corresponden.
El API de productos devuelve las notas con `with_quality_scores=true`.
[Infraestructura como código en Railway](https://docs.railway.com/infrastructure-as-code)
· [Tareas programadas en Railway](https://docs.railway.com/cron-jobs)

## Integración ONIX → Akeneo → Medusa

El catálogo ONIX en Directus, sus migraciones y el servicio que sincroniza hacia
este PIM viven ahora en repositorios propios:

- **[AsurasDev/onix-directus](https://github.com/AsurasDev/onix-directus)** — modelo ONIX, migraciones y sincronizadores
- **[AsurasDev/onix-n8n](https://github.com/AsurasDev/onix-n8n)** — orquestación
- **[AsurasDev/libreria-onix](https://github.com/AsurasDev/libreria-onix)** — mapa del sistema completo

Estuvieron en `directus-onix/` dentro de este fork hasta el commit `535f426`.

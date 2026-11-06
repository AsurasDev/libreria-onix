# Deploy and Host Akeneo PIM Community Edition on Railway

Akeneo CE 2026.3 centralizes product information, attributes, families, categories, assets and translations. This template is based on the Railway adaptation in AsurasDev/pim-community-standard.

## About Hosting Akeneo PIM

Three services are included: Akeneo with Nginx, PHP-FPM and a Symfony Messenger worker; MySQL 8.0.34; and Elasticsearch 8.17.0. Each service has a persistent volume. Only Akeneo exposes an HTTP endpoint. Database and search traffic use Railway private networking.

On first startup the application waits for MySQL and Elasticsearch, installs the minimal catalog, and creates the administrator. Subsequent starts check the database installation marker and preserve existing data. The initial build compiles PHP and frontend dependencies and may take several minutes.

## Why Deploy Akeneo PIM on Railway?

The template includes private service references, per-installation generated secrets, persistent storage, MySQL function-creation settings, and Elasticsearch volume ownership handling. The source uses the agent/railway-deployment branch; the upstream main branch does not contain this runtime.

## Common Use Cases

- Product catalog enrichment and classification.
- Multilingual product information for commerce integrations.
- Independent PIM installations with a minimal starting catalog.

## Dependencies for Akeneo PIM

### Deployment Dependencies

- Akeneo CE 2026.3, PHP 8.3 and the Node 18 build environment from the reference implementation.
- MySQL 8.0.34 and Elasticsearch 8.17.0.
- Persistent mounts: /srv/pim/var, /var/lib/mysql, /usr/share/elasticsearch/data.
- Sufficient Railway build memory for Composer and frontend compilation; the Dockerfile permits up to 4 GB for these processes.

## First login

Set AKENEO_ADMIN_EMAIL before deployment. Once the installation completes, open the generated Akeneo domain and sign in with AKENEO_ADMIN_USERNAME (admin by default) and the generated AKENEO_ADMIN_PASSWORD from Railway Variables. Existing administrator passwords are not changed on restart.

MAILER_DSN defaults to null://null. Configure an SMTP provider if email delivery is needed. This template starts with an empty minimal catalog; it does not include the reference installation's products, files, credentials, ONIX, Directus, Medusa or n8n integrations.

## Validation status

Configuration, service references, sources and persistent mounts were checked. A complete fresh deployment and first login have not yet been tested. The template remains unpublished pending that validation.

Source: https://github.com/AsurasDev/pim-community-standard/tree/agent/railway-deployment

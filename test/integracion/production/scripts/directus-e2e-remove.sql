\set ON_ERROR_STOP on

BEGIN;

DELETE FROM directus_access
WHERE id IN (
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6103',
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6104'
)
OR "user" IN (
  SELECT id FROM directus_users WHERE email = :'e2e_email'
);

-- Los archivos del lote deben sobrevivir a la cuenta técnica que los creó.
-- Directus permite ambos campos nulos y conserva intacto el objeto S3.
UPDATE directus_files
SET uploaded_by = NULL
WHERE uploaded_by IN (
  SELECT id FROM directus_users WHERE email = :'e2e_email'
);

UPDATE directus_files
SET modified_by = NULL
WHERE modified_by IN (
  SELECT id FROM directus_users WHERE email = :'e2e_email'
);

DELETE FROM directus_users
WHERE email = :'e2e_email';

DELETE FROM directus_permissions
WHERE policy = '5a271b1e-2ee7-4c63-9f5b-0c521b9f6102';

DELETE FROM directus_policies
WHERE id = '5a271b1e-2ee7-4c63-9f5b-0c521b9f6102';

DELETE FROM directus_roles
WHERE id = '5a271b1e-2ee7-4c63-9f5b-0c521b9f6101';

COMMIT;

\set ON_ERROR_STOP on
\getenv medusa_token DIRECTUS_MEDUSA_TOKEN

BEGIN;

INSERT INTO directus_policies (
  id, name, icon, description, ip_access,
  enforce_tfa, admin_access, app_access
) VALUES (
  '610d54d9-f07b-4efb-93d4-8701f1a298d1',
  'Librería ONIX · lector Medusa',
  'inventory_2',
  'Lectura mínima del catálogo Directus para conciliación desde Medusa.',
  NULL, false, false, false
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  icon = EXCLUDED.icon,
  description = EXCLUDED.description,
  ip_access = EXCLUDED.ip_access,
  enforce_tfa = EXCLUDED.enforce_tfa,
  admin_access = EXCLUDED.admin_access,
  app_access = EXCLUDED.app_access;

WITH reader AS (
  INSERT INTO directus_users (id, status, email, token, provider)
  VALUES (
    '810c37a3-4cb0-4644-9f98-63c4495ed8d6',
    'active',
    'onix-medusa-reader@example.com',
    :'medusa_token',
    'default'
  )
  ON CONFLICT (email) DO UPDATE SET
    status = 'active',
    token = EXCLUDED.token,
    provider = 'default'
  RETURNING id
)
INSERT INTO directus_access (id, role, "user", policy, sort)
SELECT
  'cf74a2ec-a694-46ab-96e5-289a32c4974e',
  NULL,
  reader.id,
  '610d54d9-f07b-4efb-93d4-8701f1a298d1',
  1
FROM reader
ON CONFLICT (id) DO UPDATE SET
  role = NULL,
  "user" = EXCLUDED."user",
  policy = EXCLUDED.policy,
  sort = EXCLUDED.sort;

DELETE FROM directus_permissions
WHERE policy = '610d54d9-f07b-4efb-93d4-8701f1a298d1';

INSERT INTO directus_permissions (
  collection, action, permissions, validation, presets, fields, policy
)
SELECT collection, 'read', NULL, NULL, NULL, '*',
       '610d54d9-f07b-4efb-93d4-8701f1a298d1'
FROM unnest(ARRAY[
  'books',
  'text_contents',
  'pending_books',
  'book_contributors',
  'contributors',
  'book_organizations',
  'organizations',
  'supporting_resources',
  'directus_files'
]) AS collection;

COMMIT;

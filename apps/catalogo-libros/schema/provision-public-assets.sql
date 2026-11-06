\set ON_ERROR_STOP on

BEGIN;

INSERT INTO directus_policies (
  id, name, icon, description, ip_access,
  enforce_tfa, admin_access, app_access
) VALUES (
  'db7349d0-8b44-4f7e-9ecb-62695d737ae4',
  'Librería ONIX · assets públicos',
  'menu_book',
  'Lectura pública de archivos del catálogo; el bucket S3 permanece privado.',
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

INSERT INTO directus_access (id, role, "user", policy, sort)
VALUES (
  'bb076966-af35-4602-bb65-4745d22ea713',
  NULL,
  NULL,
  'db7349d0-8b44-4f7e-9ecb-62695d737ae4',
  1
)
ON CONFLICT (id) DO UPDATE SET
  role = NULL,
  "user" = NULL,
  policy = EXCLUDED.policy,
  sort = EXCLUDED.sort;

DELETE FROM directus_permissions
WHERE policy = 'db7349d0-8b44-4f7e-9ecb-62695d737ae4';

INSERT INTO directus_permissions (
  collection, action, permissions, validation, presets, fields, policy
) VALUES (
  'directus_files',
  'read',
  NULL,
  NULL,
  NULL,
  '*',
  'db7349d0-8b44-4f7e-9ecb-62695d737ae4'
);

COMMIT;

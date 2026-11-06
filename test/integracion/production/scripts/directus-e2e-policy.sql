\set ON_ERROR_STOP on

INSERT INTO directus_roles (id, name, icon, description, parent)
VALUES (
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6101',
  'ONIX E2E Automation',
  'science',
  'Rol restringido para la prueba Playwright de producción.',
  NULL
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  icon = EXCLUDED.icon,
  description = EXCLUDED.description;

INSERT INTO directus_policies (
  id, name, icon, description, ip_access, enforce_tfa, admin_access, app_access
)
VALUES (
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6102',
  'ONIX E2E Automation',
  'science',
  'Permiso temporal de lectura y creación sobre libros y relaciones ONIX para Playwright.',
  NULL,
  false,
  false,
  true
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  icon = EXCLUDED.icon,
  description = EXCLUDED.description,
  enforce_tfa = false,
  admin_access = false,
  app_access = true;

DELETE FROM directus_permissions
WHERE policy = '5a271b1e-2ee7-4c63-9f5b-0c521b9f6102';

INSERT INTO directus_permissions (
  collection, action, permissions, validation, presets, fields, policy
)
SELECT
  allowed.collection,
  allowed.action,
  NULL,
  NULL,
  NULL,
  '*',
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6102'
FROM (
  VALUES
    ('books', 'read'), ('books', 'create'), ('books', 'update'),
    ('contributors', 'read'), ('contributors', 'create'), ('contributors', 'update'),
    ('book_contributors', 'read'), ('book_contributors', 'create'),
    ('organizations', 'read'), ('organizations', 'create'), ('organizations', 'update'),
    ('book_organizations', 'read'), ('book_organizations', 'create'),
    ('book_subjects', 'read'), ('book_subjects', 'create'),
    ('text_contents', 'read'), ('text_contents', 'create'),
    ('book_values', 'read'), ('book_values', 'create'),
    ('supporting_resources', 'read'), ('supporting_resources', 'create'),
    ('book_supplies', 'read'), ('book_supplies', 'create'),
    ('prices', 'read'), ('prices', 'create'),
    ('price_territories', 'read'), ('price_territories', 'create'),
    ('directus_files', 'read'), ('directus_files', 'create'),
    ('directus_files', 'update'), ('directus_files', 'delete')
) AS allowed(collection, action);

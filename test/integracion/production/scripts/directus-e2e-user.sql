\set ON_ERROR_STOP on

UPDATE directus_users
SET
  role = :'role_id'::uuid,
  status = 'active',
  provider = 'default'
WHERE email = :'e2e_email';

DELETE FROM directus_access
WHERE id = '5a271b1e-2ee7-4c63-9f5b-0c521b9f6103';

INSERT INTO directus_access (id, role, "user", policy, sort)
SELECT
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6104',
  NULL,
  id,
  '5a271b1e-2ee7-4c63-9f5b-0c521b9f6102',
  1
FROM directus_users
WHERE email = :'e2e_email'
ON CONFLICT (id) DO UPDATE SET
  role = NULL,
  "user" = EXCLUDED."user",
  policy = EXCLUDED.policy,
  sort = EXCLUDED.sort;

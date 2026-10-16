const url = process.env.DIRECTUS_URL;
const email = process.env.DIRECTUS_EMAIL;
const password = process.env.DIRECTUS_PASSWORD;

if (!url || !email || !password) throw new Error('Faltan credenciales Directus en .env.');

const login = await fetch(`${url}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password })
});
if (!login.ok) throw new Error(`Directus rechazó el usuario técnico: ${login.status}`);
const token = (await login.json()).data.access_token;

const [, encodedPayload] = token.split('.');
const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
if (payload.admin_access !== false) {
  throw new Error('El usuario técnico recibió acceso administrativo inesperado.');
}

const readableCollections = [
  'books',
  'contributors',
  'book_contributors',
  'organizations',
  'book_organizations',
  'book_subjects',
  'text_contents',
  'book_supplies',
  'prices'
];
for (const collection of readableCollections) {
  const response = await fetch(`${url}/items/${collection}?limit=1&fields=id`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    throw new Error(`El usuario técnico no puede leer ${collection}: ${response.status}`);
  }
}

const impossibleId = '00000000-0000-0000-0000-000000000000';
const deniedRequests = [['delete', 'DELETE', undefined]];
for (const [action, method, body] of deniedRequests) {
  const response = await fetch(`${url}/items/books/${impossibleId}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  if (response.status !== 403) {
    throw new Error(`Permiso ${action} inesperado en books: HTTP ${response.status}`);
  }
}

process.stdout.write(
  'Usuario Directus autenticado: relaciones ONIX legibles; admin/delete denegados.\n'
);

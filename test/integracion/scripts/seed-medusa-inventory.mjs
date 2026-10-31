import { writeFile } from 'node:fs/promises';
import { catalogFixtures, LOCATION_CODE } from '../fixtures/catalog.mjs';

const baseUrl = process.env.MEDUSA_BASE_URL ?? 'http://medusa:9000';
const email = process.env.MEDUSA_ADMIN_EMAIL;
const password = process.env.MEDUSA_ADMIN_PASSWORD;
if (!email || !password) throw new Error('Faltan MEDUSA_ADMIN_EMAIL/MEDUSA_ADMIN_PASSWORD.');

const login = await fetch(`${baseUrl}/auth/user/emailpass`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password })
});
if (!login.ok) throw new Error(`Login Medusa: HTTP ${login.status} ${await login.text()}`);
const token = (await login.json()).token;
if (!token) throw new Error('Medusa no devolvió token admin.');

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`${options.method ?? 'GET'} ${path}: HTTP ${response.status} ${JSON.stringify(body)}`);
  }
  return body;
};

const locationsResponse = await request('/admin/stock-locations?limit=100');
const locations = locationsResponse.stock_locations ?? locationsResponse.locations ?? [];
const location = locations.find((candidate) => (
  candidate.name === LOCATION_CODE || candidate.metadata?.code === LOCATION_CODE
));
if (!location) throw new Error(`Medusa no tiene la ubicación ${LOCATION_CODE}.`);

const inventory = [];
for (const book of catalogFixtures) {
  const search = await request(
    `/admin/inventory-items?sku=${encodeURIComponent(book.isbn13)}&limit=10`
  );
  let item = (search.inventory_items ?? []).find((candidate) => candidate.sku === book.isbn13);
  if (!item) {
    const created = await request('/admin/inventory-items', {
      method: 'POST',
      body: {
        sku: book.isbn13,
        title: book.isbn13,
        description: book.isbn13,
        requires_shipping: true,
        location_levels: [{
          location_id: location.id,
          stocked_quantity: book.stock
        }]
      }
    });
    item = created.inventory_item;
  } else {
    await request(`/admin/inventory-items/${item.id}/location-levels/${location.id}`, {
      method: 'POST',
      body: { stocked_quantity: book.stock }
    });
  }
  inventory.push({
    itemId: item.id,
    sku: book.isbn13,
    stock: book.stock,
    locationId: location.id,
    locationCode: LOCATION_CODE
  });
}

if (process.env.INVENTORY_REPORT_PATH) {
  await writeFile(process.env.INVENTORY_REPORT_PATH, `${JSON.stringify(inventory, null, 2)}\n`);
}
console.log(JSON.stringify({ location, inventory }, null, 2));

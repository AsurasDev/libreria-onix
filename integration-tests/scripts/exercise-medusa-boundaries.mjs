import { writeFile } from 'node:fs/promises';
import { catalogFixtures, LOCATION_CODE } from '../fixtures/catalog.mjs';

const baseUrl = process.env.MEDUSA_BASE_URL ?? 'http://medusa:9000';
const credentials = {
  email: process.env.MEDUSA_ADMIN_EMAIL,
  password: process.env.MEDUSA_ADMIN_PASSWORD
};
if (!credentials.email || !credentials.password) throw new Error('Faltan credenciales admin Medusa.');

const login = await fetch(`${baseUrl}/auth/user/emailpass`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(credentials)
});
if (!login.ok) throw new Error(`Login Medusa: HTTP ${login.status}.`);
const token = (await login.json()).token;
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
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${path}: ${response.status} ${JSON.stringify(body)}`);
  return body;
};

const locations = (await request('/admin/stock-locations?limit=100')).stock_locations ?? [];
const location = locations.find((entry) => entry.name === LOCATION_CODE || entry.metadata?.code === LOCATION_CODE);
if (!location) throw new Error(`No existe ${LOCATION_CODE}.`);

const findItem = async (sku) => {
  const body = await request(`/admin/inventory-items?sku=${encodeURIComponent(sku)}&limit=10`);
  return (body.inventory_items ?? []).find((entry) => entry.sku === sku) ?? null;
};
const createItem = async (sku, stock = 1) => {
  const existing = await findItem(sku);
  if (existing) return existing;
  return (await request('/admin/inventory-items', {
    method: 'POST',
    body: {
      sku, title: sku, description: sku, requires_shipping: true,
      location_levels: [{ location_id: location.id, stocked_quantity: stock }]
    }
  })).inventory_item;
};

const canonical = [];
for (const fixture of catalogFixtures) {
  const item = await findItem(fixture.isbn13);
  if (!item) throw new Error(`Inventario canónico ausente: ${fixture.isbn13}.`);
  const first = await request('/admin/catalog/reconcile', {
    method: 'POST', body: { inventory_item_id: item.id }
  });
  const second = await request('/admin/catalog/reconcile', {
    method: 'POST', body: { inventory_item_id: item.id }
  });
  const firstResult = first.result ?? first;
  const secondResult = second.result ?? second;
  if (firstResult.productId !== secondResult.productId || firstResult.variantId !== secondResult.variantId) {
    throw new Error(`Reconciliar duplicó el producto o variante: ${fixture.isbn13}.`);
  }
  await request(`/admin/inventory-items/${item.id}/location-levels/${location.id}`, {
    method: 'POST', body: { stocked_quantity: fixture.stock + 1 }
  });
  await request(`/admin/inventory-items/${item.id}/location-levels/${location.id}`, {
    method: 'POST', body: { stocked_quantity: fixture.stock }
  });
  const after = await findItem(fixture.isbn13);
  if (after.id !== item.id) throw new Error(`Actualizar stock recreó inventario: ${fixture.isbn13}.`);
  canonical.push({
    isbn13: fixture.isbn13,
    inventoryItemId: item.id,
    productId: firstResult.productId,
    variantId: firstResult.variantId,
    status: secondResult.status,
    stockRestored: fixture.stock
  });
}

const invalidSku = 'ISBN-NO-VALIDO';
const missingSourceIsbn = process.env.MISSING_SOURCE_ISBN ?? '9790000000001';
const invalidItem = await createItem(invalidSku);
const missingItem = await createItem(missingSourceIsbn);
const invalid = await request('/admin/catalog/reconcile', {
  method: 'POST', body: { inventory_item_id: invalidItem.id }
});
const missing = await request('/admin/catalog/reconcile', {
  method: 'POST', body: { inventory_item_id: missingItem.id }
});
const invalidResult = invalid.result ?? invalid;
const missingResult = missing.result ?? missing;
if (invalidResult.status !== 'error') throw new Error('El ISBN inválido no terminó en error.');
if (missingResult.status !== 'awaiting_sources') throw new Error('El ISBN sin fuentes no quedó awaiting_sources.');

const report = {
  canonical,
  invalid: { sku: invalidSku, inventoryItemId: invalidItem.id, ...invalidResult },
  missingSources: { isbn13: missingSourceIsbn, inventoryItemId: missingItem.id, ...missingResult }
};
if (process.env.BOUNDARY_REPORT_PATH) {
  await writeFile(process.env.BOUNDARY_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 2));

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  catalogAssetAccess,
  catalogAssetAccessId,
  catalogAssetPolicy,
  catalogAssetPolicyId,
  catalogAssetReadPermission,
  catalogAssetTag,
  provisionCatalogAssetPolicy,
  rollbackCatalogAssetPolicy
} from '../../src/public-assets-policy.mjs';

class MemoryClient {
  constructor() {
    this.policies = new Map();
    this.access = new Map();
    this.permissions = [];
    this.calls = [];
    this.nextPermissionId = 1;
  }

  async exists(path) {
    const [endpoint, id] = path.slice(1).split('/');
    return this[endpoint]?.get(id) ?? null;
  }

  async request(path, options = {}) {
    const method = options.method ?? 'GET';
    this.calls.push({ path, method, body: options.body });

    if (path.startsWith('/permissions?')) {
      return { data: this.permissions.filter((permission) =>
        permission.policy === catalogAssetPolicyId) };
    }
    if (path === '/permissions' && method === 'POST') {
      const permission = { id: this.nextPermissionId++, ...options.body };
      this.permissions.push(permission);
      return { data: permission };
    }
    if (path.startsWith('/permissions/') && method === 'PATCH') {
      const id = Number(path.split('/').at(-1));
      const index = this.permissions.findIndex((permission) => permission.id === id);
      this.permissions[index] = { id, ...options.body };
      return { data: this.permissions[index] };
    }
    if (path.startsWith('/permissions/') && method === 'DELETE') {
      const id = Number(path.split('/').at(-1));
      this.permissions = this.permissions.filter((permission) => permission.id !== id);
      return null;
    }

    const endpoint = path.split('/')[1];
    const store = this[endpoint];
    if (method === 'POST') {
      store.set(options.body.id, structuredClone(options.body));
      return { data: options.body };
    }
    const id = path.split('/')[2];
    if (method === 'PATCH') {
      store.set(id, structuredClone(options.body));
      return { data: options.body };
    }
    if (method === 'DELETE') {
      store.delete(id);
      return null;
    }
    throw new Error(`Petición no soportada en prueba: ${method} ${path}`);
  }
}

test('Directus Core expone solo lectura de archivos y deja MinIO privado', () => {
  assert.equal(catalogAssetPolicy.admin_access, false);
  assert.equal(catalogAssetPolicy.app_access, false);
  assert.deepEqual(catalogAssetAccess, {
    id: catalogAssetAccessId,
    role: null,
    user: null,
    policy: catalogAssetPolicyId,
    sort: 1
  });
  assert.deepEqual(catalogAssetReadPermission, {
    policy: catalogAssetPolicyId,
    collection: 'directus_files',
    action: 'read',
    permissions: null,
    fields: ['*'],
    validation: null,
    presets: null
  });
  assert.equal(catalogAssetTag, 'LIBRERIA-ONIX');
});

test('el provisioning es idempotente y no añade permisos de escritura', async () => {
  const client = new MemoryClient();

  assert.deepEqual(await provisionCatalogAssetPolicy(client), {
    policy: 'created', access: 'created', permission: 'created'
  });
  client.permissions.push({
    id: 98,
    policy: catalogAssetPolicyId,
    collection: 'directus_files',
    action: 'create',
    permissions: null
  });
  client.permissions.push({
    id: 99,
    policy: catalogAssetPolicyId,
    collection: 'books',
    action: 'read',
    permissions: null
  });
  assert.deepEqual(await provisionCatalogAssetPolicy(client), {
    policy: 'updated', access: 'updated', permission: 'reconciled'
  });
  assert.deepEqual(await provisionCatalogAssetPolicy(client), {
    policy: 'updated', access: 'updated', permission: 'updated'
  });

  assert.equal(client.policies.size, 1);
  assert.equal(client.access.size, 1);
  assert.equal(client.permissions.length, 1);
  assert.equal(client.permissions[0].permissions, null);
  assert.deepEqual(
    new Set(client.permissions.map((permission) => permission.action)),
    new Set(['read'])
  );
  assert.equal(client.calls.some((call) =>
    call.path === '/permissions' && call.body?.action === 'read'), true);
});

test('el rollback elimina únicamente los recursos deterministas de la política de catálogo', async () => {
  const client = new MemoryClient();
  await provisionCatalogAssetPolicy(client);
  client.policies.set('unrelated', { id: 'unrelated' });
  client.access.set('unrelated', { id: 'unrelated' });
  client.permissions.push({
    id: 999,
    policy: 'unrelated',
    collection: 'directus_files',
    action: 'read',
    permissions: null
  });

  assert.deepEqual(await rollbackCatalogAssetPolicy(client), {
    permissions: 1, access: true, policy: true
  });
  assert.equal(client.policies.has(catalogAssetPolicyId), false);
  assert.equal(client.access.has(catalogAssetAccessId), false);
  assert.equal(client.policies.has('unrelated'), true);
  assert.equal(client.access.has('unrelated'), true);
  assert.equal(client.permissions.some((permission) => permission.id === 999), true);
});

test('provisioning y rollback toleran respuestas sin arreglo de permisos', async () => {
  class EmptyPermissionResponseClient extends MemoryClient {
    async request(path, options = {}) {
      if (path.startsWith('/permissions?')) {
        this.calls.push({ path, method: options.method ?? 'GET', body: options.body });
        return undefined;
      }
      return super.request(path, options);
    }
  }

  const provisioning = new EmptyPermissionResponseClient();
  assert.deepEqual(await provisionCatalogAssetPolicy(provisioning), {
    policy: 'created', access: 'created', permission: 'created'
  });

  const rollback = {
    async request(path) {
      assert.match(path, /^\/permissions\?/);
      return undefined;
    },
    async exists() { return null; }
  };
  assert.deepEqual(await rollbackCatalogAssetPolicy(rollback), {
    permissions: 0, access: false, policy: false
  });
});

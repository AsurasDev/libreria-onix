export const catalogAssetTag = 'LIBRERIA-ONIX';

// IDs estables: permiten provisionar la misma política en local y producción sin
// crear accesos duplicados. La política es de catálogo (persistente), no de una
// ejecución de pruebas concreta.
export const catalogAssetPolicyId = 'db7349d0-8b44-4f7e-9ecb-62695d737ae4';
export const catalogAssetAccessId = 'bb076966-af35-4602-bb65-4745d22ea713';

export const catalogAssetPolicy = Object.freeze({
  id: catalogAssetPolicyId,
  name: 'Librería ONIX · assets públicos',
  icon: 'menu_book',
  description: 'Lectura pública de archivos del catálogo; el bucket S3 permanece privado.',
  app_access: false,
  admin_access: false,
  enforce_tfa: false,
  ip_access: null
});

export const catalogAssetAccess = Object.freeze({
  id: catalogAssetAccessId,
  role: null,
  user: null,
  policy: catalogAssetPolicyId,
  sort: 1
});

export const catalogAssetReadPermission = Object.freeze({
  policy: catalogAssetPolicyId,
  collection: 'directus_files',
  action: 'read',
  // Directus Core bloquea los filtros de fila en políticas con
  // `custom_permission_rules_enabled`. Esta instancia es exclusiva del catálogo,
  // así que se permite leer sus archivos, pero nunca crearlos/modificarlos.
  permissions: null,
  // El endpoint /assets necesita campos internos (storage, filename_disk, type,
  // etc.). MinIO sigue sin política anónima; Directus es el único proxy público.
  fields: Object.freeze(['*']),
  validation: null,
  presets: null
});

const allPolicyPermissionsQuery =
  `/permissions?filter[policy][_eq]=${catalogAssetPolicyId}&limit=-1`;

async function upsertById(client, endpoint, definition) {
  // Directus 12 puede responder 403 (en lugar de 404) cuando un recurso de
  // sistema todavía no existe. Este módulo solo se ejecuta después de que el
  // bootstrap verificó `admin_access`, por lo que aquí 403 significa ausente.
  const current = await client.exists(`${endpoint}/${definition.id}`, {
    forbiddenAsMissing: true
  });
  if (!current) {
    await client.request(endpoint, { method: 'POST', body: definition });
    return 'created';
  }
  await client.request(`${endpoint}/${definition.id}`, {
    method: 'PATCH',
    body: definition
  });
  return 'updated';
}

/**
 * Expone /assets/{id} a usuarios anónimos como solo lectura. Directus Core no
 * permite filtros por tag sin una licencia que habilite reglas personalizadas;
 * por ello este alcance es válido únicamente para la instancia dedicada al
 * catálogo. El bucket S3/MinIO no se modifica y sigue privado.
 */
export async function provisionCatalogAssetPolicy(client) {
  const policy = await upsertById(client, '/policies', catalogAssetPolicy);
  const access = await upsertById(client, '/access', catalogAssetAccess);
  const response = await client.request(allPolicyPermissionsQuery);
  const policyPermissions = response?.data ?? [];
  const matching = policyPermissions.filter((permission) =>
    permission.collection === 'directus_files' && permission.action === 'read');
  const stale = policyPermissions.filter((permission) => !matching.includes(permission));

  let permission;
  if (matching.length === 0) {
    await client.request('/permissions', {
      method: 'POST',
      body: catalogAssetReadPermission
    });
    permission = 'created';
  } else {
    const [canonical, ...duplicates] = matching;
    await client.request(`/permissions/${canonical.id}`, {
      method: 'PATCH',
      body: catalogAssetReadPermission
    });
    stale.push(...duplicates);
    permission = stale.length === 0 ? 'updated' : 'reconciled';
  }
  for (const permissionToDelete of stale) {
    await client.request(`/permissions/${permissionToDelete.id}`, { method: 'DELETE' });
  }

  return { policy, access, permission };
}

/**
 * Rollback explícito de la política persistente. La limpieza normal de fixtures
 * no lo invoca: un catálogo real puede seguir necesitando servir sus portadas.
 */
export async function rollbackCatalogAssetPolicy(client) {
  const response = await client.request(allPolicyPermissionsQuery);
  const permissions = response?.data ?? [];
  for (const permission of permissions) {
    await client.request(`/permissions/${permission.id}`, { method: 'DELETE' });
  }

  const access = await client.exists(`/access/${catalogAssetAccessId}`, {
    forbiddenAsMissing: true
  });
  if (access) {
    await client.request(`/access/${catalogAssetAccessId}`, { method: 'DELETE' });
  }
  const policy = await client.exists(`/policies/${catalogAssetPolicyId}`, {
    forbiddenAsMissing: true
  });
  if (policy) {
    await client.request(`/policies/${catalogAssetPolicyId}`, { method: 'DELETE' });
  }

  return {
    permissions: permissions.length,
    access: Boolean(access),
    policy: Boolean(policy)
  };
}

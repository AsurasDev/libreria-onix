import { aliasField, collections, fileRelations, folder, relations } from '../src/schema.mjs';
import { clientFromEnvironment, DirectusError } from '../src/directus-client.mjs';
import { provisionCatalogAssetPolicy } from '../src/public-assets-policy.mjs';
import { seedSampleData } from '../src/sample-data.mjs';

const client = clientFromEnvironment();
await client.login();

const currentUser = await client.request(
  '/users/me?fields=role.policies.policy.admin_access,policies.policy.admin_access'
);
const rolePolicies = currentUser.data?.role?.policies ?? [];
const directPolicies = currentUser.data?.policies ?? [];
const isAdmin = [...rolePolicies, ...directPolicies]
  .some((access) => access.policy?.admin_access === true);
if (!isAdmin) {
  throw new Error('El bootstrap de Directus requiere un usuario con política admin_access.');
}

// Directus 12 responde 403, no 404, cuando un recurso de esquema aún no existe.
// Como el acceso administrativo se verificó arriba, aquí 403 significa "ausente".
const schemaResource = (path) => client.exists(path, { forbiddenAsMissing: true });

async function ensureCollection(definition) {
  const current = await schemaResource(`/collections/${definition.collection}`);
  if (!current) {
    await client.request('/collections', { method: 'POST', body: definition });
    return 'created';
  }
  await client.request(`/collections/${definition.collection}`, {
    method: 'PATCH', body: { meta: definition.meta }
  });
  return 'updated';
}

async function ensureField(collectionName, definition) {
  const current = await schemaResource(`/fields/${collectionName}/${definition.field}`);
  if (!current) {
    await client.request(`/fields/${collectionName}`, { method: 'POST', body: definition });
    return 'created';
  }
  if (definition.field !== 'id') {
    await client.request(`/fields/${collectionName}/${definition.field}`, {
      method: 'PATCH', body: { meta: definition.meta }
    });
  }
  return 'updated';
}

async function ensureRelation(relation) {
  const current = await schemaResource(`/relations/${relation.manyCollection}/${relation.manyField}`);
  if (current) return 'existing';
  await client.request('/relations', {
    method: 'POST',
    body: {
      collection: relation.manyCollection,
      field: relation.manyField,
      related_collection: relation.oneCollection,
      meta: {
        many_collection: relation.manyCollection,
        many_field: relation.manyField,
        one_collection: relation.oneCollection,
        one_field: relation.oneField,
        one_deselect_action: relation.onDelete === 'CASCADE' ? 'delete' : 'nullify'
      },
      schema: { on_update: 'NO ACTION', on_delete: relation.onDelete }
    }
  });
  return 'created';
}

const stats = { collections: 0, fields: 0, aliases: 0, relations: 0 };
await ensureCollection(folder);

for (const definition of collections) {
  const { fields, ...collectionDefinition } = definition;
  await ensureCollection({ ...collectionDefinition, fields });
  stats.collections += 1;
  for (const fieldDefinition of fields) {
    await ensureField(definition.collection, fieldDefinition);
    stats.fields += 1;
  }
}

for (const relation of [...relations, ...fileRelations]) {
  if (!relation.oneField) {
    await ensureRelation(relation);
    stats.relations += 1;
    continue;
  }
  await ensureField(relation.oneCollection, aliasField(relation));
  stats.aliases += 1;
  await ensureRelation(relation);
  stats.relations += 1;
}

await client.request('/settings', {
  method: 'PATCH',
  body: {
    project_name: 'Catálogo ONIX for Books',
    project_descriptor: 'Modelo relacional sin JSON — último estado por ISBN',
    default_language: 'es-ES'
  }
});

const publicAssets = await provisionCatalogAssetPolicy(client);
const shouldSeedSampleData = process.env.SEED_SAMPLE_DATA !== '0';

try {
  const sample = shouldSeedSampleData
    ? await seedSampleData(client)
    : { skipped: true };
  console.log(JSON.stringify({ ok: true, ...stats, publicAssets, sample }, null, 2));
} catch (error) {
  if (error instanceof DirectusError) {
    console.error(JSON.stringify({ status: error.status, body: error.body }, null, 2));
  }
  throw error;
}

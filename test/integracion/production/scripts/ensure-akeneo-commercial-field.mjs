import { akeneoClientFromEnvironment } from '../../../../apps/catalogo-libros/src/akeneo-client.mjs';
import { CHANNEL, CURRENCY, LOCALE } from '../../../../apps/catalogo-libros/src/akeneo-catalog.mjs';

const client = akeneoClientFromEnvironment();

const channel = await client.request(`/channels/${CHANNEL}`);
await client.upsert('channels', CHANNEL, {
  code: CHANNEL,
  locales: [...new Set([...(channel.locales ?? []), LOCALE])],
  currencies: [CURRENCY],
  category_tree: channel.category_tree
});

await client.upsert('attribute-groups', 'marketing', {
  code: 'marketing',
  sort_order: 90,
  labels: { es_ES: 'Marketing', en_US: 'Marketing' }
});

await client.upsert('attributes', 'marketing_copy', {
  code: 'marketing_copy',
  type: 'pim_catalog_textarea',
  group: 'marketing',
  localizable: true,
  scopable: false,
  wysiwyg_enabled: true,
  labels: { es_ES: 'Descripción comercial', en_US: 'Marketing description' }
});

const currentFamily = await client.request('/families/libro');
const attributes = [...new Set([...(currentFamily.attributes ?? []), 'marketing_copy'])];
await client.upsert('families', 'libro', {
  code: 'libro',
  labels: currentFamily.labels,
  attribute_as_label: currentFamily.attribute_as_label,
  attribute_as_image: currentFamily.attribute_as_image ?? null,
  attributes,
  attribute_requirements: currentFamily.attribute_requirements
});

console.log(JSON.stringify({
  target: 'akeneo-production',
  channel: CHANNEL,
  currencies: [CURRENCY],
  family: 'libro',
  commercialAttribute: 'marketing_copy',
  ready: true
}));

import { akeneoClientFromEnvironment } from '../../../apps/catalogo-libros/src/akeneo-client.mjs';

const client = akeneoClientFromEnvironment();

await client.upsert('attribute-groups', 'marketing', {
  code: 'marketing',
  sort_order: 90,
  labels: { es_ES: 'Marketing' }
});

await client.upsert('attributes', 'marketing_copy', {
  code: 'marketing_copy',
  type: 'pim_catalog_textarea',
  group: 'marketing',
  localizable: true,
  scopable: false,
  wysiwyg_enabled: true,
  labels: { es_ES: 'Copy comercial' }
});

const requiredOptions = [
  ['onix_product_form', 'BA', 'Libro impreso'],
  ['onix_publishing_status', '04', 'Activo'],
  ['onix_edition_type', 'NED', 'Nueva edición'],
  ['onix_language', 'spa', 'Español'],
  ['onix_audience', '01', 'Público general'],
  ['onix_sales_territory', 'co', 'Colombia'],
  ['onix_sales_territory', 'es', 'España'],
  ['onix_thema', 'FBA', 'Ficción moderna y contemporánea'],
  ['onix_thema', 'FQ', 'Mitos y leyendas narrados como ficción'],
  ['onix_thema', 'FL', 'Ciencia ficción'],
  ['onix_thema', 'PDR', 'Impacto social de la ciencia y la tecnología'],
  ['onix_thema', 'WN', 'Naturaleza y mundo natural'],
  ['onix_thema', 'JBF', 'Cuestiones sociales y éticas'],
  ['onix_thema', 'PDZ', 'Divulgación científica'],
  ['onix_thema', 'WNC', 'Historia natural y vida silvestre'],
  ['onix_thema', 'DNC', 'Memorias'],
  ['onix_thema', 'JBS', 'Grupos y comunidades sociales']
];

for (const [attribute, code, label] of requiredOptions) {
  const optionSummary = await client.upsertMany(
    `attributes/${attribute}/options`,
    [{
      code,
      attribute,
      sort_order: 0,
      labels: { es_ES: label }
    }],
    { label: `opción ${attribute}.${code}` }
  );
  if (optionSummary.failed) {
    throw new Error(`No se pudo crear ${attribute}.${code}: ${JSON.stringify(optionSummary.errors)}`);
  }
}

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
  target: 'akeneo',
  family: 'libro',
  commercialAttribute: 'marketing_copy',
  requiredOptions: requiredOptions.map(([attribute, code]) => `${attribute}.${code}`)
}));

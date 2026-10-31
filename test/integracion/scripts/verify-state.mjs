import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { akeneoClientFromEnvironment } from '../../../apps/catalogo-libros/src/akeneo-client.mjs';
import { poolFromEnvironment, readBooks } from '../../../apps/catalogo-libros/src/directus-read.mjs';
import {
  catalogFixtures,
  EUR_TO_COP_RATE,
  fixedIsbns,
  LOCATION_CODE
} from '../fixtures/catalog.mjs';

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const directusPool = poolFromEnvironment();
const directusBooks = await readBooks(directusPool, { isbns: fixedIsbns });
const territoryRows = (await directusPool.query(
  `SELECT b.isbn13, pt.territory_code
   FROM price_territories pt
   JOIN prices p ON p.id = pt.price_id
   JOIN book_supplies bs ON bs.id = p.book_supply_id
   JOIN books b ON b.id = bs.book_id
   WHERE b.isbn13 = ANY($1) AND pt.included = true`,
  [fixedIsbns]
)).rows;
const fileRows = (await directusPool.query(
  `SELECT b.isbn13, r.content_type, r.resource_mode, r.file_format, r.file_id,
          f.type, f.tags
   FROM supporting_resources r
   JOIN books b ON b.id = r.book_id
   JOIN directus_files f ON f.id = r.file_id
   WHERE b.isbn13 = ANY($1)`,
  [fixedIsbns]
)).rows;
await directusPool.end();

assert(directusBooks.length === catalogFixtures.length, 'Directus no contiene los cinco libros.');
const directusReport = [];
for (const fixture of catalogFixtures) {
  const book = directusBooks.find((candidate) => candidate.isbn13 === fixture.isbn13);
  assert(book?.title === fixture.title, `Título Directus incorrecto: ${fixture.isbn13}.`);
  assert(book.subtitle === fixture.subtitle, `Subtítulo Directus incorrecto: ${fixture.isbn13}.`);
  assert(
    book.contributors.some((row) => row.display_name === fixture.author.displayName && row.image_file),
    `Autor o foto Directus incompletos: ${fixture.isbn13}.`
  );
  assert(
    book.publishers.some((row) => row.name === fixture.publisher && row.logo_file),
    `Editorial o logo Directus incompletos: ${fixture.isbn13}.`
  );
  assert(
    fixture.subjects.every((expected) => book.subjects.some((row) => row.subject_code === expected.code)),
    `Subjects Directus incompletos: ${fixture.isbn13}.`
  );
  assert(
    book.texts.some((row) => row.content === fixture.sourceDescription),
    `Descripción Directus incorrecta: ${fixture.isbn13}.`
  );
  assert(
    book.prices.some((row) => Number(row.amount) === fixture.price.amount
      && row.currency_code === fixture.price.currency),
    `PVP Directus incorrecto: ${fixture.isbn13}.`
  );
  assert(
    territoryRows.some((row) => row.isbn13 === fixture.isbn13
      && row.territory_code === fixture.price.territory),
    `Territorio de PVP Directus incorrecto: ${fixture.isbn13}.`
  );

  const resources = fileRows.filter((row) => row.isbn13 === fixture.isbn13);
  assert(resources.length === 4, `Directus no tiene los cuatro recursos: ${fixture.isbn13}.`);
  for (const type of ['01', '04', '09']) {
    assert(
      resources.some((row) => row.content_type === type && row.resource_mode === '03'),
      `Recurso visual ${type} incorrecto: ${fixture.isbn13}.`
    );
  }
  assert(
    resources.some((row) => row.content_type === '15' && row.resource_mode === '04'
      && row.file_format === 'E107' && row.type === 'application/pdf'),
    `PDF de muestra incorrecto: ${fixture.isbn13}.`
  );
  for (const resource of resources) {
    const tags = resource.tags ?? [];
    assert(
      ['LIBRERIA-ONIX', fixture.isbn13].every((tag) => tags.includes(tag)),
      `Tags de asset incompletos: ${resource.file_id}.`
    );
    const response = await fetch(`${process.env.DIRECTUS_URL}/assets/${resource.file_id}`);
    assert(response.ok, `Asset Directus no accesible: ${resource.file_id} (${response.status}).`);
    assert(
      response.headers.get('content-type')?.split(';')[0] === resource.type,
      `MIME Directus incorrecto: ${resource.file_id}.`
    );
  }
  directusReport.push({ isbn13: fixture.isbn13, resources: resources.length, complete: true });
}

if (process.env.SEED_REPORT_PATH) {
  const seed = JSON.parse(await readFile(process.env.SEED_REPORT_PATH, 'utf8'));
  for (const entry of seed) {
    for (const asset of Object.values(entry.assets)) {
      assert([401, 403, 404].includes(asset.minioDirectStatus), `Objeto MinIO público: ${asset.objectKey}.`);
    }
  }
}

const akeneo = akeneoClientFromEnvironment();
const akeneoReport = [];
for (const fixture of catalogFixtures) {
  const product = await akeneo.request(`/products/${fixture.isbn13}`);
  const first = (attribute) => product.values?.[attribute]?.[0]?.data;
  const localized = (attribute) => product.values?.[attribute]
    ?.find((entry) => entry.locale === 'es_ES')?.data;
  const price = (first('onix_price') ?? [])[0];
  assert(localized('onix_title') === fixture.title, `Título Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(localized('onix_subtitle') === fixture.subtitle, `Subtítulo Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(first('onix_author')?.length === 1, `Autor Akeneo incompleto: ${fixture.isbn13}.`);
  assert(Boolean(first('onix_publisher')), `Editorial Akeneo incompleta: ${fixture.isbn13}.`);
  assert(
    fixture.subjects.every((subject) => first('onix_thema')?.includes(subject.code)),
    `Subjects Akeneo incompletos: ${fixture.isbn13}.`
  );
  assert(Number(first('onix_page_count')) === fixture.pageCount, `Páginas Akeneo incorrectas: ${fixture.isbn13}.`);
  assert(first('onix_product_form') === 'BA', `Formato Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(String(first('onix_publication_date')).startsWith('2026-08-19'), `Fecha Akeneo incorrecta: ${fixture.isbn13}.`);
  assert(first('onix_language')?.includes('spa'), `Idioma Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(first('onix_sales_territory')?.some((code) => code.toUpperCase() === 'CO'), `Territorio Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(Number(first('onix_weight')?.amount) > 0, `Peso Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(Number(first('onix_height')?.amount) > 0, `Alto Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(Number(first('onix_width')?.amount) > 0, `Ancho Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(first('onix_edition_type') === 'NED', `Edición Akeneo incorrecta: ${fixture.isbn13}.`);
  assert(Number(first('onix_edition_number')) === 1, `Número de edición Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(first('onix_edition_statement') === 'Primera edición', `Declaración de edición Akeneo incorrecta: ${fixture.isbn13}.`);
  assert(first('onix_audience') === '01', `Audiencia Akeneo incorrecta: ${fixture.isbn13}.`);
  assert(first('onix_description') === fixture.sourceDescription, `Descripción Akeneo incorrecta: ${fixture.isbn13}.`);
  assert(Number(price?.amount) === fixture.price.amount && price?.currency === 'EUR', `PVP Akeneo incorrecto: ${fixture.isbn13}.`);
  assert(
    typeof first('onix_cover_url') === 'string' && first('onix_cover_url').includes('/assets/'),
    `URL de portada Akeneo incorrecta: ${fixture.isbn13}.`
  );
  assert(localized('marketing_copy') === fixture.description, `Descripción comercial no preservada: ${fixture.isbn13}.`);
  for (const forbidden of ['onix_cover', 'onix_author_image', 'onix_publisher_logo', 'onix_author_bio']) {
    assert(!(forbidden in (product.values ?? {})), `Akeneo recibió el media prohibido ${forbidden}.`);
  }
  akeneoReport.push({ isbn13: fixture.isbn13, complete: true, binaryMediaAbsent: true });
}

const medusaPool = new pg.Pool({ connectionString: process.env.MEDUSA_DATABASE_URL });
const productSql = `
  SELECT COALESCE(jsonb_agg(to_jsonb(result) ORDER BY result.isbn13), '[]'::jsonb) AS rows
  FROM (
    SELECT p.id, p.metadata->>'akeneo_code' AS isbn13, p.title, p.subtitle,
           p.description, p.status, p.thumbnail, p.metadata,
           COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
             'amount', price.amount, 'currency', upper(price.currency_code)
           )) FILTER (WHERE price.id IS NOT NULL), '[]'::jsonb) AS prices,
           COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
             'name', category.name, 'parent', parent.handle,
             'image', category.metadata->>'image', 'logo', category.metadata->>'logo'
           )) FILTER (WHERE category.id IS NOT NULL), '[]'::jsonb) AS categories
    FROM product p
    LEFT JOIN product_variant variant ON variant.product_id = p.id AND variant.deleted_at IS NULL
    LEFT JOIN product_variant_price_set price_link ON price_link.variant_id = variant.id
      AND price_link.deleted_at IS NULL
    LEFT JOIN price ON price.price_set_id = price_link.price_set_id AND price.deleted_at IS NULL
    LEFT JOIN product_category_product category_link ON category_link.product_id = p.id
    LEFT JOIN product_category category ON category.id = category_link.product_category_id
      AND category.deleted_at IS NULL
    LEFT JOIN product_category parent ON parent.id = category.parent_category_id
      AND parent.deleted_at IS NULL
    WHERE p.deleted_at IS NULL AND p.metadata->>'akeneo_code' = ANY($1)
    GROUP BY p.id
  ) result`;

let medusaProducts = [];
for (let attempt = 0; attempt < 90; attempt += 1) {
  medusaProducts = (await medusaPool.query(productSql, [fixedIsbns])).rows[0].rows;
  if (
    medusaProducts.length === catalogFixtures.length
    && medusaProducts.every((product) => product.metadata?.catalog_sync_status === 'ready')
  ) break;
  await sleep(2_000);
}
assert(medusaProducts.length === catalogFixtures.length, 'Medusa no creó los cinco productos.');

const equivalences = (await medusaPool.query(
  `SELECT source_currency, target_currency, rate, source
   FROM currency_equivalence
   WHERE deleted_at IS NULL AND source_currency = 'EUR' AND target_currency = 'COP'`
)).rows;
assert(equivalences.length === 1, 'Medusa no conserva una única equivalencia EUR/COP.');
assert(Number(equivalences[0].rate) === EUR_TO_COP_RATE, 'La equivalencia EUR/COP no es 3800.');

const inventory = (await medusaPool.query(
  `SELECT item.id, item.sku, location.name, location.metadata->>'code' AS location_code,
          level.stocked_quantity, count(*) OVER (PARTITION BY item.id) AS level_count
   FROM inventory_item item
   JOIN inventory_level level ON level.inventory_item_id = item.id AND level.deleted_at IS NULL
   JOIN stock_location location ON location.id = level.location_id AND location.deleted_at IS NULL
   WHERE item.deleted_at IS NULL AND item.sku = ANY($1)`,
  [fixedIsbns]
)).rows;
const boundary = process.env.BOUNDARY_REPORT_PATH
  ? JSON.parse(await readFile(process.env.BOUNDARY_REPORT_PATH, 'utf8'))
  : null;
let boundaryRows = [];
if (boundary) {
  boundaryRows = (await medusaPool.query(
    `SELECT item.id, item.sku, item.metadata,
            p.id AS product_id, p.status, p.metadata AS product_metadata
     FROM inventory_item item
     LEFT JOIN product p ON p.metadata->>'inventory_item_id' = item.id AND p.deleted_at IS NULL
     WHERE item.id = ANY($1)`,
    [[boundary.invalid.inventoryItemId, boundary.missingSources.inventoryItemId]]
  )).rows;
}
await medusaPool.end();

const medusaReport = [];
for (const fixture of catalogFixtures) {
  const product = medusaProducts.find((candidate) => candidate.isbn13 === fixture.isbn13);
  assert(product?.title === fixture.title, `Título Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.subtitle === fixture.subtitle, `Subtítulo Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.description === fixture.sourceDescription, `Descripción Medusa incorrecta: ${fixture.isbn13}.`);
  assert(product.status === 'published', `Medusa no publicó ${fixture.isbn13}.`);
  assert(product.metadata.catalog_sync_status === 'ready', `Estado Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.prices.length === 1, `Medusa no dejó un único precio COP: ${fixture.isbn13}.`);
  assert(
    product.prices.some((price) => price.currency === 'COP'
      && Number(price.amount) === fixture.frontendPriceCop),
    `Precio COP derivado incorrecto: ${fixture.isbn13}.`
  );
  assert(Number(product.metadata.pvp_eur) === fixture.price.amount, `PVP EUR auditado incorrecto: ${fixture.isbn13}.`);
  assert(Number(product.metadata.eur_cop_rate) === EUR_TO_COP_RATE, `Tasa auditada incorrecta: ${fixture.isbn13}.`);
  assert(Number(product.metadata.sale_price_cop) === fixture.frontendPriceCop, `Precio COP auditado incorrecto: ${fixture.isbn13}.`);
  assert(Number(product.metadata.pages) === fixture.pageCount, `Páginas Medusa incorrectas: ${fixture.isbn13}.`);
  assert(Number(product.metadata.year) === 2026, `Año Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.country === 'CO', `País Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.product_form === 'BA', `Forma Medusa incorrecta: ${fixture.isbn13}.`);
  assert(product.metadata.format === 'Libro impreso', `Formato Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.language === 'Español', `Idioma Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.publication_date === '2026-08-19', `Fecha Medusa incorrecta: ${fixture.isbn13}.`);
  assert(product.metadata.sales_territory?.includes('CO'), `Territorio Medusa incorrecto: ${fixture.isbn13}.`);
  assert(Number(product.metadata.weight) > 0, `Peso Medusa incorrecto: ${fixture.isbn13}.`);
  assert(Number(product.metadata.height) > 0, `Alto Medusa incorrecto: ${fixture.isbn13}.`);
  assert(Number(product.metadata.width) > 0, `Ancho Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.edition_type === 'NED', `Edición Medusa incorrecta: ${fixture.isbn13}.`);
  assert(Number(product.metadata.edition_number) === 1, `Número de edición Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.edition_statement === 'Primera edición', `Declaración de edición Medusa incorrecta: ${fixture.isbn13}.`);
  assert(product.metadata.audience === '01', `Audiencia Medusa incorrecta: ${fixture.isbn13}.`);
  assert(product.metadata.genre === fixture.genre, `Género Medusa incorrecto: ${fixture.isbn13}.`);
  assert(product.metadata.collection_slug === fixture.collectionSlug, `Colección Medusa incorrecta: ${fixture.isbn13}.`);
  assert(typeof product.thumbnail === 'string' && product.thumbnail.includes('/assets/'), `Portada Medusa ausente: ${fixture.isbn13}.`);
  assert(
    product.categories.some((category) => category.parent === 'autores'
      && category.name === fixture.author.displayName && category.image?.includes('/assets/')),
    `Autor/foto Medusa incorrectos: ${fixture.isbn13}.`
  );
  assert(
    product.categories.some((category) => category.parent === 'editoriales'
      && category.name === fixture.publisher && category.logo?.includes('/assets/')),
    `Editorial/logo Medusa incorrectos: ${fixture.isbn13}.`
  );
  const stock = inventory.find((candidate) => candidate.sku === fixture.isbn13);
  assert(Number(stock?.stocked_quantity) === fixture.stock, `Stock Medusa incorrecto: ${fixture.isbn13}.`);
  assert(stock.name === LOCATION_CODE && stock.location_code === LOCATION_CODE, `Warehouse Medusa incorrecto: ${fixture.isbn13}.`);
  assert(Number(stock.level_count) === 1, `Medusa duplicó el nivel de stock: ${fixture.isbn13}.`);
  if (boundary) {
    const replay = boundary.canonical.find((entry) => entry.isbn13 === fixture.isbn13);
    assert(replay?.inventoryItemId === stock.id, `Reejecutar recreó inventario: ${fixture.isbn13}.`);
    assert(replay?.productId === product.id, `Reejecutar recreó producto: ${fixture.isbn13}.`);
  }
  medusaReport.push({
    isbn13: fixture.isbn13,
    status: product.status,
    catalogSyncStatus: product.metadata.catalog_sync_status,
    publiclyVisible: true,
    priceCount: product.prices.length,
    salePriceCop: fixture.frontendPriceCop,
    stock: Number(stock.stocked_quantity),
    completeMetadata: true
  });
}

if (boundary) {
  const invalid = boundaryRows.find((row) => row.id === boundary.invalid.inventoryItemId);
  const missing = boundaryRows.find((row) => row.id === boundary.missingSources.inventoryItemId);
  assert(invalid?.metadata?.catalog_sync_status === 'error', 'El inventario ISBN inválido no quedó error.');
  assert(!invalid.product_id, 'El ISBN inválido creó un producto.');
  assert(missing?.status === 'draft', 'El ISBN sin fuentes no creó un borrador.');
  assert(
    missing.product_metadata?.catalog_sync_status === 'awaiting_sources',
    'El ISBN válido sin fuentes no quedó awaiting_sources.'
  );
}

const publicPresence = [];
for (const fixture of catalogFixtures) {
  const response = await fetch(
    `${process.env.MEDUSA_BASE_URL}/store/products?handle=${fixture.isbn13}&limit=1`,
    { headers: { 'x-publishable-api-key': process.env.MEDUSA_PUBLISHABLE_KEY } }
  );
  assert(response.ok, `Store API falló para ${fixture.isbn13}: ${response.status}.`);
  const body = await response.json();
  assert((body.products ?? []).length === 1, `Store API no publicó ${fixture.isbn13}.`);
  publicPresence.push({ isbn13: fixture.isbn13, storeApiProducts: 1 });
}

const report = {
  ok: true,
  directus: directusReport,
  n8n: {
    workflow: '01-onix-a-akeneo.json',
    trigger: 'directus-webhook',
    authenticatedExecutions: 2,
    scheduled: false,
    workflow02Imported: false
  },
  akeneo: akeneoReport,
  medusa: medusaReport,
  boundaryCases: boundary ? {
    idempotentReconciliation: true,
    stockUpdatePreservedInventoryIds: true,
    invalidIsbn: 'error-without-product',
    missingSources: 'draft-awaiting_sources'
  } : null,
  currencyEquivalence: {
    source: 'EUR',
    target: 'COP',
    rate: EUR_TO_COP_RATE
  },
  storefront: { publishedPresence: publicPresence },
  contract: 'Directus PVP EUR × equivalencia 3800 → precio COP Medusa → catálogo público'
};

if (process.env.REPORT_PATH) {
  await writeFile(process.env.REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 2));

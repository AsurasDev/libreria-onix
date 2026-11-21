import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  CURRENCY,
  attributes,
  family,
  localeOf,
  mergeFamilyAttributes,
  retiredAttributeCodes
} from '../../src/akeneo-catalog.mjs';
import {
  canonicalBooks,
  canonicalIsbns,
  coverResourceForFile
} from '../../src/catalog-fixtures.mjs';
import { canonicalAssetDefinitions, ensureCanonicalAssets } from '../../src/catalog-assets.mjs';
import { toAkeneoProduct } from '../../src/akeneo-mapping.mjs';
import { upsertCanonicalBook } from '../../src/sample-data.mjs';

test('el catálogo canónico fija cinco ISBN y su único PVP España', () => {
  assert.deepEqual(canonicalIsbns, [
    '9797553066508', '9799514106193', '9794436873628',
    '9794873489222', '9790074582601'
  ]);
  assert.deepEqual(canonicalBooks.map((book) => book.pvpSpain), [14.90, 16.90, 13.50, 18.90, 15.50]);
  assert.equal(CURRENCY, 'EUR');
  for (const book of canonicalBooks) {
    assert.deepEqual(book.price, {
      amount: book.pvpSpain,
      currency: 'EUR',
      type: '02',
      territoryType: 'country',
      territoryCode: 'ES'
    });
  }
});

test('los locales Akeneo conservan idiomas conocidos y usan español como fallback', () => {
  assert.equal(localeOf('eng'), 'en_US');
  assert.equal(localeOf('spa'), 'es_ES');
  assert.equal(localeOf('zzz'), 'es_ES');
});

test('los recursos de portada usan modo imagen y enlazan directus_files', () => {
  assert.deepEqual(coverResourceForFile({
    bookId: 'book-1', fileId: 'file-1',
    assetUrl: 'https://directus.test/assets/file-1', title: 'Atlas'
  }), {
    book_id: 'book-1', file_id: 'file-1', content_type: '01', resource_mode: '03',
    content_audience: '00', caption: 'Portada de Atlas', resource_format: '02',
    file_format: 'D502', resource_url: 'https://directus.test/assets/file-1'
  });
});

test('cada libro produce portada, foto, logo y PDF cargables en MinIO', async () => {
  for (const book of canonicalBooks) {
    const definitions = canonicalAssetDefinitions(book);
    assert.deepEqual(definitions.map((asset) => asset.key), [
      'cover', 'author', 'publisher', 'sample'
    ]);
    assert.deepEqual(definitions.map((asset) => asset.type), [
      'image/svg+xml', 'image/svg+xml', 'image/svg+xml', 'application/pdf'
    ]);
    assert.match(definitions[0].data.toString('utf8'), /^<svg/);
    assert.match(definitions[3].data.toString('ascii'), /^%PDF-1\.4/);
    assert.match(definitions[3].data.toString('ascii'), /%%EOF\n$/);
  }

  const uploads = [];
  const client = {
    async request(path) {
      assert.match(path, /^\/files\?/);
      return { data: [] };
    },
    async uploadFile(payload) {
      uploads.push(payload);
      return { id: `file-${uploads.length}`, storage: 's3', type: payload.contentType };
    },
    assetUrl(id) {
      return `https://directus.test/assets/${id}`;
    }
  };
  const assets = await ensureCanonicalAssets(client, canonicalBooks[0]);
  assert.equal(uploads.length, 4);
  assert.equal(assets.cover.url, 'https://directus.test/assets/file-1');
  assert.equal(assets.sample.type, 'application/pdf');
  assert.equal(uploads.every((upload) => upload.metadata.tags.includes('LIBRERIA-ONIX')), true);
});

test('los assets existentes recuperan el tag de auditoría si un lote antiguo no lo guardó', async () => {
  const patches = [];
  let findCount = 0;
  const client = {
    async request(path, options = {}) {
      if (path.startsWith('/files?')) {
        findCount += 1;
        return { data: [{
          id: `legacy-${findCount}`,
          storage: 's3',
          title: `legacy-${findCount}`,
          tags: [],
          description: null
        }] };
      }
      if (path.startsWith('/files/') && options.method === 'PATCH') {
        patches.push({ path, body: options.body });
        return { data: options.body };
      }
      throw new Error(`Petición inesperada: ${path}`);
    },
    assetUrl(id) {
      return `https://directus.test/assets/${id}`;
    }
  };

  await ensureCanonicalAssets(client, canonicalBooks[0]);

  assert.equal(patches.length, 4);
  assert.equal(patches.every(({ body }) => body.tags.includes('LIBRERIA-ONIX')), true);
  assert.equal(patches.every(({ body }) => body.tags.includes(canonicalBooks[0].isbn13)), true);
});

test('Akeneo solo recibe la referencia de portada y no medios de autor/editorial', () => {
  const previousPublicUrl = process.env.DIRECTUS_PUBLIC_URL;
  process.env.DIRECTUS_PUBLIC_URL = 'https://directus.test';
  try {
    const { product } = toAkeneoProduct({
      isbn13: canonicalBooks[0].isbn13,
      gtin13: canonicalBooks[0].isbn13,
      identity_key: canonicalBooks[0].identityKey,
      title: canonicalBooks[0].title,
      subtitle: canonicalBooks[0].subtitle,
      product_form: 'BA',
      edition_type: 'NED',
      edition_number: '1',
      edition_statement: 'Primera edición',
      publishing_status: '04',
      page_count: canonicalBooks[0].pageCount,
      active: true,
      resources: [{ content_type: '01', file_id: 'cover-file', resource_url: null }],
      contributors: [{ role_code: 'A01', display_name: canonicalBooks[0].author, is_primary: true }],
      publishers: [{ publishing_role: '01', name: canonicalBooks[0].publisher }],
      subjects: canonicalBooks[0].subjects.map((subject_code) => ({
        scheme_identifier: '93', subject_code
      })),
      values: [{
        value_group: 'sales_right', qualifier_code: 'country', value_code: 'ES', included: true
      }],
      prices: [{
        amount: canonicalBooks[0].pvpSpain,
        price_type: '02',
        currency_code: 'EUR',
        applies_to_spain: true
      }],
      texts: [{ text_type: '03', content: canonicalBooks[0].description, language_code: 'spa' }],
      series: [], works: [], related: []
    });

    assert.equal(product.values.onix_cover_url[0].data, 'https://directus.test/assets/cover-file');
    assert.deepEqual(product.values.onix_price[0].data, [{ amount: '14.9', currency: 'EUR' }]);
    for (const retired of retiredAttributeCodes) {
      assert.equal(Object.hasOwn(product.values, retired), false, `${retired} no debe proyectarse`);
    }
  } finally {
    if (previousPublicUrl === undefined) delete process.env.DIRECTUS_PUBLIC_URL;
    else process.env.DIRECTUS_PUBLIC_URL = previousPublicUrl;
  }
});

test('el libro canónico migra un lote legacy buscándolo por ISBN', async () => {
  const calls = [];
  const client = {
    async request(path, options = {}) {
      calls.push({ path, options });
      if (path.startsWith('/items/books?')) return { data: [{ id: 'legacy-book' }] };
      if (path === '/items/books/legacy-book' && options.method === 'PATCH') {
        return { data: { id: 'legacy-book', ...options.body } };
      }
      throw new Error(`Petición inesperada: ${path}`);
    }
  };

  const migrated = await upsertCanonicalBook(client, canonicalBooks[0]);
  const lookup = new URL(calls[0].path, 'https://directus.test');
  assert.equal(lookup.searchParams.get('filter[isbn13][_eq]'), canonicalBooks[0].isbn13);
  assert.equal(lookup.searchParams.has('filter[identity_key][_eq]'), false);
  assert.equal(calls[1].options.method, 'PATCH');
  assert.equal(migrated.id, 'legacy-book');
  assert.equal(migrated.identity_key, canonicalBooks[0].identityKey);
  assert.equal(calls.some(({ options }) => options.method === 'POST'), false);
});

test('Akeneo reconstruye la portada y proyecta solo PVP 02/EUR/ES', () => {
  const previousPublicUrl = process.env.DIRECTUS_PUBLIC_URL;
  process.env.DIRECTUS_PUBLIC_URL = 'https://directus.production.test/';
  try {
    const { product } = toAkeneoProduct({
      isbn13: canonicalBooks[0].isbn13,
      gtin13: canonicalBooks[0].isbn13,
      identity_key: canonicalBooks[0].identityKey,
      title: canonicalBooks[0].title,
      active: true,
      resources: [{
        content_type: '01',
        file_id: 'directus-cover',
        resource_url: 'https://storefront.test/e2e/catalog/legacy.jpg'
      }],
      contributors: [], publishers: [], subjects: [], values: [], texts: [],
      series: [], works: [], related: [],
      prices: [
        { amount: '14.90', price_type: '02', currency_code: 'EUR', applies_to_spain: true },
        { amount: '69000', price_type: '02', currency_code: 'COP', applies_to_spain: true },
        { amount: '12.00', price_type: '01', currency_code: 'EUR', applies_to_spain: true },
        { amount: '10.00', price_type: '02', currency_code: 'EUR', applies_to_spain: false }
      ]
    });

    assert.equal(
      product.values.onix_cover_url[0].data,
      'https://directus.production.test/assets/directus-cover'
    );
    assert.deepEqual(product.values.onix_price[0].data, [{ amount: '14.90', currency: 'EUR' }]);
  } finally {
    if (previousPublicUrl === undefined) delete process.env.DIRECTUS_PUBLIC_URL;
    else process.env.DIRECTUS_PUBLIC_URL = previousPublicUrl;
  }
});

test('Akeneo recibe una colección vacía para retirar precios heredados', () => {
  const { product } = toAkeneoProduct({
    isbn13: canonicalBooks[0].isbn13,
    title: canonicalBooks[0].title,
    active: true,
    resources: [], contributors: [], publishers: [], subjects: [], values: [], texts: [],
    series: [], works: [], related: [],
    prices: [{ amount: '69000', price_type: '02', currency_code: 'COP', applies_to_spain: true }]
  });

  assert.deepEqual(product.values.onix_price[0].data, []);
  assert.equal(product.values.onix_cover_url[0].data, null);
});

test('la familia retira medios obsoletos y preserva extensiones comerciales', () => {
  const codes = new Set(attributes.map((attribute) => attribute.code));
  for (const retired of retiredAttributeCodes) assert.equal(codes.has(retired), false);
  assert.equal(codes.has('onix_cover_url'), true);
  assert.deepEqual(
    mergeFamilyAttributes([...family.attributes, ...retiredAttributeCodes, 'marketing_copy']),
    [...family.attributes, 'marketing_copy']
  );
});

test('el canal Akeneo conserva únicamente EUR y retira COP/USD heredados', async () => {
  const source = await readFile(
    new URL('../../scripts/sync-akeneo-structure.mjs', import.meta.url),
    'utf8'
  );
  assert.match(source, /const currencies = \[CURRENCY\]/);
  assert.doesNotMatch(source, /channel\.currencies[^\n]*CURRENCY/);
});

test('ISBN sin bibliografía se proyecta desactivado mientras permanece en draft', () => {
  const book={isbn13:'9790000000018',catalog_status:'draft',active:true,
    title:null,product_form:null,contributors:[],publishers:[],subjects:[],values:[],prices:[],texts:[],resources:[],series:[],works:[],related:[]};
  const {product}=toAkeneoProduct(book);
  assert.equal(product.identifier,book.isbn13);
  assert.equal(product.enabled,false);
  assert.equal(product.values.onix_title,undefined);
  assert.equal(product.values.onix_product_form,undefined);
  assert.equal(toAkeneoProduct({...book,catalog_status:'published'}).product.enabled,true);
  assert.equal(toAkeneoProduct({...book,catalog_status:'published',active:false}).product.enabled,false);
});

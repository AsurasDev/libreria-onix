import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { catalogFixtures } from '../fixtures/catalog.mjs';

const seed = JSON.parse(await readFile(
  process.env.SEED_REPORT_PATH ?? '/runtime/directus-seed.json', 'utf8'
));
const slug = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const products = catalogFixtures.map((fixture, index) => {
  const files = seed.find((entry) => entry.isbn13 === fixture.isbn13)?.assets;
  if (!files) throw new Error(`Faltan assets Directus para ${fixture.isbn13}.`);
  return {
    id: `prod_contract_${index + 1}`,
    handle: fixture.isbn13,
    title: fixture.title,
    subtitle: fixture.subtitle,
    description: fixture.description,
    thumbnail: files.cover.assetUrl,
    metadata: {
      catalog_sync_status: 'ready',
      isbn: fixture.isbn13,
      author: fixture.author.displayName,
      publisher: fixture.publisher,
      year: 2026,
      country: 'CO',
      pages: fixture.pageCount,
      genre: fixture.genre,
      collection_slug: fixture.collectionSlug,
      subjects: fixture.subjects.map((subject) => subject.code),
      format: 'Libro impreso',
      lang: 'Español',
      weight: fixture.weight,
      height: 230,
      width: 150,
      edition_statement: 'Primera edición de prueba',
      audience: 'General',
      sales_territory: [fixture.price.territory],
      source_price: fixture.price
    },
    categories: [
      { id: `author_${index + 1}`, handle: slug(fixture.author.displayName) },
      { id: `publisher_${index + 1}`, handle: slug(fixture.publisher) }
    ],
    variants: [{
      id: `variant_contract_${index + 1}`,
      sku: fixture.isbn13,
      inventory_quantity: fixture.stock,
      calculated_price: {
        calculated_amount: fixture.frontendPriceCop,
        original_amount: fixture.frontendPriceCop,
        currency_code: 'cop'
      }
    }]
  };
});

const authorCategories = catalogFixtures.map((fixture, index) => ({
  id: `author_${index + 1}`,
  name: fixture.author.displayName,
  handle: slug(fixture.author.displayName),
  parent_category: { handle: 'autores' },
  metadata: {
    country: 'CO', born: 1980 + index, bio: fixture.author.biography,
    image: seed[index].assets.author.assetUrl
  }
}));
const publisherCategories = catalogFixtures.map((fixture, index) => ({
  id: `publisher_${index + 1}`,
  name: fixture.publisher,
  handle: slug(fixture.publisher),
  parent_category: { handle: 'editoriales' },
  metadata: {
    city: 'Bogotá, CO', since: 2010 + index, type: 'Editorial independiente',
    blurb: `Catálogo de prueba de ${fixture.publisher}.`,
    logo: seed[index].assets.publisher.assetUrl
  }
}));

const send = (response, status, body) => {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*'
  });
  response.end(JSON.stringify(body));
};

createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (url.pathname === '/health') return send(response, 200, { ok: true });
  if (url.pathname === '/store') return send(response, 200, { store: { id: 'store_contract', metadata: {} } });
  if (url.pathname === '/store/regions') {
    return send(response, 200, {
      regions: [{
        id: 'reg_co', name: 'Colombia', currency_code: 'cop',
        countries: [{ iso_2: 'co', display_name: 'Colombia' }]
      }]
    });
  }
  if (url.pathname === '/store/regions/reg_co') {
    return send(response, 200, {
      region: { id: 'reg_co', name: 'Colombia', currency_code: 'cop', countries: [{ iso_2: 'co' }] }
    });
  }
  if (url.pathname === '/store/products') {
    const handle = url.searchParams.get('handle');
    const categoryIds = url.searchParams.getAll('category_id');
    const filtered = products.filter((product) => (
      (!handle || product.handle === handle)
      && (!categoryIds.length || product.categories.some((category) => categoryIds.includes(category.id)))
    ));
    return send(response, 200, { products: filtered, count: filtered.length, offset: 0, limit: 200 });
  }
  if (url.pathname === '/store/product-categories') {
    const handle = url.searchParams.get('handle');
    const all = [...authorCategories, ...publisherCategories];
    const filtered = handle ? all.filter((category) => category.handle === handle) : all;
    return send(response, 200, { product_categories: filtered, count: filtered.length });
  }
  if (url.pathname === '/store/collections') {
    return send(response, 200, { collections: [], count: 0 });
  }
  return send(response, 404, { message: `Contract API: ${url.pathname} no implementado.` });
}).listen(Number(process.env.PORT ?? 9000), '0.0.0.0', () => {
  console.log('Storefront contract API lista.');
});

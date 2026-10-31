import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf'
};

const fixtureAssetPath = (relativePath) => relativePath.startsWith('samples/')
  ? new URL(`../../fixtures/catalog-assets/${relativePath}`, import.meta.url)
  : new URL(
    `../../fixtures/catalog-assets/${relativePath}`,
    import.meta.url
  );

export async function loginDirectus(page, { url, email, password }) {
  await page.goto(`${url}/admin/login`);
  if (!page.url().includes('/admin/login')) {
    throw new Error('La prueba esperaba un contexto nuevo para capturar el token de Directus.');
  }
  const loginInputs = page.locator('input');
  await loginInputs.nth(0).fill(email);
  await loginInputs.nth(1).fill(password);
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => (
      candidate.request().method() === 'POST'
      && new URL(candidate.url()).pathname === '/auth/login'
    )),
    page.waitForURL((current) => !current.pathname.includes('/login')),
    page.getByRole('button', { name: 'Iniciar Sesión' }).click()
  ]);
  if (!response.ok()) throw new Error(`Login Directus: ${response.status()}`);
}

export async function createDirectusBook(page, url, book) {
  await page.goto(`${url}/admin/content/books/+`);
  const textInputs = page.locator('main input[type="text"]');
  await expect(textInputs.nth(0)).toBeVisible();
  await textInputs.nth(0).fill(book.identityKey);
  await textInputs.nth(1).fill(book.recordReference);
  await textInputs.nth(2).fill(book.isbn13);
  await textInputs.nth(3).fill(book.isbn13);
  await textInputs.nth(4).fill(book.title);
  await textInputs.nth(5).fill(book.subtitle);

  const productFormatInput = page.getByPlaceholder('Buscar por descripción').first();
  await page.locator('div.v-input.has-click').filter({ has: productFormatInput }).first().click();
  const bookFormat = page.getByRole('button', { name: 'Libro', exact: true });
  await expect(bookFormat).toBeVisible();
  await bookFormat.click();

  const active = page.getByRole('checkbox', { name: /Habilitado/i });
  if (await active.getAttribute('aria-pressed') !== 'true') await active.click();
  await expect(active).toHaveAttribute('aria-pressed', 'true');

  const [response] = await Promise.all([
    page.waitForResponse((candidate) => (
      candidate.request().method() === 'POST'
      && new URL(candidate.url()).pathname === '/items/books'
    )),
    page.waitForURL((current) => (
      current.pathname === '/admin/content/books'
      || /\/admin\/content\/books\/[0-9a-f-]+$/i.test(current.pathname)
    )),
    page.getByRole('button', { name: /Guardar|Save/i }).click()
  ]);
  if (!response.ok()) throw new Error(`Crear libro Directus: ${response.status()}`);
  return {
    id: (await response.json()).data.id,
    authorization: response.request().headers().authorization ?? null
  };
}

async function createItem(page, url, authorization, collection, payload) {
  return page.evaluate(async ({ baseUrl, authHeader, itemCollection, itemPayload }) => {
    const response = await fetch(`${baseUrl}/items/${itemCollection}`, {
      method: 'POST',
      headers: {
        ...(authHeader ? { Authorization: authHeader } : {}),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(itemPayload)
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(`Crear ${itemCollection}: HTTP ${response.status} ${JSON.stringify(body)}`);
    }
    return body.data;
  }, {
    baseUrl: url,
    authHeader: authorization,
    itemCollection: collection,
    itemPayload: payload
  });
}

async function updateItem(page, url, authorization, collection, id, payload) {
  return page.evaluate(async ({ baseUrl, authHeader, itemCollection, itemId, itemPayload }) => {
    const response = await fetch(`${baseUrl}/items/${itemCollection}/${itemId}`, {
      method: 'PATCH',
      headers: {
        ...(authHeader ? { Authorization: authHeader } : {}),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(itemPayload)
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(`Actualizar ${itemCollection}: HTTP ${response.status} ${JSON.stringify(body)}`);
    }
    return body.data;
  }, {
    baseUrl: url,
    authHeader: authorization,
    itemCollection: collection,
    itemId: id,
    itemPayload: payload
  });
}

async function updateFile(page, url, authorization, id, payload) {
  return page.evaluate(async ({ baseUrl, authHeader, fileId, filePayload }) => {
    const response = await fetch(`${baseUrl}/files/${fileId}`, {
      method: 'PATCH',
      headers: {
        ...(authHeader ? { Authorization: authHeader } : {}),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(filePayload)
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(`Actualizar directus_files: HTTP ${response.status} ${JSON.stringify(body)}`);
    }
    return body.data;
  }, { baseUrl: url, authHeader: authorization, fileId: id, filePayload: payload });
}

async function uploadManagedAsset(
  page,
  url,
  authorization,
  relativePath,
  title,
  isbn13,
  assetType
) {
  const path = fixtureAssetPath(relativePath);
  const filename = basename(path.pathname);
  const mimeType = MIME_TYPES[extname(filename).toLowerCase()] ?? 'application/octet-stream';
  const response = await page.context().request.post(`${url}/files`, {
    headers: authorization ? { Authorization: authorization } : {},
    multipart: {
      title: `LIBRERIA-ONIX: ${title}`,
      file: { name: filename, mimeType, buffer: await readFile(path) }
    }
  });
  const body = await response.json().catch(() => null);
  if (!response.ok()) {
    throw new Error(`Subir ${filename}: HTTP ${response.status()} ${JSON.stringify(body)}`);
  }
  const asset = body.data;
  await updateFile(page, url, authorization, asset.id, {
    tags: ['LIBRERIA-ONIX', isbn13, assetType]
  });
  const assetUrl = `${url}/assets/${asset.id}`;
  const anonymous = await fetch(assetUrl, { redirect: 'manual' });
  const servedType = anonymous.headers.get('content-type')?.split(';')[0];
  if (!anonymous.ok || servedType !== mimeType) {
    throw new Error(`Directus no sirvió ${asset.id} con MIME ${mimeType} (${anonymous.status}, ${servedType}).`);
  }
  return {
    fileId: asset.id,
    storage: asset.storage,
    objectKey: asset.filename_disk,
    filename: asset.filename_download,
    mimeType: asset.type,
    assetUrl,
    directusStatus: anonymous.status,
    directusContentType: servedType,
    tags: ['LIBRERIA-ONIX', isbn13, assetType]
  };
}

export async function createDirectusBookDetails(page, url, authorization, book, bookId) {
  await page.evaluate(async ({ baseUrl, authHeader, id, payload }) => {
    const response = await fetch(`${baseUrl}/items/books/${id}`, {
      method: 'PATCH',
      headers: {
        ...(authHeader ? { Authorization: authHeader } : {}),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      throw new Error(`Completar books: HTTP ${response.status} ${await response.text()}`);
    }
  }, {
    baseUrl: url,
    authHeader: authorization,
    id: bookId,
    payload: {
      page_count: book.pageCount,
      product_form_description: book.format,
      edition_type: book.editionType,
      edition_number: book.editionNumber,
      edition_statement: book.editionStatement,
      publishing_status: '04'
    }
  });

  const contributor = await createItem(page, url, authorization, 'contributors', {
    contributor_type: 'person',
    display_name: book.author.displayName,
    names_before_key: book.author.namesBeforeKey,
    key_names: book.author.keyNames,
    name_identifier_type: '01',
    name_identifier_scheme: 'ONIX E2E',
    name_identifier: `${book.recordReference}:AUTHOR`
  });
  await createItem(page, url, authorization, 'book_contributors', {
    book_id: bookId,
    contributor_id: contributor.id,
    role_code: 'A01',
    sequence_number: 1,
    is_primary: true,
    biography: book.author.biography
  });

  const publisher = await createItem(page, url, authorization, 'organizations', {
    name: book.publisher,
    name_identifier_type: '01',
    name_identifier_scheme: 'ONIX E2E',
    name_identifier: `${book.recordReference}:PUBLISHER`
  });
  await createItem(page, url, authorization, 'book_organizations', {
    book_id: bookId,
    organization_id: publisher.id,
    publishing_role: '01'
  });

  const subjectIds = [];
  for (let index = 0; index < book.subjects.length; index += 1) {
    const subject = book.subjects[index];
    const created = await createItem(page, url, authorization, 'book_subjects', {
      book_id: bookId,
      scheme_identifier: '93',
      scheme_version: '1.6',
      subject_code: subject.code,
      heading_text: subject.heading,
      is_main: index === 0
    });
    subjectIds.push(created.id);
  }

  const text = await createItem(page, url, authorization, 'text_contents', {
    book_id: bookId,
    text_type: '03',
    content_audience: '00',
    language_code: 'spa',
    text_format: '07',
    content: book.sourceDescription,
    sequence_number: 1
  });

  const bookValueIds = [];
  const values = [
    { value_group: 'language', value_code: book.languageCode, sequence_number: 1 },
    {
      value_group: 'date', value_type: '01', normalized_date: book.publicationDate,
      sequence_number: 1
    },
    {
      value_group: 'measure', value_type: '01', value_number: book.height,
      value_unit: 'mm', sequence_number: 1
    },
    {
      value_group: 'measure', value_type: '02', value_number: book.width,
      value_unit: 'mm', sequence_number: 2
    },
    {
      value_group: 'measure', value_type: '08', value_number: book.weight,
      value_unit: 'g', sequence_number: 3
    },
    {
      value_group: 'sales_right', qualifier_code: 'country', value_code: book.countryCode,
      included: true, sequence_number: 1
    },
    { value_group: 'audience', value_code: book.audienceCode, sequence_number: 1 }
  ];
  for (const payload of values) {
    const created = await createItem(page, url, authorization, 'book_values', {
      book_id: bookId,
      ...payload
    });
    bookValueIds.push(created.id);
  }

  const assets = {
    cover: await uploadManagedAsset(
      page, url, authorization, book.coverAssetPath, `Portada de ${book.title}`,
      book.isbn13, 'cover'
    ),
    author: await uploadManagedAsset(
      page, url, authorization, book.author.assetPath, `Foto de ${book.author.displayName}`,
      book.isbn13, 'author'
    ),
    publisher: await uploadManagedAsset(
      page, url, authorization, book.publisherAssetPath, `Logo de ${book.publisher}`,
      book.isbn13, 'publisher'
    ),
    sample: await uploadManagedAsset(
      page, url, authorization, book.sampleAssetPath, `Muestra de ${book.title}`,
      book.isbn13, 'sample-pdf'
    )
  };
  book.coverUrl = assets.cover.assetUrl;
  book.author.imageUrl = assets.author.assetUrl;
  book.publisherLogoUrl = assets.publisher.assetUrl;
  await updateItem(page, url, authorization, 'contributors', contributor.id, {
    image_file: assets.author.fileId
  });
  await updateItem(page, url, authorization, 'organizations', publisher.id, {
    logo_file: assets.publisher.fileId
  });

  const resourceIds = [];
  for (const resource of [
    { content_type: '01', resource_url: book.coverUrl, caption: `Portada de ${book.title}` },
    {
      content_type: '04', resource_url: book.author.imageUrl,
      caption: `Foto de ${book.author.displayName}`
    },
    {
      content_type: '09', resource_url: book.publisherLogoUrl,
      caption: `Logo de ${book.publisher}`
    },
    {
      content_type: '15', resource_url: assets.sample.assetUrl,
      caption: `Muestra de ${book.title}`
    }
  ]) {
    const created = await createItem(page, url, authorization, 'supporting_resources', {
      book_id: bookId,
      file_id: resource.content_type === '01' ? assets.cover.fileId : (
        resource.content_type === '04' ? assets.author.fileId : (
          resource.content_type === '09' ? assets.publisher.fileId : assets.sample.fileId
        )
      ),
      resource_mode: resource.content_type === '15' ? '04' : '03',
      resource_format: '02',
      ...(resource.content_type === '15' ? { file_format: 'E107' } : {}),
      ...(['01', '04'].includes(resource.content_type) ? { file_format: 'D502' } : {}),
      ...resource
    });
    resourceIds.push(created.id);
  }

  const supply = await createItem(page, url, authorization, 'book_supplies', {
    book_id: bookId,
    supplier_role: '03',
    market_status: '04',
    availability: '21',
    order_time_days: 2
  });
  const price = await createItem(page, url, authorization, 'prices', {
    book_supply_id: supply.id,
    price_type: book.price.type,
    amount: book.price.amount,
    currency_code: book.price.currency,
    tax_type: '01',
    tax_rate: 0,
    tax_amount: 0,
    tax_included: true
  });
  const priceTerritory = await createItem(page, url, authorization, 'price_territories', {
    price_id: price.id,
    territory_type: 'country',
    territory_code: book.price.territory,
    included: true
  });

  return {
    bookId,
    contributorId: contributor.id,
    publisherId: publisher.id,
    bookValueIds,
    resourceIds,
    assets,
    subjectIds,
    textId: text.id,
    supplyId: supply.id,
    priceId: price.id,
    priceTerritoryId: priceTerritory.id
  };
}

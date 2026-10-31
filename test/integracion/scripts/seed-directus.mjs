import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { clientFromEnvironment } from '../../../apps/catalogo-libros/src/directus-client.mjs';
import { catalogFixtures } from '../fixtures/catalog.mjs';

const client = clientFromEnvironment();
await client.login();

const create = async (collection, body) => (
  await client.request(`/items/${collection}`, { method: 'POST', body })
).data;

const mimeType = (path) => ({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf'
}[extname(path).toLowerCase()] ?? 'application/octet-stream');

const upload = async (assetPath, title, isbn13, assetType) => {
  const filename = assetPath.split('/').at(-1);
  const file = await client.uploadFile({
    data: await readFile(`/app/fixtures/catalog-assets/${assetPath}`),
    filename,
    contentType: mimeType(assetPath),
    title: `LIBRERIA-ONIX: ${title}`
  });
  await client.request(`/files/${file.id}`, {
    method: 'PATCH',
    body: { tags: ['LIBRERIA-ONIX', isbn13, assetType] }
  });
  const url = client.assetUrl(file.id);
  const anonymous = await fetch(url, { redirect: 'manual' });
  if (
    !anonymous.ok
    || anonymous.headers.get('content-type')?.split(';')[0] !== mimeType(assetPath)
  ) {
    throw new Error(`Directus no sirvió ${file.id} con su MIME: HTTP ${anonymous.status}.`);
  }
  const minioEndpoint = process.env.MINIO_INTERNAL_URL;
  const minioBucket = process.env.MINIO_BUCKET;
  let minioDirectStatus = null;
  if (minioEndpoint && minioBucket) {
    const direct = await fetch(
      `${minioEndpoint.replace(/\/$/, '')}/${minioBucket}/${encodeURIComponent(file.filename_disk)}`,
      { redirect: 'manual' }
    );
    minioDirectStatus = direct.status;
    if (![401, 403, 404].includes(direct.status)) {
      throw new Error(`El objeto MinIO ${file.filename_disk} es público: HTTP ${direct.status}.`);
    }
  }
  return {
    fileId: file.id,
    storage: file.storage,
    objectKey: file.filename_disk,
    filename: file.filename_download,
    mimeType: file.type,
    assetUrl: url,
    directusStatus: anonymous.status,
    directusContentType: anonymous.headers.get('content-type'),
    minioDirectStatus
  };
};

const seeded = [];
for (let index = 0; index < catalogFixtures.length; index += 1) {
  const fixture = catalogFixtures[index];
  const sequence = String(index + 1).padStart(2, '0');
  const identityKey = `LOCAL-N8N-E2E-${sequence}`;
  const book = await create('books', {
    identity_key: identityKey,
    record_reference: identityKey,
    isbn13: fixture.isbn13,
    gtin13: fixture.isbn13,
    title: fixture.title,
    subtitle: fixture.subtitle,
    product_form: 'BA',
    product_form_description: 'Libro impreso',
    edition_type: 'NED',
    edition_number: 1,
    edition_statement: 'Primera edición',
    publishing_status: '04',
    page_count: fixture.pageCount,
    active: true
  });

  const assets = {
    cover: await upload(
      fixture.coverAssetPath, `Portada de ${fixture.title}`, fixture.isbn13, 'cover'
    ),
    author: await upload(
      fixture.author.assetPath, `Foto de ${fixture.author.displayName}`, fixture.isbn13, 'author'
    ),
    publisher: await upload(
      fixture.publisherAssetPath, `Logo de ${fixture.publisher}`, fixture.isbn13, 'publisher'
    ),
    sample: await upload(
      fixture.sampleAssetPath, `Muestra de ${fixture.title}`, fixture.isbn13, 'sample-pdf'
    )
  };
  const author = await create('contributors', {
    contributor_type: 'person',
    display_name: fixture.author.displayName,
    names_before_key: fixture.author.namesBeforeKey,
    key_names: fixture.author.keyNames,
    image_file: assets.author.fileId
  });
  await create('book_contributors', {
    book_id: book.id,
    contributor_id: author.id,
    role_code: 'A01',
    sequence_number: 1,
    is_primary: true,
    biography: fixture.author.biography
  });

  const publisher = await create('organizations', {
    name: fixture.publisher,
    logo_file: assets.publisher.fileId
  });
  await create('book_organizations', {
    book_id: book.id,
    organization_id: publisher.id,
    publishing_role: '01'
  });

  for (let subjectIndex = 0; subjectIndex < fixture.subjects.length; subjectIndex += 1) {
    const subject = fixture.subjects[subjectIndex];
    await create('book_subjects', {
      book_id: book.id,
      scheme_identifier: '93',
      scheme_version: '1.6',
      subject_code: subject.code,
      heading_text: subject.heading,
      is_main: subjectIndex === 0
    });
  }

  await create('text_contents', {
    book_id: book.id,
    text_type: '03',
    content_audience: '00',
    language_code: 'spa',
    text_format: '07',
    content: fixture.sourceDescription,
    sequence_number: 1
  });

  for (const value of [
    { value_group: 'language', value_code: 'spa', sequence_number: 1 },
    {
      value_group: 'date', value_type: '01', normalized_date: '2026-08-19',
      sequence_number: 1
    },
    {
      value_group: 'measure', value_type: '01', value_number: 230,
      value_unit: 'mm', sequence_number: 1
    },
    {
      value_group: 'measure', value_type: '02', value_number: 150,
      value_unit: 'mm', sequence_number: 2
    },
    {
      value_group: 'measure', value_type: '08', value_number: fixture.weight,
      value_unit: 'g', sequence_number: 3
    },
    {
      value_group: 'sales_right', qualifier_code: 'country', value_code: 'CO',
      included: true, sequence_number: 1
    },
    { value_group: 'audience', value_code: '01', sequence_number: 1 }
  ]) {
    await create('book_values', { book_id: book.id, ...value });
  }

  for (const resource of [
    { file: assets.cover, type: '01', mode: '03', caption: `Portada de ${fixture.title}` },
    { file: assets.author, type: '04', mode: '03', caption: `Foto de ${fixture.author.displayName}` },
    { file: assets.publisher, type: '09', mode: '03', caption: `Logo de ${fixture.publisher}` },
    { file: assets.sample, type: '15', mode: '04', caption: `Muestra de ${fixture.title}` }
  ]) {
    await create('supporting_resources', {
      book_id: book.id,
      file_id: resource.file.fileId,
      content_type: resource.type,
      resource_mode: resource.mode,
      resource_format: '02',
      ...(resource.file.mimeType === 'image/jpeg' ? { file_format: 'D502' } : {}),
      ...(resource.file.mimeType === 'application/pdf' ? { file_format: 'E107' } : {}),
      resource_url: resource.file.assetUrl,
      caption: resource.caption
    });
  }

  const supply = await create('book_supplies', {
    book_id: book.id,
    supplier_role: '03',
    market_status: '04',
    availability: '21',
    order_time_days: 2
  });
  const price = await create('prices', {
    book_supply_id: supply.id,
    price_type: fixture.price.type,
    amount: fixture.price.amount,
    currency_code: fixture.price.currency,
    tax_type: '01',
    tax_rate: 0,
    tax_amount: 0,
    tax_included: true
  });
  await create('price_territories', {
    price_id: price.id,
    territory_type: 'country',
    territory_code: fixture.price.territory,
    included: true
  });

  seeded.push({
    isbn13: fixture.isbn13,
    identityKey,
    bookId: book.id,
    authorId: author.id,
    publisherId: publisher.id,
    stock: fixture.stock,
    price: fixture.price,
    assets
  });
}

if (process.env.SEED_REPORT_PATH) {
  await writeFile(process.env.SEED_REPORT_PATH, `${JSON.stringify(seeded, null, 2)}\n`, 'utf8');
}
console.log(JSON.stringify({ source: 'directus', books: seeded }, null, 2));

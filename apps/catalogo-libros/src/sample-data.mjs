import { ensureCanonicalAssets } from './catalog-assets.mjs';
import { canonicalBooks, coverResourceForFile } from './catalog-fixtures.mjs';

const eqFilter = (filter, fields = 'id') => {
  const params = new URLSearchParams({ limit: '100', fields });
  for (const [field, value] of Object.entries(filter)) {
    params.set(`filter[${field}][_eq]`, String(value));
  }
  return params;
};

async function upsert(client, collection, filter, payload) {
  const result = await client.request(`/items/${collection}?${eqFilter(filter)}`);
  const existing = result.data[0];
  if (existing) {
    return (await client.request(`/items/${collection}/${existing.id}`, {
      method: 'PATCH', body: payload
    })).data;
  }
  return (await client.request(`/items/${collection}`, { method: 'POST', body: payload })).data;
}

/**
 * El ISBN es la identidad comercial estable del catálogo. Producción conserva
 * lotes históricos cuyo `identity_key` incluye el identificador de la prueba;
 * buscarlos por esa clave intentaría crear un segundo registro y chocaría con
 * el índice único de `books.isbn13`.
 */
export async function upsertCanonicalBook(client, fixture) {
  return upsert(client, 'books', { isbn13: fixture.isbn13 }, {
    identity_key: fixture.identityKey,
    record_reference: fixture.recordReference,
    isbn13: fixture.isbn13,
    gtin13: fixture.isbn13,
    title: fixture.title,
    subtitle: fixture.subtitle,
    product_form: 'BA',
    product_form_description: 'Libro impreso',
    edition_type: 'NED',
    edition_number: '1',
    edition_statement: 'Primera edición',
    publishing_status: '04',
    page_count: fixture.pageCount,
    active: true
  });
}

async function deleteWhere(client, collection, filter, keep = () => false) {
  const result = await client.request(`/items/${collection}?${eqFilter(filter, '*')}`);
  for (const item of result.data) {
    if (keep(item)) continue;
    await client.request(`/items/${collection}/${item.id}`, { method: 'DELETE' });
  }
}

const themaLabels = {
  FBA: 'Ficción moderna y contemporánea', FQ: 'Mitos y leyendas narrados como ficción',
  FL: 'Ciencia ficción', PDR: 'Impacto social de la ciencia y la tecnología',
  WN: 'Naturaleza y mundo natural', JBF: 'Cuestiones sociales y éticas',
  PDZ: 'Divulgación científica', WNC: 'Historia natural y vida silvestre',
  DNC: 'Memorias', JBS: 'Grupos y comunidades sociales'
};

export async function seedSampleData(client) {
  const distributor = await upsert(
    client,
    'organizations',
    { name: 'Distribuciones Medusa — Datos de ejemplo' },
    {
      name: 'Distribuciones Medusa — Datos de ejemplo',
      contact_name: 'Equipo de metadatos', email: 'metadata@example.com'
    }
  );

  const createdBooks = [];
  for (const fixture of canonicalBooks) {
    const publisher = await upsert(client, 'organizations', { name: fixture.publisher }, {
      name: fixture.publisher, name_identifier_type: '01',
      name_identifier_scheme: 'Librería ONIX',
      name_identifier: `${fixture.recordReference}:PUBLISHER`
    });
    const contributor = await upsert(client, 'contributors', { display_name: fixture.author }, {
      contributor_type: 'person', display_name: fixture.author,
      name_identifier_type: '01', name_identifier_scheme: 'Librería ONIX',
      name_identifier: `${fixture.recordReference}:AUTHOR`
    });
    const book = await upsertCanonicalBook(client, fixture);
    createdBooks.push(book.id);

    const assets = await ensureCanonicalAssets(client, fixture);
    await client.request(`/items/contributors/${contributor.id}`, {
      method: 'PATCH', body: { image_file: assets.author.id }
    });
    await client.request(`/items/organizations/${publisher.id}`, {
      method: 'PATCH', body: { logo_file: assets.publisher.id }
    });
    await upsert(client, 'supporting_resources', {
      book_id: book.id, content_type: '01'
    }, coverResourceForFile({
      bookId: book.id,
      fileId: assets.cover.id,
      assetUrl: assets.cover.url,
      title: fixture.title
    }));
    await upsert(client, 'supporting_resources', {
      book_id: book.id, content_type: '15'
    }, {
      book_id: book.id,
      file_id: assets.sample.id,
      content_type: '15',
      resource_mode: '04',
      content_audience: '00',
      caption: `Muestra de ${fixture.title}`,
      resource_format: '02',
      file_format: 'E107',
      resource_url: assets.sample.url
    });

    await upsert(client, 'book_identifiers', {
      book_id: book.id, identifier_value: fixture.isbn13
    }, {
      book_id: book.id, identifier_type: '15', scheme_name: 'ISBN-13',
      identifier_value: fixture.isbn13, is_primary: true
    });
    await upsert(client, 'book_contributors', {
      book_id: book.id, contributor_id: contributor.id
    }, {
      book_id: book.id, contributor_id: contributor.id,
      role_code: 'A01', sequence_number: 1, is_primary: true
    });
    await upsert(client, 'book_organizations', {
      book_id: book.id, organization_id: publisher.id
    }, {
      book_id: book.id, organization_id: publisher.id, publishing_role: '01'
    });

    for (let index = 0; index < fixture.subjects.length; index += 1) {
      const code = fixture.subjects[index];
      await upsert(client, 'book_subjects', { book_id: book.id, subject_code: code }, {
        book_id: book.id, scheme_identifier: '93', scheme_version: '1.6',
        subject_code: code, heading_text: themaLabels[code], is_main: index === 0
      });
    }
    await upsert(client, 'text_contents', { book_id: book.id, text_type: '03' }, {
      book_id: book.id, text_type: '03', content_audience: '00', language_code: 'spa',
      text_format: '07', content: fixture.description, sequence_number: 1
    });

    const descriptiveValues = [
      { value_group: 'language', value_type: '01', value_code: 'spa', qualifier_code: 'ES' },
      { value_group: 'date', value_type: '01', qualifier_code: '00', normalized_date: '2026-08-19' },
      { value_group: 'measure', value_type: '01', value_number: 230, value_unit: 'mm' },
      { value_group: 'measure', value_type: '02', value_number: 150, value_unit: 'mm' },
      { value_group: 'measure', value_type: '08', value_number: fixture.weight, value_unit: 'g' },
      { value_group: 'sales_right', value_type: '01', value_code: 'ES', qualifier_code: 'country', included: true },
      { value_group: 'audience', value_type: '01', value_code: '01', value_note: 'Público general' }
    ];
    for (const value of descriptiveValues) {
      await upsert(client, 'book_values', {
        book_id: book.id, value_group: value.value_group, value_type: value.value_type
      }, { book_id: book.id, ...value });
    }

    const supply = await upsert(client, 'book_supplies', { book_id: book.id }, {
      book_id: book.id, supplier_organization_id: distributor.id,
      supplier_role: '03', market_status: '04', availability: '21', order_time_days: 2
    });
    let canonicalPriceKept = false;
    await deleteWhere(client, 'prices', { book_supply_id: supply.id }, (price) => {
      const canonical = price.currency_code === 'EUR' && price.price_type === '02';
      if (!canonical || canonicalPriceKept) return false;
      canonicalPriceKept = true;
      return true;
    });
    const price = await upsert(client, 'prices', {
      book_supply_id: supply.id, currency_code: 'EUR', price_type: '02'
    }, {
      book_supply_id: supply.id, price_type: '02', amount: fixture.pvpSpain,
      currency_code: 'EUR', tax_type: '01', tax_rate: 4, tax_included: true
    });
    let canonicalTerritoryKept = false;
    await deleteWhere(client, 'price_territories', { price_id: price.id }, (territory) => {
      const canonical = territory.territory_type === 'country'
        && territory.territory_code === 'ES'
        && territory.included === true;
      if (!canonical || canonicalTerritoryKept) return false;
      canonicalTerritoryKept = true;
      return true;
    });
    await upsert(client, 'price_territories', { price_id: price.id, territory_code: 'ES' }, {
      price_id: price.id, territory_type: 'country', territory_code: 'ES', included: true
    });
  }

  return {
    books: createdBooks,
    isbns: canonicalBooks.map((book) => book.isbn13),
    priceContract: { currency: 'EUR', type: '02', territory: 'ES' }
  };
}

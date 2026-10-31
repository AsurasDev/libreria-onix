import { mkdir, writeFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { completeAkeneoProduct, loginAkeneo } from '../lib/akeneo-ui.mjs';
import { expectLoadedImage, formatCop } from '../lib/storefront-ui.mjs';
import { EUR_TO_COP_RATE } from '../../fixtures/catalog.mjs';
import {
  createDirectusBook,
  createDirectusBookDetails,
  loginDirectus
} from '../lib/directus-ui.mjs';
import {
  AKENEO_URL,
  DIRECTUS_URL,
  STOREFRONT_URL,
  artifactDirectory,
  akeneoCatalogStructure,
  akeneoProductIdentifiers,
  assertMinioPrivate,
  directusCount,
  directusN8nWebhookState,
  directusPriceRows,
  hydrateRetainedBooks,
  latestWorkflowExecution,
  makeBooks,
  makeRunId,
  manifestPath,
  medusaCurrencyEquivalence,
  medusaInventory,
  minioObjectsExist,
  n8nWorkflowState,
  readJson,
  requireEnvironment,
  upsertMedusaInventory,
  waitForAkeneo,
  waitForAkeneoDescription,
  waitForMedusaCatalogStatus,
  waitForWorkflowExecution,
  workflow,
  writeJson
} from '../lib/runtime.mjs';

const value = (product, attribute) => product.values?.[attribute]?.[0]?.data;
const plainText = (input) => String(input ?? '').replace(/<[^>]+>/g, '').trim();
const slug = (input) => input.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

test('cinco ISBN convierten PVP EUR a COP y quedan publicados con sus assets', async ({ browser }) => {
  requireEnvironment([
    'DIRECTUS_URL',
    'DIRECTUS_EMAIL',
    'DIRECTUS_PASSWORD',
    'AKENEO_BASE_URL',
    'AKENEO_USERNAME',
    'AKENEO_PASSWORD',
    'AKENEO_CLIENT_ID',
    'AKENEO_CLIENT_SECRET',
    'MEDUSA_BACKEND_URL',
    'MEDUSA_ADMIN_EMAIL',
    'MEDUSA_ADMIN_PASSWORD',
    'STOREFRONT_URL',
    'RAILWAY_PROJECT',
    'RAILWAY_DIRECTUS_DATABASE_SERVICE',
    'RAILWAY_N8N_SERVICE',
    'RAILWAY_MINIO_SERVICE',
    'RAILWAY_MEDUSA_DATABASE_SERVICE',
    'N8N_DIRECTUS_TO_AKENEO_WORKFLOW_NAME',
    'N8N_AKENEO_TO_MEDUSA_WORKFLOW_NAME'
  ]);

  const runId = makeRunId();
  const outputDirectory = artifactDirectory(runId);
  const outputManifest = manifestPath(runId);
  await mkdir(outputDirectory, { recursive: true });

  const resume = process.env.RESUME_RETAINED_RUN === '1';
  const manifest = resume
    ? await readJson(outputManifest)
    : {
        runId,
        createdAt: new Date().toISOString(),
        environment: 'production',
        rule: 'Directus PVP EUR × equivalencia 3800 → precio COP Medusa → catálogo público',
        books: makeBooks(runId),
        stages: {}
      };
  if (manifest.runId !== runId || manifest.books?.length !== 5) {
    throw new Error(`El manifest retenido no corresponde a ${runId}.`);
  }
  const books = resume
    ? hydrateRetainedBooks(runId, manifest.books)
    : manifest.books;
  manifest.books = books;
  await writeJson(outputManifest, manifest);

  const context = await browser.newContext();
  const directus = await context.newPage();
  const akeneo = await context.newPage();
  const storefront = await context.newPage();

  try {
    const retainedDirectus = resume && books.every((book) => (
      book.directus?.bookId
      && Object.keys(book.directus?.assets ?? {}).length === 4
    ));
    const executionBaseline = manifest.stages.n8nDirectusToAkeneo || retainedDirectus
      ? null
      : await latestWorkflowExecution(workflow.directusToAkeneo);
    if (!manifest.stages.directus?.ok && !retainedDirectus) {
      await loginDirectus(directus, {
        url: DIRECTUS_URL,
        email: process.env.DIRECTUS_EMAIL,
        password: process.env.DIRECTUS_PASSWORD
      });
      for (const book of books) {
        const createdBook = await createDirectusBook(directus, DIRECTUS_URL, book);
        book.directus = { bookId: createdBook.id };
        await writeJson(outputManifest, manifest);
        book.directus = await createDirectusBookDetails(
          directus,
          DIRECTUS_URL,
          createdBook.authorization,
          book,
          createdBook.id
        );
        console.log(`[Directus privado] ${book.sequence}/05 creado: ${book.isbn13}`);
        await writeJson(outputManifest, manifest);
      }
    } else {
      console.log(`[Reanudación] ${books.length}/05 libros Directus conservados.`);
    }
    const minioObjectKeys = [];
    for (const book of books) {
      expect(Object.values(book.directus.assets).every(
        (asset) => asset.directusStatus >= 200 && asset.directusStatus < 300
      )).toBe(true);
      expect(Object.values(book.directus.assets).every(
        (asset) => asset.storage === 's3'
      )).toBe(true);
      for (const asset of Object.values(book.directus.assets)) {
        const assetUrl = new URL(asset.assetUrl);
        expect(assetUrl.origin).toBe(new URL(DIRECTUS_URL).origin);
        expect(assetUrl.pathname).toMatch(/^\/assets\/[0-9a-f-]{36}$/i);
        minioObjectKeys.push(asset.objectKey);
      }
    }
    expect(await minioObjectsExist(minioObjectKeys)).toBe(true);
    expect(await directusCount(books.map((book) => book.isbn13))).toBe(5);
    expect(await assertMinioPrivate()).toBe(true);
    const priceRows = await directusPriceRows(books.map((book) => book.isbn13));
    expect(priceRows).toHaveLength(5);
    for (const book of books) {
      expect(priceRows).toContainEqual(expect.objectContaining({
        isbn13: book.isbn13,
        priceType: '02',
        amount: book.price.amount,
        currency: 'EUR',
        territoryType: 'country',
        territory: 'ES',
        included: true
      }));
    }
    expect(priceRows.some((row) => row.currency === 'COP')).toBe(false);
    manifest.stages.directus = {
      ok: true,
      books: books.length,
      privateFiles: books.flatMap((book) => Object.values(book.directus.assets)).length,
      completedAt: new Date().toISOString()
    };
    await writeJson(outputManifest, manifest);

    const activeWorkflow = await n8nWorkflowState(workflow.directusToAkeneo);
    const retiredWorkflow = await n8nWorkflowState(workflow.akeneoToMedusa);
    expect(activeWorkflow).toEqual(expect.objectContaining({
      active: 1,
      triggerTypes: ['n8n-nodes-base.webhook'],
      webhookPaths: ['onix-directus-akeneo-v1']
    }));
    expect(retiredWorkflow === null || retiredWorkflow.active === 0).toBe(true);
    const directusWebhook = await directusN8nWebhookState();
    expect(directusWebhook).toEqual(expect.objectContaining({
      status: 'active',
      trigger: 'event',
      operationType: 'request',
      expectedWebhookPath: 'onix-directus-akeneo-v1'
    }));
    expect(directusWebhook.options).toEqual(expect.objectContaining({
      type: 'action',
      scope: ['items.create', 'items.update']
    }));
    expect(directusWebhook.operationOptions.url)
      .toBe('{{$env.N8N_DIRECTUS_WEBHOOK_URL}}');
    expect(JSON.stringify(directusWebhook)).not.toContain('schedule');

    const firstFlow = manifest.stages.n8nDirectusToAkeneo
      ?? (retainedDirectus
        ? await latestWorkflowExecution(workflow.directusToAkeneo)
        : await waitForWorkflowExecution(workflow.directusToAkeneo, {
          afterId: executionBaseline?.id
        }));
    expect(firstFlow).toEqual(expect.objectContaining({ status: 'success' }));
    manifest.stages.n8nDirectusToAkeneo = firstFlow;
    await writeFile(
      new URL('n8n-01.log', outputDirectory),
      `${JSON.stringify(firstFlow, null, 2)}\n`,
      'utf8'
    );
    await writeJson(outputManifest, manifest);

    const products = [];
    for (const book of books) {
      products.push(await waitForAkeneo(
        book.isbn13,
        20 * 60 * 1000,
        (product) => (
          value(product, 'onix_title') === book.title
          && value(product, 'onix_subtitle') === book.subtitle
          && Boolean(value(product, 'onix_cover_url'))
        )
      ));
    }
    expect(products).toHaveLength(5);
    const akeneoStructure = await akeneoCatalogStructure();
    expect(akeneoStructure.family).toBe('libro');
    expect(akeneoStructure.currencies).toEqual(['EUR']);
    expect(await akeneoProductIdentifiers()).toEqual(
      books.map((book) => book.isbn13).sort()
    );
    for (let index = 0; index < products.length; index += 1) {
      const product = products[index];
      const book = books[index];
      expect(product.enabled).toBe(true);
      expect(value(product, 'onix_title')).toBe(book.title);
      expect(value(product, 'onix_subtitle')).toBe(book.subtitle);
      expect(value(product, 'onix_publisher')).toBeTruthy();
      expect(value(product, 'onix_author')).toHaveLength(1);
      expect(new Set(value(product, 'onix_thema'))).toEqual(
        new Set(book.subjects.map((subject) => subject.code))
      );
      expect(Number(value(product, 'onix_page_count'))).toBe(book.pageCount);
      expect(value(product, 'onix_product_form')).toBe(book.productForm);
      expect(String(value(product, 'onix_publication_date'))).toMatch(new RegExp(`^${book.publicationDate}`));
      expect(value(product, 'onix_language')).toEqual([book.languageCode]);
      expect(value(product, 'onix_sales_territory').map((code) => code.toUpperCase())).toEqual([book.countryCode]);
      expect(Number(value(product, 'onix_weight')?.amount)).toBe(book.weight);
      expect(Number(value(product, 'onix_height')?.amount)).toBe(book.height);
      expect(Number(value(product, 'onix_width')?.amount)).toBe(book.width);
      expect(value(product, 'onix_edition_type')).toBe(book.editionType);
      expect(Number(value(product, 'onix_edition_number'))).toBe(book.editionNumber);
      expect(value(product, 'onix_edition_statement')).toBe(book.editionStatement);
      expect(value(product, 'onix_audience')).toBe(book.audienceCode);
      expect(value(product, 'onix_cover_url')).toBe(book.coverUrl);
      expect(value(product, 'onix_cover')).toBeUndefined();
      expect(value(product, 'onix_author_photo_url')).toBeUndefined();
      expect(value(product, 'onix_author_bio')).toBeUndefined();
      expect(value(product, 'onix_publisher_logo_url')).toBeUndefined();
      const [akeneoPrice] = value(product, 'onix_price');
      expect(Number(akeneoPrice.amount)).toBe(book.price.amount);
      expect(akeneoPrice.currency).toBe('EUR');
      expect(plainText(value(product, 'onix_description'))).toBe(book.sourceDescription);
    }
    manifest.stages.akeneoArrival = {
      ok: true,
      products: products.length,
      forbiddenMediaAttributesAbsent: true,
      completedAt: new Date().toISOString()
    };
    await writeJson(outputManifest, manifest);

    await loginAkeneo(akeneo, {
      url: AKENEO_URL,
      username: process.env.AKENEO_USERNAME,
      password: process.env.AKENEO_PASSWORD
    });
    for (let index = 0; index < books.length; index += 1) {
      const alreadyCompleted = plainText(
        products[index].values.marketing_copy?.[0]?.data
      ) === books[index].completion;
      if (!alreadyCompleted) {
        await completeAkeneoProduct(
          akeneo,
          AKENEO_URL,
          products[index],
          books[index].completion
        );
      }
      const current = await waitForAkeneoDescription(books[index].isbn13, books[index].completion);
      expect(plainText(current.values.marketing_copy?.[0]?.data)).toBe(books[index].completion);
      console.log(
        `[Akeneo ${alreadyCompleted ? 'conservado' : 'completado'}] `
        + `${books[index].sequence}/05 · ${books[index].isbn13}`
      );
    }
    manifest.stages.akeneoCompletion = { ok: true, completedAt: new Date().toISOString() };
    await writeJson(outputManifest, manifest);

    for (const book of books) {
      book.medusaInventory = await upsertMedusaInventory(book);
      await writeJson(outputManifest, manifest);
    }
    const equivalences = await medusaCurrencyEquivalence('EUR', 'COP');
    expect(equivalences).toHaveLength(1);
    expect(Number(equivalences[0].rate)).toBe(EUR_TO_COP_RATE);
    const medusaProducts = await waitForMedusaCatalogStatus(
      books.map((book) => book.isbn13),
      'ready'
    );
    const inventory = await medusaInventory(books.map((book) => book.isbn13));
    expect(inventory).toHaveLength(5);
    for (const book of books) {
      const product = medusaProducts.find((candidate) => candidate.isbn13 === book.isbn13);
      const item = inventory.find((candidate) => candidate.sku === book.isbn13);
      expect(product).toBeTruthy();
      expect(product.status).toBe('published');
      expect(product.metadata.catalog_sync_status).toBe('ready');
      expect(product.metadata.isbn).toBe(book.isbn13);
      expect(product.metadata.author).toBe(book.author.displayName);
      expect(product.metadata.publisher).toBe(book.publisher);
      expect(product.title).toBe(book.title);
      expect(product.subtitle).toBe(book.subtitle);
      expect(product.description).toBe(book.sourceDescription);
      expect(new Set(product.metadata.subjects)).toEqual(
        new Set(book.subjects.map((subject) => subject.code))
      );
      expect(Number(product.metadata.pages)).toBe(book.pageCount);
      expect(Number(product.metadata.year)).toBe(book.year);
      expect(product.metadata.country).toBe(book.countryCode);
      expect(product.metadata.product_form).toBe(book.productForm);
      expect(product.metadata.format).toBe(book.format);
      expect(product.metadata.language).toBe(book.language);
      expect(product.metadata.lang).toBe(book.language);
      expect(product.metadata.publication_date).toBe(book.publicationDate);
      expect(product.metadata.sales_territory).toEqual([book.countryCode]);
      expect(Number(product.metadata.weight)).toBe(book.weight);
      expect(Number(product.metadata.height)).toBe(book.height);
      expect(Number(product.metadata.width)).toBe(book.width);
      expect(product.metadata.edition_type).toBe(book.editionType);
      expect(Number(product.metadata.edition_number)).toBe(book.editionNumber);
      expect(product.metadata.edition_statement).toBe(book.editionStatement);
      expect(product.metadata.audience).toBe(book.audienceCode);
      expect(product.metadata.genre).toBe(book.genre);
      expect(product.metadata.collection_slug).toBe(book.collectionSlug);
      expect(product.thumbnail).toBe(book.coverUrl);
      expect(product.sku).toBe(book.isbn13);
      expect(product.metadata.directus_assets).toHaveLength(4);
      expect(product.prices).toHaveLength(1);
      expect(product.prices[0].currency).toBe('COP');
      expect(Number(product.prices[0].amount)).toBe(book.frontendPriceCop);
      expect(Number(product.metadata.pvp_eur)).toBe(book.price.amount);
      expect(product.metadata.pvp_currency).toBe('EUR');
      expect(Number(product.metadata.eur_cop_rate)).toBe(EUR_TO_COP_RATE);
      expect(Number(product.metadata.sale_price_cop)).toBe(book.frontendPriceCop);
      const authorCategory = product.categories.find((category) => (
        category.name === book.author.displayName
      ));
      const publisherCategory = product.categories.find((category) => (
        category.name === book.publisher
      ));
      expect(authorCategory).toEqual(expect.objectContaining({
        image: book.author.imageUrl,
        bio: book.author.biography
      }));
      expect(publisherCategory).toEqual(expect.objectContaining({
        logo: book.publisherLogoUrl
      }));
      expect(item).toBeTruthy();
      expect(item.title).toBe(book.isbn13);
      expect(item.description).toBe(book.isbn13);
      expect(item.levels).toContainEqual(expect.objectContaining({
        location_id: book.medusaInventory.locationId,
        stocked_quantity: book.stock
      }));
      console.log(
        `[Medusa publicado] ${book.isbn13} · ${formatCop(book.frontendPriceCop)} · stock ${book.stock}`
      );
    }
    manifest.stages.medusa = {
      ok: true,
      products: medusaProducts.length,
      inventoryItems: inventory.length,
      status: 'published',
      catalogSyncStatus: 'ready',
      currencyEquivalence: { source: 'EUR', target: 'COP', rate: EUR_TO_COP_RATE },
      completedAt: new Date().toISOString()
    };

    const identities = Object.fromEntries(medusaProducts.map((product) => [
      product.isbn13,
      {
        productId: product.productId,
        variantId: product.variantId,
        inventoryItemId: product.metadata.inventory_item_id
      }
    ]));
    for (const book of books) {
      const second = await upsertMedusaInventory(book);
      expect(second.itemId).toBe(identities[book.isbn13].inventoryItemId);
    }
    const reconciledAgain = await waitForMedusaCatalogStatus(
      books.map((book) => book.isbn13),
      'ready'
    );
    expect(reconciledAgain).toHaveLength(5);
    for (const product of reconciledAgain) {
      expect(product.productId).toBe(identities[product.isbn13].productId);
      expect(product.variantId).toBe(identities[product.isbn13].variantId);
    }
    manifest.stages.idempotency = { ok: true, completedAt: new Date().toISOString() };

    const publicChecks = [];
    for (const book of books) {
      const url = `${STOREFRONT_URL}/co/producto/${book.isbn13}`;
      const response = await storefront.goto(url, { waitUntil: 'domcontentloaded' });
      expect(response, `Storefront no respondió para ${book.isbn13}.`).toBeTruthy();
      expect(response.ok(), `${book.isbn13} debe ser público.`).toBe(true);
      await expect(storefront.getByRole('heading', { level: 1 })).toContainText(book.title);
      await expect(storefront.locator('.pdp__subtitle')).toHaveText(book.subtitle);
      await expect(storefront.locator('.pdp__syn')).toHaveText(book.sourceDescription);
      await expect(storefront.locator('.pdp__price')).toContainText(
        formatCop(book.frontendPriceCop)
      );
      await expect(storefront.locator('.pdp__stock')).toContainText(
        `${book.stock} disponibles`
      );
      await expect(storefront.locator('.specs')).toContainText(book.author.displayName);
      await expect(storefront.locator('.specs')).toContainText(book.publisher);
      await expect(storefront.locator('.specs')).toContainText(book.isbn13);
      await expect(storefront.locator('.specs')).toContainText(String(book.year));
      await expect(storefront.locator('.specs')).toContainText(String(book.pageCount));
      await expect(storefront.locator('.specs')).toContainText(book.format);
      await expect(storefront.locator('.specs')).toContainText(book.language);
      await expect(storefront.locator('.specs')).toContainText(`${book.weight} g`);
      await expect(storefront.locator('.specs')).toContainText(book.countryCode);
      await expect(storefront.locator('.specs')).toContainText(book.genre);
      await expect(storefront.locator('.specs')).toContainText(`${book.height} × ${book.width} mm`);
      await expect(storefront.locator('.specs')).toContainText(book.editionStatement);
      for (const subject of book.subjects) {
        await expect(storefront.locator('.specs__subjects')).toContainText(subject.code);
      }
      await expectLoadedImage(storefront, {
        alt: `Portada de ${book.title}`,
        expectedUrl: book.coverUrl,
        label: `Portada ${book.isbn13}`
      });

      await storefront.goto(`${STOREFRONT_URL}/co/autor/${slug(book.author.displayName)}`);
      await expect(storefront.getByRole('heading', { level: 1 })).toContainText(
        book.author.displayName
      );
      await expectLoadedImage(storefront, {
        alt: `Foto de ${book.author.displayName}`,
        expectedUrl: book.author.imageUrl,
        label: `Foto de autor ${book.isbn13}`
      });

      await storefront.goto(`${STOREFRONT_URL}/co/editorial/${slug(book.publisher)}`);
      await expect(storefront.getByRole('heading', { level: 1 })).toContainText(book.publisher);
      await expectLoadedImage(storefront, {
        alt: `Logo de ${book.publisher}`,
        expectedUrl: book.publisherLogoUrl,
        label: `Logo editorial ${book.isbn13}`
      });

      await storefront.goto(`${STOREFRONT_URL}/co/products/${book.isbn13}`, {
        waitUntil: 'domcontentloaded'
      });
      await expect(
        storefront,
        `${book.isbn13} debe redirigir a la ficha canónica.`
      ).toHaveURL(`${STOREFRONT_URL}/co/producto/${book.isbn13}`);
      publicChecks.push({
        isbn13: book.isbn13,
        url,
        status: response.status(),
        visible: true,
        priceCop: book.frontendPriceCop
      });
    }
    await storefront.goto(`${STOREFRONT_URL}/es`, { waitUntil: 'domcontentloaded' });
    expect(new URL(storefront.url()).pathname.startsWith('/co')).toBe(true);
    const storefrontText = await storefront.locator('body').innerText();
    for (const book of books) expect(storefrontText).toContain(book.title);
    manifest.stages.storefront = {
      ok: true,
      expected: 'visible',
      products: publicChecks,
      completedAt: new Date().toISOString()
    };
    manifest.completedAt = new Date().toISOString();
    await writeJson(outputManifest, manifest);
  } finally {
    await context.close();
  }
});

import { expect, test } from '@playwright/test';
import { catalogFixtures } from '../../fixtures/catalog.mjs';

const actual = process.env.STOREFRONT_URL ?? 'http://storefront:8000';
const contract = process.env.STOREFRONT_CONTRACT_URL ?? 'http://storefront-contract:8000';
const slug = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const cop = (amount) => new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', maximumFractionDigits: 0
}).format(amount);

async function expectLoadedDirectusImage(locator) {
  await expect(locator).toBeVisible();
  await expect(locator).toHaveAttribute('src', /\/assets\/[0-9a-f-]+/i);
  const source = await locator.getAttribute('src');
  expect(source).not.toMatch(/placeholder|placehold|dummy|fallback/i);
  await expect.poll(() => locator.evaluate((image) => ({
    complete: image.complete,
    width: image.naturalWidth,
    height: image.naturalHeight
  }))).toMatchObject({ complete: true });
  const dimensions = await locator.evaluate((image) => ({
    width: image.naturalWidth, height: image.naturalHeight
  }));
  expect(dimensions.width).toBeGreaterThan(1);
  expect(dimensions.height).toBeGreaterThan(1);
}

test('storefront real mantiene Colombia y publica los cinco precios convertidos', async ({ page }) => {
  const home = await page.goto(`${actual}/co`);
  expect(home?.ok()).toBe(true);
  await expect(page.getByText('5 títulos en catálogo', { exact: true })).toBeVisible();

  await page.goto(`${actual}/es?origen=e2e`);
  await expect(page).toHaveURL(`${actual}/co?origen=e2e`);

  for (const fixture of catalogFixtures) {
    const response = await page.goto(`${actual}/co/producto/${fixture.isbn13}`);
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(fixture.title);
    await expect(page.locator('.pdp__subtitle')).toHaveText(fixture.subtitle);
    await expect(page.locator('.pdp__syn')).toHaveText(fixture.sourceDescription);
    await expect(page.locator('.pdp__price')).toContainText(cop(fixture.frontendPriceCop));
    await expect(page.locator('.pdp__stock')).toContainText(`${fixture.stock} disponibles`);
    await expect(page.locator('.specs')).toContainText(fixture.author.displayName);
    await expect(page.locator('.specs')).toContainText(fixture.publisher);
    await expect(page.locator('.specs')).toContainText(fixture.isbn13);
    await expect(page.locator('.specs')).toContainText('2026');
    await expect(page.locator('.specs')).toContainText(String(fixture.pageCount));
    await expect(page.locator('.specs')).toContainText(`${fixture.weight} g`);
    await expect(page.locator('.specs')).toContainText('Libro impreso');
    await expect(page.locator('.specs')).toContainText('Español');
    await expect(page.locator('.specs')).toContainText('CO');
    await expect(page.locator('.specs')).toContainText(fixture.genre);
    await expect(page.locator('.specs')).toContainText('230 × 150 mm');
    await expect(page.locator('.specs')).toContainText('Primera edición');
    for (const subject of fixture.subjects) {
      await expect(page.locator('.specs__subjects')).toContainText(subject.code);
    }
    await expectLoadedDirectusImage(page.getByAltText(`Portada de ${fixture.title}`));

    await page.goto(`${actual}/co/products/${fixture.isbn13}`);
    await expect(page).toHaveURL(`${actual}/co/producto/${fixture.isbn13}`);
  }
});

for (const fixture of catalogFixtures) {
  test(`fixture publicado muestra metadatos e imágenes Directus de ${fixture.isbn13}`, async ({ page }) => {
    const response = await page.goto(`${contract}/co/producto/${fixture.isbn13}`);
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(fixture.title);
    await expect(page.locator('.pdp__subtitle')).toHaveText(fixture.subtitle);
    await expect(page.locator('.pdp__syn')).toHaveText(fixture.description);
    await expect(page.locator('.pdp__price')).toContainText(cop(fixture.frontendPriceCop));
    await expect(page.locator('.pdp__stock')).toContainText(`${fixture.stock} disponibles`);
    await expect(page.locator('.specs')).toContainText(fixture.author.displayName);
    await expect(page.locator('.specs')).toContainText(fixture.publisher);
    await expect(page.locator('.specs')).toContainText(fixture.isbn13);
    await expect(page.locator('.specs')).toContainText(String(fixture.pageCount));
    await expect(page.locator('.specs')).toContainText(`${fixture.weight} g`);
    await expect(page.locator('.specs')).toContainText('Libro impreso');
    await expect(page.locator('.specs')).toContainText('Español');
    await expect(page.locator('.specs')).toContainText('CO');
    await expect(page.locator('.specs')).toContainText('230 × 150 mm');
    await expect(page.locator('.specs')).toContainText('Primera edición');
    for (const subject of fixture.subjects) {
      await expect(page.locator('.specs__subjects')).toContainText(subject.code);
    }
    await expectLoadedDirectusImage(page.getByAltText(`Portada de ${fixture.title}`));

    await page.goto(`${contract}/co/autor/${slug(fixture.author.displayName)}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(fixture.author.displayName);
    await expect(page.locator('.profile-hero__bio')).toHaveText(fixture.author.biography);
    await expectLoadedDirectusImage(page.getByAltText(`Foto de ${fixture.author.displayName}`).first());

    await page.goto(`${contract}/co/editorial/${slug(fixture.publisher)}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(fixture.publisher);
    await expectLoadedDirectusImage(page.getByAltText(`Logo de ${fixture.publisher}`).first());
  });
}

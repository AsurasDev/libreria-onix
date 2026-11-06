import { expect } from '@playwright/test';

const PLACEHOLDER_ASSET = /(?:placeholder|placehold\.co|placehold\.it|picsum|dummyimage|loremflickr)/i;

export const formatCop = (amount) => new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0
}).format(amount);

export function validateAssetUrl(url, label) {
  if (typeof url !== 'string' || !url.trim()) {
    throw new Error(`${label}: falta la URL HTTPS de la imagen.`);
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`${label}: la URL de la imagen no es válida (${url}).`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label}: la imagen debe usar HTTPS (${url}).`);
  }
  if (PLACEHOLDER_ASSET.test(parsed.href)) {
    throw new Error(`${label}: se detectó una imagen provisional o placeholder (${url}).`);
  }
  return parsed.href;
}

export function sourceReferencesExpectedAsset(source, expectedUrl) {
  if (typeof source !== 'string' || !source) return false;
  if (source === expectedUrl) return true;
  try {
    const parsed = new URL(source);
    const optimizedSource = parsed.searchParams.get('url');
    return optimizedSource ? new URL(optimizedSource).href === expectedUrl : false;
  } catch {
    return false;
  }
}

export async function expectVisibleText(page, text, label) {
  const locator = page.getByText(text, { exact: true }).first();
  await expect(locator, `${label}: no aparece el valor “${text}”.`).toBeVisible();
}

export async function expectLoadedImage(page, {
  alt,
  expectedUrl,
  label,
  minimumSize = 32
}) {
  const canonicalExpectedUrl = validateAssetUrl(expectedUrl, label);
  const image = page.getByAltText(alt, { exact: true });
  await expect(image, `${label}: debe existir exactamente una imagen con alt “${alt}”.`)
    .toHaveCount(1);
  await expect(image, `${label}: la imagen no es visible.`).toBeVisible();

  const matchingPlaceholders = await page.locator('.image-slot__placeholder').evaluateAll(
    (elements, expectedAlt) => elements.filter(
      (element) => element.getAttribute('aria-label') === expectedAlt
    ).length,
    alt
  );
  expect(matchingPlaceholders, `${label}: se mostró el placeholder del storefront.`).toBe(0);

  await expect.poll(
    () => image.evaluate((element) => ({
      complete: element.complete,
      currentSrc: element.currentSrc,
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight
    })),
    { message: `${label}: la imagen no terminó de cargar.` }
  ).toMatchObject({ complete: true });

  const state = await image.evaluate((element) => ({
    currentSrc: element.currentSrc,
    naturalWidth: element.naturalWidth,
    naturalHeight: element.naturalHeight,
    src: element.getAttribute('src')
  }));
  expect(state.currentSrc, `${label}: currentSrc está vacío.`).toBeTruthy();
  expect(PLACEHOLDER_ASSET.test(state.currentSrc), `${label}: currentSrc es un placeholder.`)
    .toBe(false);
  expect(
    sourceReferencesExpectedAsset(state.currentSrc, canonicalExpectedUrl),
    `${label}: la UI cargó una imagen distinta de la esperada.`
  ).toBe(true);
  expect(state.naturalWidth, `${label}: ancho natural insuficiente.`)
    .toBeGreaterThanOrEqual(minimumSize);
  expect(state.naturalHeight, `${label}: alto natural insuficiente.`)
    .toBeGreaterThanOrEqual(minimumSize);

  const response = await page.context().request.get(state.currentSrc, {
    failOnStatusCode: false,
    headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*' }
  });
  const httpStatus = response.status();
  const contentType = response.headers()['content-type'];
  try {
    expect(response.ok(), `${label}: el recurso respondió HTTP ${httpStatus}.`).toBe(true);
    expect(
      contentType ?? '',
      `${label}: el recurso no respondió con Content-Type de imagen.`
    ).toMatch(/^image\//i);
  } finally {
    await response.dispose();
  }

  return {
    alt,
    expectedUrl: canonicalExpectedUrl,
    renderedUrl: state.currentSrc,
    width: state.naturalWidth,
    height: state.naturalHeight,
    httpStatus,
    contentType
  };
}

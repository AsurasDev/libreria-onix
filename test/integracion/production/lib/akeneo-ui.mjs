import { expect } from '@playwright/test';

export async function loginAkeneo(page, { url, username, password }) {
  await page.goto(`${url}/user/login`);
  if (!page.url().includes('/user/login')) return;
  await page.locator('input[type="text"], input[type="email"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await Promise.all([
    page.waitForURL((current) => !current.pathname.includes('/user/login')),
    page.getByRole('button', { name: 'Login' }).click()
  ]);
}

export async function completeAkeneoProduct(page, url, product, completion) {
  const transientStatuses = new Set([429, 502, 503, 504]);
  const transientBrowserError = (error) => /(?:Timeout|net::ERR|429|502|503|504)/i.test(
    error?.message ?? ''
  );
  let lastError;

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const navigation = await page.goto(`${url}/#/enrich/product/${product.uuid}`);
      if (navigation && transientStatuses.has(navigation.status())) {
        throw new Error(`Akeneo respondió ${navigation.status()} al abrir el producto.`);
      }
      await page.waitForLoadState('domcontentloaded');
      const productTitle = product.values?.onix_title?.[0]?.data;
      await expect(
        page.getByRole('navigation', { name: 'Breadcrumb' })
      ).toContainText(product.identifier, { timeout: 120_000 });
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        productTitle || product.identifier,
        { timeout: 120_000 }
      );

      const marketingGroup = page.getByText('Marketing', { exact: true }).first();
      if (await marketingGroup.isVisible()) await marketingGroup.click();

      const container = page.locator(
        '[data-attribute="marketing_copy"], '
        + '[data-attribute-code="marketing_copy"], '
        + '[data-code="marketing_copy"]'
      ).first();
      await container.waitFor({ state: 'attached', timeout: 120_000 });
      const editor = container.locator('[contenteditable="true"]').first();
      await editor.waitFor({ state: 'visible', timeout: 120_000 });
      await editor.fill(completion);

      const productPath = `/enrich/product/rest/${product.uuid}`;
      const saveResponsePromise = page.waitForResponse((response) => {
        const request = response.request();
        return request.method() === 'POST'
          && new URL(response.url()).pathname === productPath;
      }, { timeout: 10 * 60_000 });

      await page.getByRole('button', { name: /Save|Guardar/i }).click();
      const saveResponse = await saveResponsePromise;
      if (saveResponse.ok()) return;
      if (!transientStatuses.has(saveResponse.status())) {
        throw new Error(
          `Akeneo rechazó el guardado de ${product.identifier}: ${saveResponse.status()}`
        );
      }
      throw new Error(`Akeneo respondió ${saveResponse.status()} al guardar el producto.`);
    } catch (error) {
      lastError = error;
      if (attempt === 4 || !transientBrowserError(error)) throw error;
      await page.waitForTimeout(attempt * 2_000);
    }
  }
  throw lastError;
}

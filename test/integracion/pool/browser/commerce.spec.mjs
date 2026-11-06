import {test,expect} from '../../production/node_modules/@playwright/test/index.mjs';
import {readFile} from 'node:fs/promises';

test('Último destino visible: ISBN, precio aprobado, disponibilidad y carrito reales',async({page})=>{
 const fixture=JSON.parse(await readFile(new URL('../../../.local-integration/pool/commerce-fixture.json',import.meta.url),'utf8'));
 const url=process.env.STOREFRONT_URL??'http://storefront:8000';
 const response=await page.goto(`${url}/co/producto/${fixture.isbn}`);
 expect(response.ok()).toBeTruthy();
 await expect(page.getByRole('heading',{level:1})).toHaveText(fixture.title);
 await expect(page.locator('.specs')).toContainText(fixture.isbn);
 const cop=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(fixture.price);
 await expect(page.locator('.pdp__price')).toContainText(cop);
 await expect(page.locator('.pdp__stock')).toContainText(`${fixture.stock} disponibles`);
 const cover=page.getByAltText(`Portada de ${fixture.title}`);
 await expect(cover).toBeVisible();
 await expect.poll(()=>cover.evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true);
 await page.getByRole('button',{name:/Añadir —/}).click();
 await expect(page.getByText('✓ Añadido a tu bolsa')).toBeVisible();
 await page.screenshot({path:'.local-integration/pool/commerce-final.png',fullPage:true});
});

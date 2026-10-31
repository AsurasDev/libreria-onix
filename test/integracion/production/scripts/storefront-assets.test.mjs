import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCop,
  sourceReferencesExpectedAsset,
  validateAssetUrl
} from '../lib/storefront-ui.mjs';

test('acepta una imagen HTTPS propia y conserva su URL canónica', () => {
  const url = 'https://cdn.libreria.test/catalogo/portadas/libro-01.webp';
  assert.equal(validateAssetUrl(url, 'portada'), url);
});

test('rechaza URLs vacías, inseguras y proveedores de placeholders', () => {
  assert.throws(() => validateAssetUrl('', 'portada'), /falta la URL HTTPS/);
  assert.throws(
    () => validateAssetUrl('http://cdn.libreria.test/portada.webp', 'portada'),
    /debe usar HTTPS/
  );
  assert.throws(
    () => validateAssetUrl('https://picsum.photos/seed/libro/400/600', 'portada'),
    /placeholder/
  );
  assert.throws(
    () => validateAssetUrl('https://example.test/placeholder-cover.jpg', 'portada'),
    /placeholder/
  );
});

test('reconoce la imagen original detrás del optimizador de Next.js', () => {
  const expected = 'https://cdn.libreria.test/catalogo/portadas/libro-01.webp';
  const optimized = 'https://tienda.libreria.test/_next/image?url='
    + `${encodeURIComponent(expected)}&w=1080&q=85`;
  assert.equal(sourceReferencesExpectedAsset(expected, expected), true);
  assert.equal(sourceReferencesExpectedAsset(optimized, expected), true);
  assert.equal(
    sourceReferencesExpectedAsset('https://cdn.libreria.test/otra.webp', expected),
    false
  );
});

test('formatea precios con el mismo locale del storefront', () => {
  assert.match(formatCop(69000), /^\$\s*69\.000$/);
});

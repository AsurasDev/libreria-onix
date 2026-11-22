import assert from 'node:assert/strict';
import test from 'node:test';
import { findAkeneoOrphans } from '../../src/akeneo-orphans.mjs';

test('detecta productos Akeneo que no existen en Directus', () => {
  const products = [
    { identifier: '9797553066508', family: 'libro', enabled: true },
    { identifier: 'f2ed87da-89f3-4421-a34e-792214b10f34', family: null, enabled: false },
    { identifier: '9799514106193', family: 'libro', enabled: true }
  ];

  assert.deepEqual(findAkeneoOrphans(products, [
    '9797553066508', '9799514106193'
  ]), [{
    identifier: 'f2ed87da-89f3-4421-a34e-792214b10f34',
    family: null,
    enabled: false
  }]);
});

test('ignora entradas sin identificador y ordena el informe', () => {
  assert.deepEqual(findAkeneoOrphans([
    { identifier: 'z' }, {}, { identifier: 'a' }
  ], []), [
    { identifier: 'a', family: null, enabled: false },
    { identifier: 'z', family: null, enabled: false }
  ]);
});

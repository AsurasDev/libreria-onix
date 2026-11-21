import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'
const { storefrontError } = createLoader()('lib/util/storefront-error.ts')
test('translates service failures without exposing raw diagnostics',()=>{
 assert.match(storefrontError('Insufficient inventory for sku 123'),/No hay suficientes/)
 assert.match(storefrontError('card_declined'),/pago fue rechazado/)
 assert.match(storefrontError('Invalid promo code'),/código de descuento/)
 assert.match(storefrontError('Network error'),/conectar/)
 assert.equal(storefrontError('internal server error: secret stack trace'),'No pudimos completar la operación. Inténtalo de nuevo.')
})
test('retains actionable Spanish messages',()=>{
 assert.equal(storefrontError('No encontramos tu bolsa.'),'No encontramos tu bolsa.')
 assert.equal(storefrontError('Ingresa los datos de tu dirección.'),'Ingresa los datos de tu dirección.')
})

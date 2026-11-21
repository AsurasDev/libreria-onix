import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'
const { bookDelivery } = createLoader()('modules/literaria/lib/delivery.ts')
test('uses each imported book lead time',()=>{
 for(const days of [7,15,28])assert.match(bookDelivery({stock:0,allowBackorder:true,supplyOrigin:'import',leadDays:days}).detail,new RegExp(`${days} días`))
 assert.equal(bookDelivery({stock:0,allowBackorder:true,supplyOrigin:'import'}).label,'Importación bajo demanda')
})
test('does not call local orders or own stock an import',()=>{
 assert.equal(bookDelivery({stock:0,allowBackorder:true,supplyOrigin:'domestic',leadDays:3}).label,'Bajo pedido')
 assert.match(bookDelivery({stock:2,allowBackorder:true,supplyOrigin:'import',leadDays:15}).label,/En stock/)
 assert.equal(bookDelivery({stock:2,allowBackorder:true,supplyOrigin:'import',leadDays:15},3).label,'Importación bajo demanda')
})
test('does not invent a delivery date when missing',()=>{
 assert.match(bookDelivery({stock:0,allowBackorder:true}).detail,/por confirmar/)
 assert.match(bookDelivery({stock:0,allowBackorder:false}).label,/Agotado/)
})

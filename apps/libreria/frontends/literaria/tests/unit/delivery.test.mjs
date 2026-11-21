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
test('local stock never assumes Bogota before destination and never falls back to supplier',()=>{
 const local={stock:2,supplyType:'local',allowBackorder:true,supplyOrigin:'import',leadDays:15}
 assert.match(bookDelivery(local).detail,/Bogotá aproximadamente 1 día hábil/)
 assert.match(bookDelivery(local).detail,/5 días hábiles/)
 assert.match(bookDelivery(local,1,'Bogotá').detail,/1 día hábil en Bogotá/)
 assert.match(bookDelivery(local,1,'Medellín').detail,/5 días hábiles/)
 assert.equal(bookDelivery(local,3).inStock,false)
 assert.match(bookDelivery(local,3).label,/agotado/)
})

test('Bogota district punctuation and whitespace retain one business day',()=>{
 for(const city of [' Bogotá, D. C. ', 'BOGOTA  DC', 'Bogotá, Distrito Capital', 'Bogotá\u00a0D.C.'])
  assert.match(bookDelivery({stock:1,supplyType:'local'},1,city).detail,/1 día hábil en Bogotá/)
 for(const city of ['Bogotana','Medellín'])
  assert.match(bookDelivery({stock:1,supplyType:'local'},1,city).detail,/5 días hábiles/)
})

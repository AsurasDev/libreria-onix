import test from 'node:test'
import assert from 'node:assert/strict'
import {lineDelivery} from '../src/modules/literaria/lib/line-delivery.ts'
const local={variant_sku:'literaria-local-9788432251436',product:{metadata:{erpnext_supply_origin:'import',erpnext_lead_days:15}}}
test('local cart line retains local delivery even with imported product metadata',()=>{
 assert.match(lineDelivery(local),/1 día hábil.*5 días hábiles/)
 assert.match(lineDelivery(local,'Bogotá D.C.'),/1 día hábil/)
 assert.doesNotMatch(lineDelivery(local,'Bogotá'),/15 días/)
 assert.match(lineDelivery(local,'Cali'),/5 días hábiles/)
})
test('import variant retains Celesa delivery for all destinations',()=>{
 for(const city of [undefined,'Bogotá','Cali'])assert.match(lineDelivery({...local,variant_sku:'9788432251436'},city),/15 días hábiles/)
})
test('unknown supply does not invent local availability',()=>{
 assert.match(lineDelivery({variant_sku:'unknown'}),/por confirmar/)
})

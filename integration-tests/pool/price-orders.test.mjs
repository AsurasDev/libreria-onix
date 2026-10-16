import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clients,required,jsonRequest,eventually} from './api.mjs';

test('Cambio de PVP/importación llega a tienda sin alterar pedidos; cancelación libera reserva',async()=>{
 const f=JSON.parse(await readFile('.local-integration/pool/commerce-fixture.json','utf8'));
 const a=await clients();
 const erp=(path,o={})=>jsonRequest(required('ERPNEXT_URL'),path,{headers:{authorization:`token ${required('ERPNEXT_API_KEY')}:${required('ERPNEXT_API_SECRET')}`},...o});
 const keys=await a.medusa('/admin/api-keys?type=publishable');
 const store=(path,o={})=>jsonRequest(required('MEDUSA_BASE_URL'),path,{headers:{'x-publishable-api-key':keys.api_keys.find(k=>!k.revoked_at).token},...o});
 const {regions}=await store('/store/regions');const region=regions.find(r=>r.currency_code==='cop');
 const readProduct=()=>store(`/store/products/${f.productId}?`+new URLSearchParams({region_id:region.id,fields:'*variants.calculated_price,+variants.inventory_quantity'}));
 const {data:item}=await erp('/api/resource/Item/'+f.code);
 const {data:[fx]}=await erp('/api/resource/Book%20Daily%20FX?fields=["trm","usd_per_eur"]&order_by=run_date%20desc&limit_page_length=1');
 const price=Math.ceil((13+1)*Number(fx.trm)*Number(fx.usd_per_eur)+10000);
 try {
   await erp('/api/resource/Item/'+f.code,{method:'PUT',body:{custom_pvp_eur:13,custom_import_eur:1,custom_import_cop:10000}});
   await eventually(readProduct,r=>assert.equal(r.product.variants[0].calculated_price.calculated_amount,price));
   const {order}=await a.medusa(`/admin/orders/${f.orderId}?fields=id,*items`);
   assert.equal(order.items[0].unit_price,f.price,'Pedido Medusa conserva precio contratado');
   const {data:so}=await erp('/api/resource/Sales%20Order/'+f.salesOrder);
   assert.equal(so.items[0].rate,f.price,'Pedido ERP conserva precio contratado');
 } finally {
   await erp('/api/resource/Item/'+f.code,{method:'PUT',body:{custom_pvp_eur:item.custom_pvp_eur,custom_import_eur:item.custom_import_eur,custom_import_cop:item.custom_import_cop}});
 }
 await eventually(readProduct,r=>assert.equal(r.product.variants[0].calculated_price.calculated_amount,f.price));
 const address={first_name:'Prueba',last_name:'Cancelación',address_1:'Calle de prueba 2',city:'Bogota',country_code:'co',postal_code:'110111'};
 const {cart}=await store('/store/carts',{method:'POST',body:{region_id:region.id,email:'e2e@libreria.local',shipping_address:address,billing_address:address}});
 await store(`/store/carts/${cart.id}/line-items`,{method:'POST',body:{variant_id:f.variantId,quantity:1}});
 const {shipping_options}=await store(`/store/shipping-options?cart_id=${cart.id}`);
 await store(`/store/carts/${cart.id}/shipping-methods`,{method:'POST',body:{option_id:shipping_options[0].id}});
 const {payment_collection}=await store('/store/payment-collections',{method:'POST',body:{cart_id:cart.id}});
 await store(`/store/payment-collections/${payment_collection.id}/payment-sessions`,{method:'POST',body:{provider_id:'pp_system_default'}});
 const completed=await store(`/store/carts/${cart.id}/complete`,{method:'POST'});assert.equal(completed.type,'order');
 const bin=()=>erp('/api/resource/Bin?'+new URLSearchParams({filters:JSON.stringify({item_code:f.code,warehouse:'Estanteria Demo - LAD'}),fields:'["actual_qty","reserved_stock"]'}));
 await eventually(bin,r=>{assert.equal(r.data[0].actual_qty,2);assert.equal(r.data[0].reserved_stock,1);});
 await a.medusa(`/admin/orders/${completed.order.id}/cancel`,{method:'POST',body:{}});
 await eventually(bin,r=>{assert.equal(r.data[0].actual_qty,2);assert.equal(r.data[0].reserved_stock,0);});
 const query='/api/resource/Sales%20Order?'+new URLSearchParams({filters:JSON.stringify({custom_medusa_order_id:completed.order.id}),fields:'["name","docstatus"]'});
 await eventually(()=>erp(query),r=>{assert.equal(r.data.length,1);assert.equal(r.data[0].docstatus,2);});
 await eventually(readProduct,r=>assert.equal(r.product.variants[0].inventory_quantity,2));
});

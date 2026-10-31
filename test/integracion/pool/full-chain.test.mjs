import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {clients,required,jsonRequest,eventually,attr} from './api.mjs';
import {catalogFixtures} from '../fixtures/catalog.mjs';

const freshIsbn=()=>{
  const p='979'+String(Date.now()).slice(-9);
  return p+(10-[...p].reduce((a,n,i)=>a+Number(n)*(i%2?3:1),0)%10)%10;
};

test('E2E completo: ISBN ERP → catálogo → precio/stock tienda → compra → reserva → salida ERP',async(t)=>{
 const api=await clients(),isbn=freshIsbn(),code='E2E-FULL-'+isbn;
 const headers={authorization:`token ${required('ERPNEXT_API_KEY')}:${required('ERPNEXT_API_SECRET')}`};
 const erp=(path,o={})=>jsonRequest(required('ERPNEXT_URL'),path,{headers,...o});
 const create=async(type,body)=>(await erp('/api/resource/'+encodeURIComponent(type),{method:'POST',body})).data;
 const submit=async doc=>(await erp('/api/method/frappe.client.submit',{method:'POST',body:{doc}})).message;
 const {data:rates}=await erp('/api/resource/Book%20Daily%20FX?fields=["name","trm","usd_per_eur","eur_cop"]&order_by=run_date%20desc&limit_page_length=1');
 assert.equal(rates.length,1,'Ejecutar primero la carga diaria real');
 const expectedRate=Number(rates[0].trm)*Number(rates[0].usd_per_eur);
 assert.ok(Math.abs(Number(rates[0].eur_cop)-expectedRate)<0.000001);
 const expectedPrice=Math.ceil(12*expectedRate+9000);
 await create('Item',{item_code:code,item_name:code,item_group:required('ERPNEXT_TEST_ITEM_GROUP'),stock_uom:'Nos',is_stock_item:1,
   custom_commerce_enabled:1,custom_commerce_isbn:isbn,custom_commerce_mode:'hybrid',custom_commerce_lead_days:20,
   custom_commerce_supplier:'Distribuidora Iberica Demo EUR',custom_daily_import_price:1,custom_pvp_eur:12,custom_import_cop:9000,custom_import_eur:0});
 t.diagnostic(`Fixture: ${code}; ISBN ${isbn}`);
 const {data:[draft]}=await eventually(()=>api.directus(`/items/books?filter[isbn13][_eq]=${isbn}`),r=>{
   assert.equal(r.data.length,1);assert.equal(r.data[0].catalog_status,'draft');assert.ok(!r.data[0].title);
 });
 await eventually(()=>api.akeneo(`/api/rest/v1/products/${isbn}`),p=>assert.equal(p.enabled,false));
 const readProduct=()=>api.medusa(`/admin/products?handle=${isbn}&fields=id,title,status,metadata,*variants,*variants.prices`);
 const {products:[placeholder]}=await eventually(readProduct,r=>{assert.equal(r.products.length,1);assert.equal(r.products[0].status,'draft');});
 // Complete the bibliographic record through real Directus APIs. Shared fixture
 // authors/assets remain untouched; all new relationship rows belong to this ISBN.
 const {data:[source]}=await api.directus(`/items/books?filter[isbn13][_eq]=${catalogFixtures[0].isbn13}`);
 for(const collection of ['book_contributors','book_organizations','book_values','book_subjects','text_contents','supporting_resources']) {
   const {data:rows}=await api.directus(`/items/${collection}?filter[book_id][_eq]=${source.id}&limit=-1`);
   for(const original of rows) {
     const row={...original,book_id:draft.id};
     for(const key of ['id','date_created','date_updated','user_created','user_updated'])delete row[key];
     await api.directus(`/items/${collection}`,{method:'POST',body:row});
   }
 }
 const bibliography={active:true,catalog_status:'published',title:`Libro E2E ${isbn}`};
 for(const field of ['subtitle','product_form','page_count','edition_type','edition_number','edition_statement','publishing_status'])bibliography[field]=source[field];
 await api.directus(`/items/books/${draft.id}`,{method:'PATCH',body:bibliography});
 await submit(await create('Stock Entry',{stock_entry_type:'Material Receipt',company:'Libreria Aurora Demo',remarks:`Fixture ${code}`,
   items:[{item_code:code,qty:3,t_warehouse:'Estanteria Demo - LAD',basic_rate:30000}]}));
 await eventually(()=>api.akeneo(`/api/rest/v1/products/${isbn}`),p=>{assert.equal(p.enabled,true);assert.equal(attr(p,'onix_title'),bibliography.title);});
 const {products:[product]}=await eventually(readProduct,r=>{
   assert.equal(r.products.length,1);const p=r.products[0];assert.equal(p.id,placeholder.id);assert.equal(p.status,'published');
   assert.equal(p.metadata.directus_book_id,draft.id);assert.equal(p.metadata.erpnext_item_code,code);
   assert.equal(p.variants[0].prices.find(p=>p.currency_code==='cop')?.amount,expectedPrice);
 });
 const keys=await api.medusa('/admin/api-keys?type=publishable');
 const key=keys.api_keys.find(k=>!k.revoked_at)?.token;assert.ok(key,'Clave publicable real');
 const store=(path,o={})=>jsonRequest(required('MEDUSA_BASE_URL'),path,{headers:{'x-publishable-api-key':key},...o});
 const {regions}=await store('/store/regions');const region=regions.find(r=>r.currency_code==='cop');assert.ok(region);
 const readStore=()=>store(`/store/products/${product.id}?region_id=${region.id}&fields=${encodeURIComponent("id,title,variants.id,variants.manage_inventory,*variants.calculated_price,+variants.inventory_quantity")}`);
 await eventually(readStore,r=>{assert.equal(r.product.variants[0].inventory_quantity,3);assert.equal(r.product.variants[0].calculated_price.calculated_amount,expectedPrice);});
 const address={first_name:'Prueba',last_name:'Local',address_1:'Calle de prueba 1',city:'Bogota',country_code:'co',postal_code:'110111'};
 const {cart}=await store('/store/carts',{method:'POST',body:{region_id:region.id,email:'e2e@libreria.local',shipping_address:address,billing_address:address}});
 await store(`/store/carts/${cart.id}/line-items`,{method:'POST',body:{variant_id:product.variants[0].id,quantity:1}});
 const {shipping_options}=await store(`/store/shipping-options?cart_id=${cart.id}`);assert.ok(shipping_options.length);
 await store(`/store/carts/${cart.id}/shipping-methods`,{method:'POST',body:{option_id:shipping_options[0].id}});
 const {payment_collection}=await store('/store/payment-collections',{method:'POST',body:{cart_id:cart.id}});
 await store(`/store/payment-collections/${payment_collection.id}/payment-sessions`,{method:'POST',body:{provider_id:'pp_system_default'}});
 const completed=await store(`/store/carts/${cart.id}/complete`,{method:'POST'});
 assert.equal(completed.type,'order');const order=completed.order;
 const soQuery='/api/resource/Sales%20Order?'+new URLSearchParams({filters:JSON.stringify({custom_medusa_order_id:order.id}),fields:JSON.stringify(['name','docstatus'])});
 const {data:[salesOrder]}=await eventually(()=>erp(soQuery),r=>{assert.equal(r.data.length,1);assert.equal(r.data[0].docstatus,1);});
 const binQuery='/api/resource/Bin?'+new URLSearchParams({filters:JSON.stringify({item_code:code,warehouse:'Estanteria Demo - LAD'}),fields:JSON.stringify(['actual_qty','reserved_stock'])});
 await eventually(()=>erp(binQuery),r=>{assert.equal(r.data[0].actual_qty,3);assert.equal(r.data[0].reserved_stock,1);});
 await eventually(readStore,r=>assert.equal(r.product.variants[0].inventory_quantity,2));
 const {stock_locations}=await api.medusa('/admin/stock-locations');const location=stock_locations.find(l=>l.name==='warehouse-co');
 await api.medusa(`/admin/orders/${order.id}/fulfillments`,{method:'POST',body:{location_id:location.id,items:[{id:order.items[0].id,quantity:1}],no_notification:true}});
 await eventually(()=>erp(binQuery),r=>{assert.equal(r.data[0].actual_qty,2);assert.equal(r.data[0].reserved_stock,0);});
 await eventually(readStore,r=>assert.equal(r.product.variants[0].inventory_quantity,2));
 await new Promise(resolve=>setTimeout(resolve,65000));
 assert.equal((await erp(soQuery)).data.length,1);
 assert.equal((await erp(binQuery)).data[0].actual_qty,2,'Reintento no descuenta dos veces');
 const manifest={isbn,code,directusId:draft.id,productId:product.id,variantId:product.variants[0].id,orderId:order.id,salesOrder:salesOrder.name,price:expectedPrice,stock:2,title:bibliography.title};
 await writeFile('.local-integration/pool/commerce-fixture.json',JSON.stringify(manifest,null,2));
 t.diagnostic(JSON.stringify(manifest));
});

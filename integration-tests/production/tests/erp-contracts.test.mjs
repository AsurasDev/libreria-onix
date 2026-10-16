import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {clients,jsonRequest,eventually} from '../../pool/api.mjs';
import {catalogFixtures} from '../../fixtures/catalog.mjs';

const run=process.env.PRODUCTION_CONTRACT_RUN;
assert.equal(process.env.TEST_TARGET,'production');
assert.match(run??'',/^ERP-PROD-[0-9]{14}$/);
const allowed={DIRECTUS_URL:'directus-production-664a.up.railway.app',AKENEO_BASE_URL:'akeneo-production-8ce9.up.railway.app',MEDUSA_BASE_URL:'backend-production-c60ba.up.railway.app',ERPNEXT_URL:'erpnext-production-4dd6.up.railway.app'};
for(const [key,host] of Object.entries(allowed)){const url=new URL(process.env[key]);assert.equal(url.protocol,'https:');assert.equal(url.host,host,`Destino de producción ${key}`);}
const secret=JSON.parse(await readFile('.production-integration/erpnext-secrets.json','utf8'));
process.env.ERPNEXT_API_KEY=secret.ERP_API_KEY;process.env.ERPNEXT_API_SECRET=secret.ERP_API_SECRET;
const folder=`.production-integration/${run}`;await mkdir(folder,{recursive:true});
const manifest={run,startedAt:new Date().toISOString(),books:[],purpose:'Libros ficticios para contrato; se retiran de publicación al finalizar'};
const save=()=>writeFile(`${folder}/manifest.json`,JSON.stringify(manifest,null,2));
const erp=(path,o={})=>jsonRequest(process.env.ERPNEXT_URL,path,{headers:{authorization:`token ${secret.ERP_API_KEY}:${secret.ERP_API_SECRET}`},...o});
const create=async(type,body)=>(await erp('/api/resource/'+encodeURIComponent(type),{method:'POST',body})).data;
const submit=async(doc)=>(await erp('/api/method/frappe.client.submit',{method:'POST',body:{doc}})).message;
const wait=(read,check)=>eventually(read,check,{timeout:600000,interval:5000});
const isbn=(n)=>{const p='979'+String(Date.now()).slice(-7)+String(n).padStart(2,'0');return p+(10-[...p].reduce((s,c,i)=>s+Number(c)*(i%2?3:1),0)%10)%10;};

test('Contratos de producción ERPNext → Directus → Akeneo → Medusa, grupo ficticio', {timeout:1800000},async t=>{
 const api=await clients();
 const {api_keys}=await api.medusa('/admin/api-keys?type=publishable');const key=api_keys.find(k=>!k.revoked_at).token;
 const store=(path,o={})=>jsonRequest(process.env.MEDUSA_BASE_URL,path,{headers:{'x-publishable-api-key':key},...o});
 const {regions}=await store('/store/regions');const region=regions.find(r=>r.currency_code==='cop');assert.ok(region);
 const {data:[fx]}=await wait(()=>erp('/api/resource/Book%20Daily%20FX?fields=["name","trm","usd_per_eur","eur_cop"]&order_by=run_date%20desc&limit_page_length=1'),r=>assert.equal(r.data.length,1,'Carga diaria oficial registrada'));
 const rate=Number(fx.trm)*Number(fx.usd_per_eur);assert.ok(Math.abs(rate-fx.eur_cop)<0.000001);manifest.fx=fx;
 await t.test('Contrato de borrador y autenticación de inventario',async()=>{
   const {data}=await api.directus('/fields/books');for(const field of ['title','product_form'])assert.equal(data.find(f=>f.field===field).schema.is_nullable,true);
   await jsonRequest(process.env.MEDUSA_BASE_URL,'/admin/erpnext/snapshot',{method:'POST',body:{},expected:401});
   await api.medusa('/admin/erpnext/snapshot',{method:'POST',body:{isbn:'CONTRATO-INVALIDO'},expected:422});
 });
 const specs=[
  {title:'El faro de papel azul',mode:'on_demand',qty:0,pvp:12,impEUR:1,impCOP:9000},
  {title:'Cartas del jardin invisible',mode:'hybrid',qty:3,pvp:15,impEUR:0,impCOP:8000},
  {title:'La ciudad de los relojes dormidos',mode:'stock',qty:4,price:42000,local:true},
  {title:'El mapa de las nubes pequeñas',mode:'on_demand',qty:0,price:35000,local:true},
  {title:'Una biblioteca bajo la luna',mode:'stock',qty:2,price:28000,own:true}
 ];
 try {
  for(const [i,spec] of specs.entries()) {
   const b={...spec,isbn:isbn(i),code:`${run}-${i+1}`};manifest.books.push(b);await save();
   const existing=await erp('/api/resource/Item/'+b.code,{expected:404});assert.ok(existing);
   assert.equal((await api.directus(`/items/books?filter[isbn13][_eq]=${b.isbn}`)).data.length,0,'ISBN nuevo: no sobrescribir catálogo');
   await create('Item',{item_code:b.code,item_name:`[PRUEBA ERP] ${b.title}`,item_group:'Pruebas Contrato',stock_uom:'Nos',is_stock_item:1,custom_commerce_enabled:1,custom_commerce_isbn:b.isbn,custom_commerce_mode:b.mode,
    custom_commerce_supplier:b.own?null:b.local?'Proveedor Ficticio Colombia':'Proveedor Ficticio Espana',custom_commerce_lead_days:b.local?3:20,
    custom_daily_import_price:b.pvp?1:0,custom_pvp_eur:b.pvp??0,custom_import_eur:b.impEUR??0,custom_import_cop:b.impCOP??0});
   b.expectedPrice=b.pvp?Math.ceil((b.pvp+b.impEUR)*rate+b.impCOP):b.price;
   if(!b.pvp)await submit(await create('Book Commerce Price',{item_code:b.code,currency:'COP',unit_cost:b.price,exchange_rate:1,import_unit_cost:0,margin_percent:0,rounding:1,landed_unit_cost:b.price,suggested_price:b.price,valid_until:new Date(Date.now()+30*86400000).toISOString().slice(0,10),notes:`${run}: precio ficticio autorizado para contrato`}));
   if(b.qty)await submit(await create('Stock Entry',{stock_entry_type:'Material Receipt',company:'Pruebas Integracion Libreria',remarks:run,items:[{item_code:b.code,qty:b.qty,t_warehouse:'Pruebas Contrato - PIL',basic_rate:10000}]}));
  }
  await save();
  const {data:[source]}=await api.directus(`/items/books?filter[isbn13][_eq]=${catalogFixtures[0].isbn13}`);assert.ok(source,'Ficha ficticia base existente');
  for(const b of manifest.books)await t.test(`${b.title}: ISBN → borrador → precio y disponibilidad ${b.mode}`,async()=>{
   const {data:[draft]}=await wait(()=>api.directus(`/items/books?filter[isbn13][_eq]=${b.isbn}`),r=>{assert.equal(r.data.length,1);assert.equal(r.data[0].catalog_status,'draft');assert.ok(!r.data[0].title);});
   b.directusId=draft.id;await save();
   await wait(()=>api.akeneo(`/api/rest/v1/products/${b.isbn}`),p=>assert.equal(p.enabled,false));
   const readProduct=()=>api.medusa(`/admin/products?handle=${b.isbn}&fields=id,title,status,metadata,*variants,*variants.prices`);
   const {products:[placeholder]}=await wait(readProduct,r=>{assert.equal(r.products.length,1);assert.equal(r.products[0].status,'draft');});
   b.productId=placeholder.id;
   for(const collection of ['book_contributors','book_organizations','book_values','book_subjects','text_contents','supporting_resources']) {
    const {data:rows}=await api.directus(`/items/${collection}?filter[book_id][_eq]=${source.id}&limit=-1`);
    for(const original of rows){const row={...original,book_id:draft.id};for(const k of ['id','date_created','date_updated','user_created','user_updated'])delete row[k];await api.directus(`/items/${collection}`,{method:'POST',body:row});}
   }
   const patch={title:`[PRUEBA ERP] ${b.title}`,active:true,catalog_status:'published'};
   for(const f of ['subtitle','product_form','page_count','edition_type','edition_number','edition_statement','publishing_status'])patch[f]=source[f];
   await api.directus(`/items/books/${draft.id}`,{method:'PATCH',body:patch});
   await wait(()=>api.akeneo(`/api/rest/v1/products/${b.isbn}`),p=>{assert.equal(p.enabled,true);assert.equal(p.values.onix_title[0].data,patch.title);});
   const {products:[product]}=await wait(readProduct,r=>{const p=r.products[0];assert.equal(p.id,placeholder.id);assert.equal(p.status,'published');assert.equal(p.title,patch.title);assert.equal(p.variants[0].prices.find(p=>p.currency_code==='cop').amount,b.expectedPrice);});
   b.variantId=product.variants[0].id;await save();
   const readStore=()=>store(`/store/products/${product.id}?`+new URLSearchParams({region_id:region.id,fields:'*variants.calculated_price,+variants.inventory_quantity'}));
   await wait(readStore,r=>{const v=r.product.variants[0];assert.equal(v.calculated_price.calculated_amount,b.expectedPrice);assert.equal(v.inventory_quantity,b.qty);assert.equal(v.allow_backorder,b.mode!=='stock');});
   b.verifiedAt=new Date().toISOString();await save();
  });
  await t.test('Actualizar metadatos conserva ISBN, producto y variante',async()=>{
   const b=manifest.books[0],title=`[PRUEBA ERP] ${b.title} — revisión`;
   await api.directus(`/items/books/${b.directusId}`,{method:'PATCH',body:{title}});
   await wait(()=>api.medusa(`/admin/products/${b.productId}?fields=id,title,*variants`),r=>{assert.equal(r.product.title,title);assert.equal(r.product.variants[0].id,b.variantId);});
  });
 } finally {
  for(const b of manifest.books) {
   // Retain the audit group, but withdraw its fictional books from public sale.
   const {data}=await api.directus(`/items/books?filter[isbn13][_eq]=${b.isbn}`);
   if(data.length===1 && data[0].identity_key==='erpnext:'+b.isbn){b.directusId=data[0].id;await api.directus(`/items/books/${b.directusId}`,{method:'PATCH',body:{active:false,catalog_status:'draft'}});}
  }
  manifest.retiredAt=new Date().toISOString();await save();
 }
 await t.test('Grupo ficticio retirado del catálogo público',async()=>{
  for(const b of manifest.books){await wait(()=>api.akeneo(`/api/rest/v1/products/${b.isbn}`),r=>assert.equal(r.enabled,false));await wait(()=>api.medusa(`/admin/products/${b.productId}?fields=id,status`),r=>assert.equal(r.product.status,'draft'));await wait(()=>store(`/store/products/${b.productId}`,{expected:404}),r=>assert.ok(r));}
 });
 manifest.completedAt=new Date().toISOString();await save();
});

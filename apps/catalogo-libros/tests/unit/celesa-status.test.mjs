import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyCelesaCases} from '../../src/celesa-status.mjs';
const isbn='9788433980830';
const item={isbn,bookstore_id:'literaria',expected_public:true,expected_price_cop:50000,expected_lead_days:15};
const store={api_url:'http://medusa.invalid',public_url:'https://store.invalid',publishable_key:'pk_qa',page_template:'/co/products/{handle}'};
const deps = (patch={})=>({
 directus:{request:async(path)=>({data:path.includes('pending_books')?[{book_id:'d1',extraction_status:'completed'}]:[{id:'d1',isbn13:isbn,catalog_status:'approved',active:true,title:'Libro exacto'}]})},
 akeneo:{request:async()=>({identifier:isbn,enabled:true,values:{onix_title:[{data:'Libro exacto'}]}})},
 stores:{literaria:store},
 json:async()=>({products:[{id:'p1',handle:'libro',title:'Libro exacto',metadata:{erpnext_lead_days:15},variants:[{sku:isbn,allow_backorder:true,calculated_price:{currency_code:'cop',calculated_amount:50000}}]}]}),
 page:async()=>({ok:true,text:async()=>`<h1>Libro exacto</h1><p>ISBN ${isbn}</p><p>$ 50.000 · 15 días hábiles</p>`}),...patch
});
test('all stages confirm exact ISBN, COP price and rendered public text',async()=>{
 const [report]=await verifyCelesaCases([item],deps());
 assert.equal(report.status,'confirmed');
 assert.equal(report.public_url,'https://store.invalid/co/products/libro');
 assert(Object.values(report.stages).every(x=>x==='confirmed'));
 assert(!JSON.stringify(report).includes('pk_qa'));
});
test('invalid ISBNs, foreign stores and oversized probes are rejected',async()=>{
 for(const cases of [null,[{...item,isbn:'123'}],[{...item,bookstore_id:'unknown'}],Array(11).fill(item)]) await assert.rejects(verifyCelesaCases(cases,deps()));
 assert.deepEqual(await verifyCelesaCases([],deps()),[]);
});
test('no public change is distinct from publication; catalog stages are still checked',async()=>{
 const [r]=await verifyCelesaCases([{...item,expected_public:false}],deps({stores:{}}));
 assert.equal(r.status,'confirmed');
 assert.equal(r.stages.storefront,'no_public_change_expected');
});
test('missing config is reported without guessing another storefront',async()=>{
 const [r]=await verifyCelesaCases([item],deps({stores:{}}));
 assert.equal(r.stages.medusa,'configuration_missing'); assert.equal(r.status,'pending');
});
test('source ambiguity and inaccessible PIM never count as approval',async()=>{
 const [r]=await verifyCelesaCases([item],deps({directus:{request:async()=>({data:[]})},akeneo:{request:async()=>{throw Error('private details');}}}));
 assert.equal(r.status,'pending'); assert.equal(r.stages.directus,'pending');
 assert(!JSON.stringify(r).includes('private details'));
 const [denied]=await verifyCelesaCases([item],deps({directus:{request:async()=>{throw Error();}}}));
 assert.equal(denied.stages.directus,'inaccessible');
});
test('wrong edition, disabled PIM, wrong price or script-only ISBN remain pending',async()=>{
 const [wrong]=await verifyCelesaCases([item],deps({json:async()=>({products:[{variants:[{sku:'another'}]}]}),akeneo:{request:async()=>({identifier:isbn,enabled:false})}}));
 assert.equal(wrong.status,'pending');
 const [price]=await verifyCelesaCases([{...item,expected_price_cop:1}],deps());
 assert.equal(price.stages.medusa,'pending');
 const [script]=await verifyCelesaCases([item],deps({page:async()=>({ok:true,text:async()=>`<h1>Libro exacto</h1><script>${isbn}</script>`})}));
 assert.equal(script.stages.storefront,'pending');
});
test('timeouts and incompatible public origins are inconclusive',async()=>{
 const [r]=await verifyCelesaCases([item],deps({json:async()=>{throw Error();}}));
 assert.equal(r.status,'pending');
 const [origin]=await verifyCelesaCases([item],deps({stores:{literaria:{...store,page_template:'https://other.invalid/{handle}'}}}));
 assert.equal(origin.status,'pending');
});
test('sold out or stale delivery never confirms an existing public product',async()=>{
 const make = (metadata,variant)=>deps({json:async()=>({products:[{id:'p1',handle:'libro',title:'Libro exacto',metadata,variants:[{sku:isbn,calculated_price:{currency_code:'cop',calculated_amount:50000},...variant}]}]})});
 for (const d of [make({erpnext_lead_days:15},{inventory_quantity:0,allow_backorder:false}),make({erpnext_lead_days:5},{inventory_quantity:2})]) {
  assert.equal((await verifyCelesaCases([item],d))[0].stages.medusa,'pending');
 }
 assert.equal((await verifyCelesaCases([item],make({erpnext_lead_days:15},{inventory_quantity:2})))[0].status,'confirmed');
});
test('rendered HTML entities are read as visible customer text',async()=>{
 const title='Libro & memoria';
 const d=deps({directus:{request:async(path)=>({data:path.includes('pending_books')?[{book_id:'d1',extraction_status:'completed'}]:[{id:'d1',isbn13:isbn,title,active:true,catalog_status:'published'}]})},
  akeneo:{request:async()=>({identifier:isbn,enabled:true,values:{onix_title:[{data:title}]}})},
  json:async()=>({products:[{title,handle:'libro',metadata:{erpnext_lead_days:15},variants:[{sku:isbn,allow_backorder:true,calculated_price:{currency_code:'cop',calculated_amount:50000}}]}]}),
  page:async()=>({ok:true,text:async()=>`<h1>Libro &amp; memoria</h1><p>${isbn} 50.000 · 15 d&#237;as h&#x00E1;biles &#99999999;</p>`})});
 assert.equal((await verifyCelesaCases([item],d))[0].status,'confirmed');
});
test('an extraction in progress cannot certify publication from an older product',async()=>{
 const d=deps();const original=d.directus.request;
 d.directus.request=async path=>path.includes('pending_books')?{data:[{book_id:'d1',extraction_status:'processing'}]}:original(path);
 assert.equal((await verifyCelesaCases([item],d))[0].stages.directus,'pending');
});

test('withdrawal requires the exact supplier variant to be unavailable',async()=>{
 const withdrawn={...item,expected_public:false,expected_available:false,expected_price_cop:null,expected_lead_days:null};
 const product={handle:'libro',title:'Libro exacto',variants:[{sku:isbn,inventory_quantity:0,allow_backorder:false}]};
 const make=(products,text=`<h1>Libro exacto</h1><p>${isbn} Agotado</p>`)=>deps({json:async()=>({products}),page:async()=>({ok:true,text:async()=>text})});
 assert.equal((await verifyCelesaCases([withdrawn],make([product])))[0].status,'confirmed');
 assert.equal((await verifyCelesaCases([withdrawn],make([])))[0].status,'confirmed');
 assert.equal((await verifyCelesaCases([withdrawn],make([product,product])))[0].status,'pending');
 assert.equal((await verifyCelesaCases([withdrawn],make([{...product,variants:[{sku:isbn,allow_backorder:true}]}])))[0].status,'pending');
 assert.equal((await verifyCelesaCases([withdrawn],make([product],`<h1>Libro exacto</h1><p>${isbn} Disponible</p>`)))[0].stages.storefront,'pending');
 const local={...product,variants:[...product.variants,{sku:isbn+'-local',inventory_quantity:2}]};
 assert.equal((await verifyCelesaCases([withdrawn],make([local])))[0].stages.medusa,'confirmed');
});

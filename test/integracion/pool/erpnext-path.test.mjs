import test from 'node:test';
import assert from 'node:assert/strict';
import {clients,required,jsonRequest,eventually} from './api.mjs';

// Each run owns a new item/ISBN. Keep its identifiers on failure for diagnosis;
// never delete shared demo books or submitted accounting/stock documents.
function freshIsbn() {
  const prefix='979'+String(Date.now()).slice(-9);
  const check=(10-[...prefix].reduce((sum,n,i)=>sum+Number(n)*(i%2?3:1),0)%10)%10;
  return prefix+check;
}

test('ERPNext → Directus → Akeneo → Medusa: alta ISBN pendiente y sin duplicados',async(t)=>{
  const api=await clients();
  const isbn=freshIsbn(), code=`E2E-ERP-${isbn}`;
  const headers={authorization:`token ${required('ERPNEXT_API_KEY')}:${required('ERPNEXT_API_SECRET')}`};
  const erp=(path,options={})=>jsonRequest(required('ERPNEXT_URL'),path,{headers,...options});
  const {data:item}=await erp('/api/resource/Item',{method:'POST',body:{
    item_code:code,item_name:code,item_group:required('ERPNEXT_TEST_ITEM_GROUP'),stock_uom:'Nos',is_stock_item:1,
    custom_commerce_enabled:1,custom_commerce_isbn:isbn,custom_commerce_mode:'stock',
  }});
  assert.equal(item.custom_commerce_isbn,isbn);
  t.diagnostic(`Fixture propio: ERPNext=${code}; ISBN=${isbn}`);
  const readDirectus=()=>api.directus(`/items/books?filter[isbn13][_eq]=${isbn}`);
  const {data:[book]}=await eventually(readDirectus,r=>{
    assert.equal(r.data.length,1);assert.equal(r.data[0].isbn13,isbn);assert.equal(r.data[0].catalog_status,'draft');
    assert.ok(!r.data[0].title,'No inventar datos bibliográficos');
  });
  await eventually(()=>api.akeneo(`/api/rest/v1/products/${isbn}`),p=>{
    assert.equal(p.identifier,isbn);assert.equal(p.enabled,false);
  });
  const readMedusa=()=>api.medusa(`/admin/products?handle=${isbn}&fields=id,status,metadata,*variants`);
  const {products:[product]}=await eventually(readMedusa,r=>{
    assert.equal(r.products.length,1);assert.equal(r.products[0].status,'draft');
    assert.equal(r.products[0].variants[0].sku,isbn);
  });
  // A real second source event tests idempotency through the integration, not by
  // invoking the destination's reconciler on behalf of the system under test.
  await erp(`/api/resource/Item/${code}`,{method:'PUT',body:{description:'Segundo evento E2E'}});
  await new Promise(resolve=>setTimeout(resolve,Number(process.env.SYNC_SETTLE_MS??35000)));
  const finalDirectus=await readDirectus();assert.equal(finalDirectus.data.length,1);
  assert.equal(finalDirectus.data[0].id,book.id);
  const final=await readMedusa();assert.equal(final.products.length,1);assert.equal(final.products[0].id,product.id);
});

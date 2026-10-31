import test from 'node:test';
import assert from 'node:assert/strict';
import {clients,required,jsonRequest} from './api.mjs';

let api;
test.before(async()=>{api=await clients();});
test('Directus: contrato para alta solo con ISBN y estado borrador',async()=>{
  const {data}=await api.directus('/fields/books');
  const byName=Object.fromEntries(data.map(x=>[x.field,x]));
  assert.equal(byName.isbn13.schema.is_unique,true);
  assert.equal(byName.title.schema.is_nullable,true);
  assert.equal(byName.product_form.schema.is_nullable,true);
  assert.ok(byName.catalog_status.meta.options.choices.some(x=>x.value==='draft'));
});
test('Akeneo: familia libro conserva identificación y campos bibliográficos',async()=>{
  const family=await api.akeneo('/api/rest/v1/families/libro');
  for(const field of ['sku','onix_title','onix_price']) assert.ok(family.attributes.includes(field),field);
});
test('Medusa: moneda de la tienda y bodega Colombia',async()=>{
  const {regions}=await api.medusa('/admin/regions');
  assert.ok(regions.some(r=>r.currency_code==='cop' && r.countries.some(c=>c.iso_2==='co')));
  const {stock_locations}=await api.medusa('/admin/stock-locations');
  assert.ok(stock_locations.some(l=>l.name==='warehouse-co'));
});
test('Medusa: el snapshot de ERPNext exige autenticación',async()=>{
  await jsonRequest(required('MEDUSA_BASE_URL'),'/admin/erpnext/snapshot',{method:'POST',body:{},expected:401});
});
test('Medusa: payloads inválidos no modifican inventario',async()=>{
  await api.medusa('/admin/erpnext/snapshot',{method:'POST',body:{isbn:'ISBN-INVALIDO'},expected:422});
});
test('ERPNext: API de Item, tasas, precios y movimientos',async()=>{
  const url=required('ERPNEXT_URL');
  const headers={authorization:`token ${required('ERPNEXT_API_KEY')}:${required('ERPNEXT_API_SECRET')}`};
  for(const doctype of ['Item','Currency Exchange','Item Price','Stock Reservation Entry','Delivery Note']) {
    const result=await jsonRequest(url,`/api/resource/${encodeURIComponent(doctype)}?limit_page_length=1`,{headers});
    assert.ok(Array.isArray(result.data),doctype);
  }
});

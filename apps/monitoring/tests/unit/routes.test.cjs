const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {route,method,traffic}=require('../../agent/routes.cjs');
test('route labels stay bounded and discard identifiers and queries',()=>{
 for(let i=0;i<1000;i++) {
  assert.equal(route(`/store/carts/cart_${i}/line-items/item_${i}?email=a@b.c`,'medusa'),'cart');
  assert.equal(route(`/producto/book-${i}?token=secret`,'storefront'),'product');
  assert.equal(route(`/unknown-${i}`,'storefront'),'other');
 }
});

test('route, method and traffic labels cover every bounded outcome',()=>{
 const cases=[
  [undefined,'storefront','home'],
  ['/api/health','storefront','health'],
  ['/api/telemetry/client.js','storefront','telemetry'],
  ['/_next/static/app.js','storefront','asset'],
  ['/images/cover.webp','storefront','asset'],
  ['/store/mercadopago/preferences','medusa','payment'],
  ['/store/customers/me','medusa','account'],
  ['/auth/customer/emailpass','medusa','admin_auth'],
  ['/store/regions','medusa','store_other'],
  ['/webhooks/medusa','medusa','other'],
  ['/es','storefront','home'],
  ['/es/coleccion/todos','storefront','catalog'],
  ['/buscar','storefront','search'],
  ['/cart','storefront','cart'],
  ['/checkout/address','storefront','checkout'],
  ['/wishlist','storefront','account'],
 ];
 for(const [raw,service,expected] of cases) assert.equal(route(raw,service),expected,raw);
 assert.equal(method('TRACE'),'OTHER');
 assert.equal(traffic({'x-literaria-synthetic':'1'}),'synthetic');
 assert.equal(traffic({'user-agent':'LiterariaMonitor/1.0'}),'synthetic');
 assert.equal(traffic({}),'real');
});

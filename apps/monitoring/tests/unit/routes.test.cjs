const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {route}=require('../../agent/routes.cjs');
test('route labels stay bounded and discard identifiers and queries',()=>{
 for(let i=0;i<1000;i++) {
  assert.equal(route(`/store/carts/cart_${i}/line-items/item_${i}?email=a@b.c`,'medusa'),'cart');
  assert.equal(route(`/producto/book-${i}?token=secret`,'storefront'),'product');
  assert.equal(route(`/unknown-${i}`,'storefront'),'other');
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {clients,eventually,attr} from './api.mjs';
import {catalogFixtures} from '../fixtures/catalog.mjs';

let api;
test.before(async()=>{api=await clients();});
for(const fixture of catalogFixtures) {
  test(`Directus → Akeneo: ISBN ${fixture.isbn13}, identidad y título`,async()=>{
    const {data}=await api.directus(`/items/books?filter[isbn13][_eq]=${fixture.isbn13}`);
    assert.equal(data.length,1,'ISBN único en Directus');
    const pim=await eventually(()=>api.akeneo(`/api/rest/v1/products/${fixture.isbn13}`),p=>{
      assert.equal(p.identifier,data[0].isbn13);assert.equal(attr(p,'onix_title'),data[0].title);
    });
    assert.equal(pim.enabled,Boolean(data[0].active)&&data[0].catalog_status!=='draft');
  });
  test(`Akeneo/Directus → Medusa: ISBN ${fixture.isbn13}, título y vínculos`,async()=>{
    const {data}=await api.directus(`/items/books?filter[isbn13][_eq]=${fixture.isbn13}`);
    const pim=await api.akeneo(`/api/rest/v1/products/${fixture.isbn13}`);
    const {products}=await api.medusa(`/admin/products?handle=${fixture.isbn13}&fields=id,title,status,metadata,*variants`);
    assert.equal(products.length,1);const p=products[0];
    assert.equal(p.title,attr(pim,'onix_title'));assert.equal(p.metadata.directus_book_id,data[0].id);
    assert.equal(p.variants.length,1);assert.equal(p.variants[0].sku,fixture.isbn13);
    assert.equal(p.status,'published');assert.equal(p.metadata.catalog_sync_status,'ready');
  });
}

test('Medusa: reconciliar dos veces conserva producto, variante e inventario',async()=>{
  for(const f of catalogFixtures) {
    const a=(await api.medusa('/admin/catalog/reconcile',{method:'POST',body:{isbn:f.isbn13}})).result;
    const b=(await api.medusa('/admin/catalog/reconcile',{method:'POST',body:{isbn:f.isbn13}})).result;
    assert.equal(a.status,'ready');assert.equal(b.status,'ready');
    for(const key of ['productId','variantId','inventoryItemId']) {assert.ok(a[key]);assert.equal(a[key],b[key]);}
  }
});

test('Actualización automática: Directus → Akeneo → Medusa sin reconciliación manual',async()=>{
  const isbn=catalogFixtures[0].isbn13;
  const {data:[book]}=await api.directus(`/items/books?filter[isbn13][_eq]=${isbn}`);
  const title=`${book.title} · actualización ${Date.now()}`;
  try {
    await api.directus(`/items/books/${book.id}`,{method:'PATCH',body:{title}});
    await eventually(()=>api.akeneo(`/api/rest/v1/products/${isbn}`),p=>assert.equal(attr(p,'onix_title'),title));
    await eventually(()=>api.medusa(`/admin/products?handle=${isbn}`),r=>assert.equal(r.products[0]?.title,title),{timeout:360_000});
  } finally {
    await api.directus(`/items/books/${book.id}`,{method:'PATCH',body:{title:book.title}});
    await eventually(()=>api.akeneo(`/api/rest/v1/products/${isbn}`),p=>assert.equal(attr(p,'onix_title'),book.title));
    await eventually(()=>api.medusa(`/admin/products?handle=${isbn}`),r=>assert.equal(r.products[0]?.title,book.title),{timeout:360_000});
  }
});

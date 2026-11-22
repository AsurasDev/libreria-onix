import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'
const brand={ isFilosofica:true, isSegundazo:false, isSeparateBookstore:true, storeName:'Filosófica', storeSalesChannelId:'sc_filosofica' }
test('Filosófica has its own storefront identity in navigation and checkout',async()=>{
 const load=createLoader({...nextMocks,'@lib/store-brand':brand})
 for(const path of ['modules/literaria/components/Nav.tsx','app/[countryCode]/(checkout)/layout.tsx']){
  const Component=load(path).default
  const html=await renderHtml(React.createElement(Component,{cartCount:0,onSearch(){}},'Compra'))
  assert.match(html,/Filosófica/);assert.doesNotMatch(html,/Literaria|Segundazo/)
 }
})
test('the same ISBN has distinct URLs in Literaria and Filosófica',()=>{
 const {bookSlug,cartBookPath}=createLoader()('modules/literaria/lib/book-url.ts')
 const isbn='9788433980830',handle=`filosofica-${isbn}`
 assert.equal(bookSlug({title:'Libro',isbn,handle}),handle)
 assert.equal(cartBookPath({product:{title:'Libro',handle,metadata:{isbn}}}),`/producto/${handle}`)
 assert.notEqual(bookSlug({title:'Libro',isbn,handle:isbn}),handle)
})

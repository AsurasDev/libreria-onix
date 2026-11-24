import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'
const brand={ isFilosofica:true, isSegundazo:false, isSeparateBookstore:true, storeName:'Filosófica', storeSalesChannelId:'sc_filosofica' }
test('Filosófica has its own storefront identity in navigation and checkout',async()=>{
 const load=createLoader({...nextMocks,'@lib/store-brand':brand})
 // The storefront nav is Filosófica's own (#57); the checkout layout keeps the brand name.
 for(const path of ['modules/filosofica/components/Nav.tsx','app/[countryCode]/(checkout)/layout.tsx']){
  const Component=load(path).default
  const html=await renderHtml(React.createElement(Component,{cartCount:0,onSearch(){}},'Compra'))
  assert.match(html,/Filosófica|filosófica\./);assert.doesNotMatch(html,/Literaria|Segundazo/)
 }
})
test('the same ISBN has distinct URLs in Literaria and Filosófica',()=>{
 const {bookSlug,cartBookPath}=createLoader()('modules/literaria/lib/book-url.ts')
 const isbn='9788433980830',handle=`filosofica-${isbn}`
 assert.equal(bookSlug({title:'Libro',isbn,handle}),handle)
 assert.equal(cartBookPath({product:{title:'Libro',handle,metadata:{isbn}}}),`/producto/${handle}`)
 assert.notEqual(bookSlug({title:'Libro',isbn,handle:isbn}),handle)
})

test('Filosófica owns its philosophy home copy without requesting Literaria metadata', async () => {
 const {getStoreTexts}=createLoader()('modules/literaria/data/store-texts.ts')
 const texts=await getStoreTexts()
 assert.match(texts.hero_tagline,/Filosofía/)
 assert.match(texts.hero_subtitle,/pensamiento crítico/)
})

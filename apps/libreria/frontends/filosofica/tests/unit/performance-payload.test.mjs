import test from 'node:test'
import assert from 'node:assert/strict'
import {createLoader} from '../support/load.mjs'

test('catalog drops long texts while product detail retains them and prices remain intact', async () => {
  const calls=[]
  const product={id:'p1',title:'Libro',handle:'libro',description:'Texto largo '.repeat(1000),metadata:{catalog_sync_status:'ready',author:'Autora',subjects:['Tema'],sales_territory:['CO']},variants:[{id:'v1',sku:'9788433950819',inventory_quantity:2,calculated_price:{calculated_amount:10000,currency_code:'cop'}}]}
  const load=createLoader({
    '@lib/data/products':{listProducts:async args=>{calls.push(args);return {response:{products:[product]}}},listBookOrigins:async()=>({})},
    '../data/medusa-client':{},
  })
  const {listAllBooks,getBookByHandle}=load('modules/literaria/lib/data.ts')
  const [listing]=await listAllBooks('co')
  const detail=await getBookByHandle('libro','co')
  assert.equal(listing.description,undefined)
  assert.equal(listing.subjects,undefined)
  assert.equal(detail.description,product.description)
  assert.equal(listing.price,detail.price)
  assert.equal(listing.stock,2)
  assert(calls[0].queryParams.fields.includes('-description'))
  assert(!calls[1].queryParams.fields.includes('-description'))
  assert(JSON.stringify(listing).length < JSON.stringify(detail).length/5)
})

test('public cover variants use bounded widths and leave external or signed URLs untouched', () => {
  const {coverImage}=createLoader()('modules/literaria/lib/cover-image.ts')
  const asset='https://directus-production-664a.up.railway.app/assets/1f40139d-00a1-4de8-9103-9914dada2b7a'
  const image=coverImage(asset)
  assert(image.src.includes('width=320'))
  assert(image.srcSet.includes('width=960'))
  assert(coverImage(asset,true).src.includes('width=640'))
  for(const url of [asset+'?token=private','https://publisher.example/cover.jpg','invalid']) {
    assert.deepEqual(coverImage(url),{src:url})
  }
})

test('broad searches keep total matches but initially render only 24 books and authors', async () => {
  const React=await import('react')
  const {renderHtml,nextMocks}=await import('../support/load.mjs')
  const load=createLoader({...nextMocks,'next/navigation':{...nextMocks['next/navigation'],useSearchParams:()=>new URLSearchParams('q=alfa')}})
  const SearchView=load('modules/literaria/templates/search/SearchView.tsx').default
  const books=Array.from({length:100},(_,i)=>({id:`book-${i}`,slug:`alfa-${i}`,title:`Alfa ${i}`,author:`Alfa ${i}`,publisher:'Editorial',price:100,year:2020,pages:12,color:'#fff',fg:'#000'}))
  const authors=books.map((b,i)=>({name:b.author,slug:`author-${i}`}))
  const html=await renderHtml(React.createElement(SearchView,{books,authors,publishers:[],collections:[]}))
  assert.equal((html.match(/class="book-row"/g)||[]).length,24)
  assert.equal((html.match(/res-card--author/g)||[]).length,24)
  assert(html.includes('Mostrar más resultados'))
  assert(html.includes('200'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader, nextMocks } from '../support/load.mjs'
const { bookSlug, isbnFromBookSlug, cartBookPath } = createLoader()('modules/literaria/lib/book-url.ts')
const slug = 'las-gratitudes-delphine-de-vigan-isbn-9788433980830'
const product = { id:'prod_1', handle:'9788433980830', title:'Las gratitudes', metadata:{author:'Delphine de Vigan',isbn:'9788433980830',catalog_sync_status:'ready'},variants:[{id:'v_1',sku:'9788433980830',calculated_price:{calculated_amount:80000,currency_code:'cop'}}] }
test('normalizes title, author and ISBN while retaining editions as distinct URLs', () => {
 assert.equal(bookSlug({title:product.title,author:product.metadata.author,isbn:product.handle}),slug)
 assert.equal(bookSlug({title:'¡Árbol, corazón!',author:'José Núñez',isbn:'978-84-339-8083-0'}),'arbol-corazon-jose-nunez-isbn-9788433980830')
 assert.notEqual(bookSlug({title:product.title,author:product.metadata.author,isbn:'9788433980831'}),slug)
 assert.equal(bookSlug({title:'Sin autor',isbn:product.handle}), 'sin-autor-isbn-9788433980830')
 assert.equal(bookSlug({title:'Otro',handle:'legacy-custom'}),'legacy-custom')
})
test('ISBN resolver accepts old, renamed and underscore URLs without guessing partial ISBNs', () => {
 for(const path of [slug,'old-title-isbn-9788433980830','old-isbn_9788433980830',product.handle]) assert.equal(isbnFromBookSlug(path),product.handle)
 for(const path of ['97884','old-isbn-9788433980830-extra','evil9788433980830','isbn-123']) assert.equal(isbnFromBookSlug(path),null)
})
test('integration updates automatically refresh URLs while IDs, SKU and visibility gates remain intact', () => {
 const {productToBook,isPublicCatalogProduct}=createLoader()('modules/literaria/lib/book-adapter.ts')
 const first=productToBook(product)
 assert.equal(first.slug,slug);assert.equal(first.id,product.id);assert.equal(first.variantId,'v_1')
 const updated=productToBook({...product,title:'Nuevo título'})
 assert.equal(updated.slug,'nuevo-titulo-delphine-de-vigan-isbn-9788433980830')
 assert.equal(isPublicCatalogProduct({...product,metadata:{...product.metadata,catalog_sync_status:'pending'}}),false)
 assert.equal(isPublicCatalogProduct({...product,variants:[]}),false)
 assert.equal(cartBookPath({product,product_title:'Título anterior',product_handle:product.handle}),`/producto/${slug}`)
})
test('product lookup maps every canonical or historical slug to the stable integration handle', async () => {
 const queries=[]
 const mod=createLoader({'@lib/data/products':{listProducts:async input=>{queries.push(input);return {response:{products:[product]}}},listBookOrigins:async()=>({})}})('modules/literaria/lib/data.ts')
 for(const path of [slug,product.handle,'previous-title-isbn-9788433980830']) {
  assert.equal((await mod.getBookByHandle(path,'co')).slug,slug)
 }
 assert.ok(queries.every(q=>q.queryParams.handle===product.handle))
})
test('old URLs redirect permanently and current URL declares one canonical and OpenGraph URL', async () => {
 const load=createLoader({...nextMocks,
  'next/navigation':{...nextMocks['next/navigation'],permanentRedirect:path=>{throw Object.assign(new Error('redirect'),{status:308,path})}},
  '@modules/literaria/lib/data':{getBookByHandle:async()=>({slug,title:product.title,author:product.metadata.author}),listAllBooks:async()=>[],listBooksByAuthor:async()=>[],listBooksByCategory:async()=>[]},
  '@lib/data/cart':{addToCart:async()=>{}},
 })
 const page=load('app/[countryCode]/(main)/producto/[slug]/page.tsx')
 for(const path of [product.handle,'old-title-isbn-9788433980830']) {
  await assert.rejects(page.generateMetadata({params:Promise.resolve({slug:path,countryCode:'co'})}),e=>e.status===308&&e.path===`/producto/${slug}`)
  await assert.rejects(page.default({params:Promise.resolve({slug:path,countryCode:'co'})}),e=>e.status===308&&e.path===`/producto/${slug}`)
 }
 const metadata=await page.generateMetadata({params:Promise.resolve({slug,countryCode:'co'})})
 assert.equal(metadata.alternates.canonical,`/producto/${slug}`)
 assert.equal(metadata.openGraph.url,`/producto/${slug}`)
})
test('sitemap uses the same canonical paths and requests the entire anonymous catalog', async () => {
 let query
 const mod=createLoader({'@lib/data/products':{listProducts:async q=>{query=q;return {response:{products:[product]}}}},'@lib/util/env':{getSiteURL:()=> 'https://example.com'}})('app/sitemap.xml/route.ts')
 const xml=await (await mod.GET()).text()
 assert.equal(query.fetchAll,true);assert.equal(query.anonymous,true)
 assert.ok(xml.includes(`https://example.com/producto/${slug}`))
 assert.ok(!xml.includes('/co/') && !xml.includes('/checkout'))
})

test('used copies retain independent URLs even when ISBN and title coincide', () => {
 const a={...product,handle:'segundazo-copy-a',metadata:{...product.metadata,book_condition:'used',condition_description:'Subrayado'}}
 const b={...a,handle:'segundazo-copy-b'}
 assert.equal(bookSlug({title:a.title,isbn:product.handle,handle:a.handle}),'segundazo-copy-a')
 assert.equal(cartBookPath({product:a}),'/producto/segundazo-copy-a')
 assert.notEqual(cartBookPath({product:a}),cartBookPath({product:b}))
 const {productToBook}=createLoader()('modules/literaria/lib/book-adapter.ts')
 assert.equal(productToBook(a).conditionDescription,'Subrayado')
 assert.equal(productToBook(a).used,true)
})

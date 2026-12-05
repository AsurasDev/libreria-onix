import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import ts from 'typescript'
import Module, { createRequire } from 'node:module'
const path=new URL('../../src/middleware.ts',import.meta.url).pathname
const mod=new Module(path);mod.filename=path;mod.require=createRequire(path)
mod._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{fileName:path,compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS}}).outputText,path)
const {NextRequest}=mod.require('next/server')
const run=(path,options)=>mod.exports.middleware(new NextRequest('https://shop.example'+path,options))
test('OAuth and checkout aliases move to the same public host with parameters intact',async()=>{
 const previous = { ...process.env }
 try {
  process.env.NODE_ENV='production'
  process.env.NEXT_PUBLIC_SITE_URL='https://www.shop.example'
  process.env.NEXT_PUBLIC_BASE_URL='https://shop-railway.example'
  for(const host of ['shop.example','shop-railway.example']) {
   const response=await mod.exports.middleware(new NextRequest('https://'+host+'/auth/google/callback?code=local&state=local'))
   assert.equal(response.status,307)
   assert.equal(response.headers.get('location'),'https://www.shop.example/auth/google/callback?code=local&state=local')
  }
 } finally {
  for(const key of ['NODE_ENV','NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_BASE_URL']) {
   if(previous[key]===undefined) delete process.env[key]
   else process.env[key]=previous[key]
  }
 }
})
test('legacy URLs redirect without losing checkout or OAuth parameters',async()=>{
 for(const [from,to] of [['/co','/'],['/co/','/'],['/co/checkout?step=address','/checkout?step=address'],['/co/auth/google/callback?code=example&state=example','/auth/google/callback?code=example&state=example']]){
 const response=await run(from);assert.equal(response.status,308);assert.equal(response.headers.get('location'),'https://shop.example'+to)
 }
})
test('clean URLs rewrite internally and retain region and cart cookies',async()=>{
 for(const path of ['/','/checkout?step=payment','/account','/busqueda?q=libro']){
 const response=await run(path,{headers:{cookie:'_medusa_cart_id=cart_test; _medusa_cache_id=cache_test'}})
 assert.equal(response.headers.get('location'),null)
 assert.equal(response.headers.get('x-middleware-rewrite'),'https://shop.example/co'+(path==='/'?'':path))
 assert.equal(response.headers.get('set-cookie'),null)
 }
})
test('server actions keep clean URLs; static assets are not rewritten',async()=>{
 const response=await run('/checkout',{method:'POST',body:'test'})
 assert.equal(response.status,200);assert.equal(response.headers.get('location'),null)
 assert.match(response.headers.get('set-cookie'),/_medusa_cache_id/)
 assert.equal((await run('/opengraph-image.jpg')).headers.get('x-middleware-rewrite'),null)
})
test('retired /store and /cart screens redirect to the editorial catalog and bag',async()=>{
 for(const [from,to] of [
  ['/store','/coleccion/todos'],['/store/','/coleccion/todos'],['/store?sortBy=price_asc&page=3','/coleccion/todos'],
  ['/store?utm_source=mail','/coleccion/todos?utm_source=mail'],
  ['/cart','/bolsa'],['/cart?utm_source=mail','/bolsa?utm_source=mail'],
  ['/co/store?page=2','/coleccion/todos'],['/co/cart','/bolsa'],['/co/cart/','/bolsa'],
 ]){
  const response=await run(from);assert.equal(response.status,308,from);assert.equal(response.headers.get('location'),'https://shop.example'+to,from)
 }
})
test('redirects do not capture look-alike routes',async()=>{
 for(const path of ['/stores','/cartas','/coleccion/todos','/bolsa','/store-locator']){
  const response=await run(path)
  assert.equal(response.headers.get('location'),null,path)
  assert.equal(response.headers.get('x-middleware-rewrite'),'https://shop.example/co'+path,path)
 }
})

test('all old product paths reach the resolver directly, avoiding regional redirect chains', async () => {
 for (const path of ['/co/producto/9788433980830','/products/9788433980830','/co/products/9788433980830']) {
  const response = await run(path)
  assert.equal(response.headers.get('x-middleware-rewrite'), 'https://shop.example/co/producto/9788433980830')
  assert.equal(response.headers.get('x-middleware-request-x-legacy-book-path'), '1')
 }
 const response = await run('/producto/book-isbn-9788433980830', {headers:{'x-legacy-book-path':'1'}})
 assert.equal(response.headers.get('x-middleware-request-x-legacy-book-path'), '0')
})

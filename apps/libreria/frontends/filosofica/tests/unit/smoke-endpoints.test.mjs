import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import ts from 'typescript'
import Module, { createRequire } from 'node:module'

const load=(relative)=>{
 const path=new URL(relative,import.meta.url).pathname
 const mod=new Module(path);mod.filename=path;mod.require=createRequire(path)
 mod._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{fileName:path,compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS}}).outputText,path)
 return mod
}
const middleware=load('../../src/middleware.ts')
const {NextRequest}=middleware.require('next/server')

test('smoke endpoints skip regional and canonical redirects',async()=>{
 const previous={...process.env}
 try{
  process.env.NODE_ENV='production'
  process.env.NEXT_PUBLIC_SITE_URL='https://www.shop.example'
  process.env.NEXT_PUBLIC_BASE_URL='https://shop-railway.example'
  for(const path of ['/health','/version']){
   const response=await middleware.exports.middleware(new NextRequest('https://shop-railway.example'+path))
   assert.equal(response.headers.get('x-middleware-next'),'1')
   assert.equal(response.headers.get('location'),null)
  }
  const other=await middleware.exports.middleware(new NextRequest('https://shop-railway.example/healthy'))
  assert.equal(other.status,307)
 }finally{
  for(const key of ['NODE_ENV','NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_BASE_URL']){
   if(previous[key]===undefined)delete process.env[key]
   else process.env[key]=previous[key]
  }
 }
})

test('health and version return JSON without secrets or caching',async()=>{
 const previous={...process.env}
 try{
  process.env.RAILWAY_GIT_COMMIT_SHA='abc1234'
  process.env.RAILWAY_ENVIRONMENT_NAME='production'
  const health=await load('../../src/app/health/route.ts').exports.GET()
  assert.equal(health.status,200)
  assert.deepEqual(await health.json(),{status:'ok'})
  const version=await load('../../src/app/version/route.ts').exports.GET()
  assert.equal(version.headers.get('cache-control'),'no-store')
  assert.deepEqual(await version.json(),{commit:'abc1234',environment:'production'})
 }finally{
  for(const key of ['RAILWAY_GIT_COMMIT_SHA','RAILWAY_ENVIRONMENT_NAME']){
   if(previous[key]===undefined)delete process.env[key]
   else process.env[key]=previous[key]
  }
 }
})

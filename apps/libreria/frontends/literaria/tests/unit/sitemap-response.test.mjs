const coverageFile = new URL('../../src/app/sitemap.xml/route.ts', import.meta.url).pathname
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

test('sitemap delivers a bounded UTF-8 XML response with escaped, unique public URLs',async()=>{
 const calls=[];const exports={}
 const dependencies={
  '@lib/data/products':{listProducts:async args=>{calls.push(args);return {response:{products:[{slug:'libro-con-ñ'},{slug:'libro-con-ñ'}]}}}},
  '@modules/literaria/lib/book-adapter':{productToBook:p=>p},
  '@lib/util/env':{getSiteURL:()=> 'https://example.test/'}
 }
 const source=fs.readFileSync(new URL('../../src/app/sitemap.xml/route.ts',import.meta.url),'utf8')
 const js=ts.transpileModule(source,{fileName: coverageFile, compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 vm.runInNewContext(js,{exports,require:n=>dependencies[n],Response,Buffer,Set}, { filename: coverageFile })
 const response=await exports.GET();const xml=await response.text()
 assert.equal(response.status,200);assert.equal(Number(response.headers.get('content-length')),Buffer.byteLength(xml))
 assert(response.headers.get('content-type').startsWith('application/xml'))
 assert.equal((xml.match(/libro-con-ñ/g)||[]).length,1)
 assert(xml.endsWith('</urlset>\n'));assert(calls[0].anonymous);assert(calls[0].fetchAll)
 assert.equal(calls[0].queryParams.fields,'id,title,handle,+metadata,*variants.calculated_price')
})

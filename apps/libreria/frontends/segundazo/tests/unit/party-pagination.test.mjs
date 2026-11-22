const coverageFile = new URL('../../src/modules/literaria/data/medusa-client.ts', import.meta.url).pathname
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
function setup() {
 const calls=[]
 const categories=[{id:'root',handle:'autores',name:'Autores'},...Array.from({length:484},(_,i)=>({id:`a_${i}`,name:`Author ${i}`,handle:`author-${i}`,parent_category:{handle:'autores'}})),{id:'pub',name:'Editorial',handle:'editorial',parent_category:{handle:'editoriales'}}]
 const exports={}
 const js=ts.transpileModule(fs.readFileSync(new URL('../../src/modules/literaria/data/medusa-client.ts',import.meta.url),'utf8'),{fileName: coverageFile, compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 vm.runInNewContext(js,{exports,process:{env:{}},console,fetch:async url=>{
  calls.push(url);const params=new URL(url).searchParams;const offset=Number(params.get('offset')??0)
  const filtered=params.has('handle')?categories.filter(c=>c.handle===params.get('handle')):categories
  return {ok:true,json:async()=>({product_categories:filtered.slice(offset,offset+100),count:filtered.length})}
 }}, { filename: coverageFile })
 return {...exports,calls}
}
test('author directory includes all 484 authors, including those after the first API page',async()=>{
 const api=setup();const authors=await api.getAuthorCategories()
 assert.equal(authors.length,484);assert.equal(authors.at(-1).handle,'author-483')
 assert.equal(new Set(authors.map(a=>a.id)).size,484)
 assert.equal(api.calls.length,5)
})
test('publisher directory includes publishers located after all authors',async()=>{
 const api=setup();const publishers=await api.getPublishers()
 assert.equal(publishers.length,1);assert.equal(publishers[0].slug,'editorial')
})
test('an editorial slug cannot masquerade as an author page',async()=>{
 const api=setup();assert.equal(await api.getAuthorCategoryBySlug('editorial'),null)
 assert.equal((await api.getAuthorCategoryBySlug('author-483')).name,'Author 483')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'
import Module, {createRequire} from 'node:module'
function load(url) {
 const filename=url.pathname
 const mod=new Module(filename);mod.filename=filename
 const native=createRequire(filename)
 mod.require=name=>name==='./book-url'?load(new URL('../../src/modules/literaria/lib/book-url.ts',import.meta.url)):native(name)
 mod._compile(ts.transpileModule(fs.readFileSync(url,'utf8'),{fileName:filename,compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename)
 return mod.exports
}
const {productToBook}=load(new URL('../../src/modules/literaria/lib/book-adapter.ts',import.meta.url))
const variant=(id,local,stock,price)=>({id,sku:local?'literaria-local-9788432251436':'9788432251436',metadata:local?{supply_type:'local'}:{},inventory_quantity:stock,allow_backorder:true,calculated_price:{calculated_amount:price,currency_code:'cop'}})
const product={id:'same-book',title:'Libro',handle:'9788432251436',metadata:{catalog_sync_status:'ready',isbn:'9788432251436',erpnext_supply_origin:'import',erpnext_lead_days:15,erpnext_original_price_reference:{amount:10,currency:'EUR',cop_per_unit:4000,rate_date:'2026-10-20'}},variants:[variant('supplier',false,0,50000),variant('local',true,2,40000)]}
test('local physical stock is primary with independent COP price and same book identity',()=>{
 const book=productToBook(product)
 assert.equal(book.id,'same-book');assert.equal(book.isbn,'9788432251436')
 assert.equal(book.variantId,'local');assert.equal(book.price,40000)
 assert.equal(book.allowBackorder,false);assert.equal(book.originalPriceReference,undefined)
 assert.equal(book.supplyOptions.find(v=>v.variantId==='supplier').price,50000)
 assert.equal(book.supplyOptions.find(v=>v.variantId==='supplier').originalPriceReference.currency,'EUR')
})
test('exhausted local stock falls back to supplier without inventing local backorders',()=>{
 const book=productToBook({...product,variants:[variant('supplier',false,0,50000),variant('local',true,0,40000)]})
 assert.equal(book.variantId,'supplier');assert.equal(book.price,50000)
 assert.equal(book.supplyOptions.find(v=>v.variantId==='local').allowBackorder,false)
})
test('invalid local price cannot become primary or an offered alternative',()=>{
 for(const price of [0,NaN,-1]){
  const book=productToBook({...product,variants:[variant('local',true,5,price),variant('supplier',false,0,50000)]})
  assert.equal(book.variantId,'supplier');assert.equal(book.supplyOptions.length,1)
 }
})
test('local availability never bypasses canonical publication approval',()=>{
 assert.throws(()=>productToBook({...product,metadata:{...product.metadata,catalog_sync_status:'awaiting_sources'}}),/not ready/)
})

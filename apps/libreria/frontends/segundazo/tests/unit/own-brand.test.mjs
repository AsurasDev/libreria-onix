const coverageFile = new URL('../../src/lib/store-brand.ts', import.meta.url).pathname
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
test('application identity cannot switch to another bookstore through environment variables', () => {
 const source=fs.readFileSync(new URL('../../src/lib/store-brand.ts', import.meta.url), 'utf8')
 const js=ts.transpileModule(source,{fileName: coverageFile, compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS}}).outputText
 const exports={}
 vm.runInNewContext(js,{exports,process:{env:{NEXT_PUBLIC_BOOKSTORE_ID:'another-store',NEXT_PUBLIC_SALES_CHANNEL_ID:'own_channel'}}}, { filename: coverageFile })
 assert.equal(exports.storeName, 'Segundazo Libros')
 assert.equal(exports.isSegundazo, true)
 assert.equal(exports.isFilosofica, false)
 assert.equal(exports.storeSalesChannelId,'own_channel')
})

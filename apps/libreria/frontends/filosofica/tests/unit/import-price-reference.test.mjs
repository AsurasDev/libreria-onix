import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import ts from 'typescript'
import Module, { createRequire } from 'node:module'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const path=new URL('../../src/modules/literaria/components/ImportPriceReference.tsx',import.meta.url).pathname
const mod=new Module(path);mod.filename=path;mod.require=createRequire(path)
mod._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{fileName:path,compilerOptions:{inlineSourceMap:true,inlineSources:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText,path)
const reference={amount:16.25,currency:'EUR',cop_per_unit:4353.5789,rate_date:'2026-10-06'}
const book={supplyOrigin:'import',stock:0,allowBackorder:true,originalPriceReference:reference}
const render=b=>renderToStaticMarkup(React.createElement(mod.exports.default,{book:b}))
test('shows original decimals, applied rate/date and import clarification',()=>{
 const text=render(book);assert.match(text,/16,25/);assert.match(text,/4\.353,5789/);assert.match(text,/06\/10\/2026/);assert.match(text,/costos de importación/)
})
test('hides reference for warehouse stock, local demand and non-orderable books',()=>{
 for(const change of [{stock:2},{supplyOrigin:'domestic'},{allowBackorder:false},{originalPriceReference:null}])assert.equal(render({...book,...change}),'')
})
test('does not invent missing currency or exchange rates',()=>{
 for(const change of [{currency:'COP'},{cop_per_unit:0},{amount:NaN},{rate_date:'invalid'}])assert.equal(render({...book,originalPriceReference:{...reference,...change}}),'')
})

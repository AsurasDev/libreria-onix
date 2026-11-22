import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

test('recommendations query the author instead of downloading the entire catalog',async()=>{
 let authorCalls=0,genreCalls=0
 const {getRelatedBooks}=createLoader({'@modules/literaria/lib/data':{
  listBooksByAuthor:async slug=>{assert.equal(slug,'andrea-abreu');authorCalls++;return [{id:'current'},{id:'other'}]},
  listBooksByCategory:async()=>{genreCalls++;return []},
  listAllBooks:async()=>{throw Error('Full catalog must not be requested')},
 }})('modules/literaria/lib/related-books.ts')
 const rows=await getRelatedBooks({id:'current',author:'Andrea Abreu',genre:'',collection:''},'co')
 assert.deepEqual(rows.map(r=>r.id),['other']);assert.equal(authorCalls,1);assert.equal(genreCalls,0)
})
test('author and genre recommendations exclude the current book and duplicates',async()=>{
 const {getRelatedBooks}=createLoader({'@modules/literaria/lib/data':{
  listBooksByAuthor:async()=>[{id:'current'},{id:'shared'},{id:'author'}],
  listBooksByCategory:async()=>[{id:'shared'},{id:'current'},{id:'genre'}],
 }})('modules/literaria/lib/related-books.ts')
 const rows=await getRelatedBooks({id:'current',author:'Autora',genre:'Poesía',collection:'poesia'},'co')
 assert.deepEqual(rows.map(r=>r.id),['shared','author','genre'])
})

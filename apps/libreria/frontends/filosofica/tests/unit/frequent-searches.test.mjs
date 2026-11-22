import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'
const { catalogSearchTerms, eligibleSearch, normalizeSearch, searchSuggestions } = createLoader()('modules/literaria/lib/frequent-searches.ts')
const books=[{title:'Las gratitudes',author:'Delphine de Vigan',publisher:'Editorial Anagrama',isbn:'9788433980830'},{title:'Koljós',author:'Emmanuel Carrère',publisher:'Editorial Anagrama',isbn:'9788433949097'}]
test('normalizes accents, whitespace and case into the same query',()=>{
 assert.equal(normalizeSearch('  CARRÈRE '),'carrere')
 assert.equal(eligibleSearch('Gratitudes',catalogSearchTerms(books)),'gratitudes')
})
test('does not publish arbitrary text, personal details or empty/oversized searches',()=>{
 for(const value of ['',null,{},'de','a'.repeat(121),'contact@example.com','5551234567','Mi dirección es Calle 130C']) assert.equal(eligibleSearch(value,catalogSearchTerms(books)),null)
})
test('only currently public books supply suggestions, with no invented popularity',()=>{
 const result=searchSuggestions(books,[])
 assert.equal(result.source,'suggested');assert.ok(result.terms.includes('Las gratitudes'))
 assert.deepEqual(searchSuggestions([],[]).terms,[])
})
test('ranked terms retain ranking and disappear when their catalog match disappears',()=>{
 const ranked=[{term:'carrere',count:5},{term:'las gratitudes',count:3},{term:'retired book',count:20}]
 assert.deepEqual(searchSuggestions(books,ranked),{source:'frequent',terms:['carrere','Las gratitudes']})
 assert.deepEqual(searchSuggestions(books.slice(0,1),ranked).terms,['Las gratitudes'])
})

test('the same ISBN with labels, spaces or hyphens shares one counter',()=>{
 for(const q of ['9788433980830','978-84-339-8083-0','ISBN 978 84 339 8083 0']) assert.equal(eligibleSearch(q,catalogSearchTerms(books)),'9788433980830')
})

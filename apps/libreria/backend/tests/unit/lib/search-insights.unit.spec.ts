import { authorizedSearchWriter, normalizeSearch, voteIdentity } from '../../../src/lib/search-insights'
describe('search insight contracts',()=>{
 it('accepts only the configured internal writer secret',()=>{
  expect(authorizedSearchWriter('secret','secret')).toBe(true)
  expect(authorizedSearchWriter('wrong','secret')).toBe(false)
  expect(authorizedSearchWriter(undefined,'secret')).toBe(false)
  expect(authorizedSearchWriter('','')).toBe(false)
 })
 it('deduplicates a visitor and term within a day, changing identities next day',()=>{
  const a=voteIdentity('visitor','gratitudes','2026-10-11','secret')
  expect(voteIdentity('visitor','gratitudes','2026-10-11','secret')).toEqual(a)
  expect(voteIdentity('visitor','gratitudes','2026-10-12','secret').visitor_day).not.toBe(a.visitor_day)
  expect(voteIdentity('visitor','koljos','2026-10-11','secret').id).not.toBe(a.id)
  expect(a.visitor_day).not.toContain('visitor')
 })
 it('bounds and normalizes input',()=>{
  expect(normalizeSearch(' CARRÈRE ')).toBe('carrere')
  for(const value of ['',null,{},'ab','a'.repeat(121)]) expect(normalizeSearch(value)).toBe('')
 })
})

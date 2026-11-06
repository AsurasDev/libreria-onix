type SearchBook = {title:string;author:string;publisher:string;isbn:string}
export const normalizeSearch = (value: string) => {
  const isbn = value.trim().replace(/^isbn[:\s-]*/i, "").replace(/[\s-]/g, "")
  if (/^(?:\d{13}|\d{9}[\dXx])$/.test(isbn)) return isbn.toLowerCase()
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ")
}
export function catalogSearchTerms(books: SearchBook[]) {
  return Array.from(new Set(books.flatMap(b=>[b.author,b.title,b.publisher,b.isbn]).filter(Boolean)))
}
export function eligibleSearch(query: unknown, candidates: string[]): string | null {
  if(typeof query!=="string" || query.length>120) return null
  const term=normalizeSearch(query)
  if(term.length<3 || term.length>100) return null
  return candidates.some(value=>normalizeSearch(value).includes(term)) ? term : null
}
export function searchSuggestions(books: SearchBook[], ranked: {term:string;count:number}[]) {
  const candidates=catalogSearchTerms(books)
  const frequent=ranked.filter(row=>row.count>0&&eligibleSearch(row.term,candidates))
    .slice(0,8).map(row=> candidates.find(v=>normalizeSearch(v)===row.term) ?? row.term)
  if(frequent.length) return {terms:frequent,source:"frequent" as const}
  const suggested=Array.from(new Set(books.slice(0,12).flatMap(b=>[b.author,b.title]).filter(Boolean))).slice(0,6)
  return {terms:suggested,source:"suggested" as const}
}

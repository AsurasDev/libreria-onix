import { collectionDefinition } from "@modules/literaria/data/books"
import type { CardBook } from "./card"

// Búsqueda en línea de Filosófica (docs/design/filosofica/minimal.jsx, MnSearch):
// no hay motor de búsqueda, así que el inicio filtra en el cliente el catálogo
// de /api/catalog-search. Funciones puras para probarlas sin renderizar.

/** Sugerencias que rotan en el campo vacío (shared.jsx, SEARCH_HINTS). */
export const SEARCH_HINTS: readonly string[] = Object.freeze([
  "Platón…",
  "un concepto: justicia, poder, amor…",
  "los estoicos…",
  "Escuela de Frankfurt…",
  "la muerte de Dios…",
  "una pregunta que no te deja dormir…",
  "filosofía latinoamericana…",
  "un siglo: el XVII, el XX…",
  "lo que sea.",
])

/** Chips de temas bajo el campo (shared.jsx, SEARCH_CHIPS). */
export const SEARCH_CHIPS: readonly string[] = Object.freeze([
  "Platón",
  "Nietzsche",
  "Arendt",
  "ética",
  "razón",
  "liberación",
  "estética",
  "antigua",
])

/** Cada cuánto cambia la sugerencia del campo vacío. */
export const HINT_INTERVAL_MS = 2200

/** Un libro que la búsqueda puede filtrar y pintar con BookCard; el tema es su género y su colección. */
export type SearchBook = CardBook

/** Minúsculas y sin tildes ni diéresis: «Ética» y «etica» son lo mismo. */
export const normalize = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()

/** Términos de la consulta, ya normalizados; vacía si solo hay espacios. */
export const searchTerms = (query: string) => normalize(query).split(/\s+/).filter(Boolean)

/**
 * Texto en el que se busca: título, autor, tema (género y colección, por su
 * slug y por su nombre), editorial y año.
 */
export const searchHaystack = (book: SearchBook) => {
  const collection = book.collection ? collectionDefinition(book.collection)?.short ?? "" : ""
  return normalize(
    [book.title, book.author, book.genre, book.collection, collection, book.publisher, book.year || ""].join(" ")
  )
}

/** Todos los términos deben aparecer; sin términos se muestra todo el catálogo. */
export const filterBooks = <T extends SearchBook>(books: readonly T[], query: string): T[] => {
  const terms = searchTerms(query)
  if (!terms.length) return [...books]
  return books.filter((book) => {
    const haystack = searchHaystack(book)
    return terms.every((term) => haystack.includes(term))
  })
}

/** Destino de Enter: la página de búsqueda; null si la consulta está vacía. */
export const searchHref = (query: string) => {
  const value = query.trim()
  return value ? `/busqueda?q=${encodeURIComponent(value)}` : null
}

/**
 * Tarjetas que pinta la vista a la vez: el catálogo entero en BookCard pesaría
 * demasiado; el resto queda a un enlace de la página de búsqueda.
 */
export const SEARCH_RESULT_LIMIT = 48

/** Destino del enlace «Ver los N»: la búsqueda completa o, sin consulta, el catálogo. */
export const moreResultsHref = (query: string) => searchHref(query) ?? "/coleccion/todos"

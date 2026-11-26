"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import BookCard from "../BookCard"
import UniversalSearch from "../UniversalSearch"
import { filterBooks, moreResultsHref, SEARCH_RESULT_LIMIT, type SearchBook } from "../../lib/search"

type Props = {
  /** Catálogo de /api/catalog-search (o el mismo recorte del inicio). */
  books: readonly SearchBook[]
  /** País de la bolsa de Medusa en la que «+ Añadir» de cada tarjeta deja el libro. */
  countryCode: string
}

/**
 * La categoría «Buscar» del inicio (docs/design/filosofica/minimal.jsx,
 * MnSearch): filtra en vivo el catálogo en el cliente y pinta los resultados
 * con BookCard. Enter lleva a /busqueda?q=. Sin resultados solo dice
 * «Sin resultados.».
 */
const SearchView = ({ books, countryCode }: Props) => {
  const [query, setQuery] = useState("")
  const results = useMemo(() => filterBooks(books, query), [books, query])
  const shown = results.slice(0, SEARCH_RESULT_LIMIT)

  return (
    <section className="mn-grid mn-search" aria-label="Buscar">
      <UniversalSearch mode="live" value={query} onChange={setQuery} autoFocus className="mn-search__find" />
      {shown.length ? (
        <div className="mn-grid__books">
          {shown.map((book, index) => (
            <BookCard key={book.id} book={book} countryCode={countryCode} index={index} />
          ))}
        </div>
      ) : (
        <p className="mn-search__empty">Sin resultados.</p>
      )}
      {results.length > shown.length ? (
        <Link href={moreResultsHref(query)} className="mn-search__more" data-cursor="Ver todos">
          Ver los {results.length} →
        </Link>
      ) : null}
    </section>
  )
}

export default SearchView

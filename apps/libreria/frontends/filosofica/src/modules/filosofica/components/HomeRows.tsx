"use client"

import { useMemo } from "react"
import { HOME_CONFIG } from "../home-config"
import type { CardBook } from "../lib/card"
import { homeRows } from "../lib/rows"
import { rankTop10, type DemandCounts } from "../lib/top10"
import BookCard from "./BookCard"
import ScrollRow from "./ScrollRow"

type Props = {
  books: CardBook[]
  /** Demanda de /store/interest-counts por id; vacía si no se pudo leer. */
  demand: DemandCounts
  countryCode: string
  showTop10?: boolean
}

/**
 * Vista por defecto del inicio (docs/design/filosofica/minimal.jsx, Home):
 * el Top 10 con números gigantes detrás de cada portada y una fila por
 * colección con «Ver todo →».
 */
const HomeRows = ({ books, demand, countryCode, showTop10 = HOME_CONFIG.showTop10 }: Props) => {
  const top = useMemo(() => rankTop10(books, demand), [books, demand])
  const rows = useMemo(() => homeRows(books), [books])

  return (
    <div className="mn-rows">
      {showTop10 && top.length > 0 ? (
        <ScrollRow title="Top 10" className="vt-row--top">
          {top.map((book, i) => (
            <div className="vt-top" key={book.id}>
              <span className="vt-top__n" aria-hidden="true">{i + 1}</span>
              <BookCard book={book} countryCode={countryCode} index={i} />
            </div>
          ))}
        </ScrollRow>
      ) : null}
      {rows.map((row) => (
        <ScrollRow key={row.slug} title={row.title} href={row.href}>
          {row.books.map((book, i) => (
            <BookCard key={book.id} book={book} countryCode={countryCode} index={i} />
          ))}
        </ScrollRow>
      ))}
    </div>
  )
}

export default HomeRows

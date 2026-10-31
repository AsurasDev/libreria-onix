"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import BookRow from "../../components/BookRow"
import type { Book } from "../../data/books"

type Props = {
  books: Book[]
  counts?: Record<string, number>
  density?: "amplio" | "comfy" | "denso"
}

const Catalog = ({ books, counts, density = "comfy" }: Props) => {
  const { countryCode } = useParams<{ countryCode: string }>()
  const cc = countryCode || "co"
  const [filter, setFilter] = useState("Todo")

  const genres = useMemo(
    () => ["Todo", ...Array.from(new Set(books.map((b) => b.genre).filter(Boolean)))],
    [books]
  )

  const filtered =
    filter === "Todo" ? books : books.filter((b) => b.genre === filter)
  const sliced =
    density === "denso"
      ? filtered
      : density === "amplio"
      ? filtered.slice(0, 6)
      : filtered.slice(0, 8)

  return (
    <section className="section" id="catalogo">
      <div className="section__label">Catálogo / 02</div>
      <h2 className="section__h reveal">
        Los libros que <em>te perseguirán</em> después de cerrarlos.
      </h2>
      <div className="catalog__filters" role="tablist">
        {genres.map((g) => {
          const count =
            counts?.[g] ?? (g === "Todo"
              ? books.length
              : books.filter((b) => b.genre === g).length)
          return (
            <button
              key={g}
              type="button"
              className={filter === g ? "is-active" : ""}
              onClick={() => setFilter(g)}
              data-cursor={g}
            >
              {g}
              <span className="count">({count})</span>
            </button>
          )
        })}
        <Link
          className="catalog__filters-more"
          href={`/coleccion/todos`}
          data-cursor="Ver todo"
        >
          Ver el catálogo completo →
        </Link>
      </div>
      <div className="catalog">
        {sliced.map((b, i) => (
          <BookRow key={b.id} book={b} index={i} />
        ))}
      </div>
    </section>
  )
}

export default Catalog

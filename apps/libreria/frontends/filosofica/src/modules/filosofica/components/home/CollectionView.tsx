import Link from "next/link"
import type { CardBook } from "../../lib/card"
import BookCard from "../BookCard"

type Props = {
  slug: string
  title: string
  books: CardBook[]
  countryCode: string
}

/**
 * Vista de una colección dentro del inicio: cuadrícula de portadas y
 * «Ver colección →» a su página (docs/design/filosofica/minimal.jsx, Home).
 */
const CollectionView = ({ slug, title, books, countryCode }: Props) => (
  <section className="mn-grid" aria-label={title}>
    <div className="vt-row__head">
      <h2 className="mn-row__title">{title}</h2>
      <Link className="vt-row__all" href={`/coleccion/${slug}`} data-cursor="Ver colección">
        Ver colección →
      </Link>
    </div>
    {books.length ? (
      <div className="mn-grid__books">
        {books.map((book, i) => (
          <BookCard key={book.id} book={book} countryCode={countryCode} index={i} />
        ))}
      </div>
    ) : (
      <p className="mn-grid__empty">Todavía no hay libros en esta colección.</p>
    )}
  </section>
)

export default CollectionView

"use client"

import { storeName } from "@lib/store-brand"

import CoverArtwork from "./CoverArtwork"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useRef, MouseEvent } from "react"
import type { Book } from "../data/books"
import { fmtCOP, padNum } from "../lib/util"
import { WISHLIST_MODEL } from "@lib/wishlist-config"
import { toWishBook } from "../lib/wishlist-store"
import SaveButton from "./SaveButton"
import InterestButton from "./InterestButton"

type Props = {
  book: Book
  index: number
}

const BookRow = ({ book, index }: Props) => {
  const { countryCode } = useParams<{ countryCode: string }>()
  const rowRef = useRef<HTMLElement>(null)
  const coverRef = useRef<HTMLDivElement>(null)

  const onMove = (e: MouseEvent) => {
    if (!coverRef.current || !rowRef.current) return
    const rect = rowRef.current.getBoundingClientRect()
    coverRef.current.style.left = `${e.clientX - rect.left}px`
  }

  // An <article> with a stretched link: the save button cannot live inside an <a>.
  const wish = toWishBook(book)
  return (
    <article
      className="book-row"
      ref={rowRef}
      onMouseMove={onMove}
    >
      <div className="book-row__num">№ {padNum(index + 1)}</div>
      <Link
        href={`/producto/${book.slug}`}
        className="book-row__title book-row__link"
        data-cursor="Ver libro"
      >
        {book.title}
      </Link>
      <div className="book-row__author">{book.author ? `por ${book.author}` : ""}</div>
      <div className="book-row__meta">
        {[book.country, book.year || null, book.pages > 0 ? `${book.pages} pp` : null]
          .filter(Boolean)
          .join(" · ")}
      </div>
      <div className="book-row__price">
        {fmtCOP(book.price)}
        <span className="book-row__arrow" style={{ marginLeft: 10 }}>
          →
        </span>
      </div>
      <div className="book-row__wish">
        {WISHLIST_MODEL === "A" && <InterestButton book={wish} variant="card" />}
        <SaveButton book={wish} variant="row" />
      </div>
      <div className="book-row__cover" ref={coverRef}>
        <div
          className="book-row__cover-inner"
          style={{ background: book.color, color: book.fg }}
        >
        <CoverArtwork book={book}>
          <div className="book-row__cover-foot">
            {storeName}{book.publisher ? ` · ${book.publisher}` : ""}
          </div>
          <div>
            <div className="book-row__cover-title">{book.title}</div>
            {book.author ? (
              <div className="book-row__cover-author" style={{ marginTop: 8 }}>
                {book.author}
              </div>
            ) : null}
          </div>
          <div className="book-row__cover-foot">
            № {padNum(index + 1)}{book.year ? ` · ${book.year}` : ""}
          </div>
        </CoverArtwork>
        </div>
      </div>
    </article>
  )
}

export default BookRow

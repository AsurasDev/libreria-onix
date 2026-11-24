"use client"

import Link from "next/link"
import { useEffect, useMemo, useState, useTransition } from "react"
import { addToCart } from "@lib/data/cart"
import CoverArtwork from "@modules/literaria/components/CoverArtwork"
import SaveButton from "@modules/literaria/components/SaveButton"
import { fmtCOP } from "@modules/literaria/lib/util"
import type { WishBook } from "@modules/literaria/lib/wishlist-store"
import {
  addButtonText,
  bookHref,
  canAddToBag,
  cardLabel,
  coverNumber,
  type AddState,
  type CardBook,
} from "../lib/card"

type Props = {
  book: CardBook
  countryCode: string
  /** Position in its row or grid; shown as "№ 01" on the cover. */
  index?: number
}

/**
 * Faceted 2:3 cover (docs/design/filosofica/minimal.jsx, MnCard). On hover or
 * focus it grows and shows a short sheet with the price and "+ Añadir";
 * the home config can turn the sheet off (mn-hover-zoom).
 */
const BookCard = ({ book, countryCode, index }: Props) => {
  const [state, setState] = useState<AddState>("idle")
  const [isPending, startTransition] = useTransition()
  const wish = useMemo<WishBook>(() => ({
    id: book.id, title: book.title, author: book.author, coverUrl: book.coverUrl, color: book.color, fg: book.fg,
    origin: book.origin ?? null, importStage: book.importStage ?? null, interestAllowed: book.interestAllowed === true,
  }), [book])
  useEffect(() => {
    if (state !== "added") return
    const timer = setTimeout(() => setState("idle"), 1600)
    return () => clearTimeout(timer)
  }, [state])

  const href = bookHref(book)
  const number = coverNumber(index)
  const add = () => {
    if (!book.variantId) return
    setState("pending")
    startTransition(async () => {
      try {
        await addToCart({ variantId: book.variantId!, quantity: 1, countryCode })
        setState("added")
      } catch {
        setState("error")
      }
    })
  }
  const shown: AddState = isPending ? "pending" : state

  return (
    <div className="vt-card mn-card">
      <Link
        href={href}
        className="vt-card__cover fi-plate"
        style={{ "--surface": book.color, color: book.fg } as React.CSSProperties}
        aria-label={cardLabel(book)}
        data-cursor="Ver libro"
      >
        <CoverArtwork book={book}>
          <span className="vt-card__foot">{book.publisher}</span>
          <span className="vt-card__body">
            <span className="vt-card__title">{book.title}</span>
            {book.author ? <span className="vt-card__author">{book.author}</span> : null}
          </span>
          <span className="vt-card__foot vt-card__foot--end">{number}</span>
        </CoverArtwork>
      </Link>
      <SaveButton book={wish} variant="card" />
      <div className="vt-card__ficha">
        <div className="vt-card__ficha-title">{book.title}</div>
        {book.author ? <div className="vt-card__ficha-author">{book.author}</div> : null}
        <div className="vt-card__ficha-foot">
          <span className="vt-card__price">{fmtCOP(book.price)}</span>
          {canAddToBag(book) ? (
            <button
              type="button"
              className="vt-card__add"
              onClick={add}
              disabled={shown === "pending"}
              aria-busy={shown === "pending"}
              aria-label={`Añadir ${book.title} a la bolsa`}
              data-cursor="Añadir"
            >
              {addButtonText(shown)}
            </button>
          ) : (
            <Link href={href} className="vt-card__add" aria-label={`Ver ${book.title}`} data-cursor="Ver libro">
              Ver libro →
            </Link>
          )}
        </div>
        <span className="vt-card__status" role="status" aria-live="polite">
          {shown === "added" ? "Añadido a la bolsa." : shown === "error" ? "No se pudo añadir. Inténtalo de nuevo." : ""}
        </span>
      </div>
    </div>
  )
}

export default BookCard

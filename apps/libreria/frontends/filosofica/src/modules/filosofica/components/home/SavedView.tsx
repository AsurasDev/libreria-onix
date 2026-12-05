"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useWishlist } from "@modules/literaria/lib/wishlist-store"
import BookCard from "../BookCard"
import type { CardBook } from "../../lib/card"
import { savedViewState, type SavedBook } from "../../lib/saved"

type Props = {
  /** loadSavedBooks(): newest first; null without a session. */
  books: SavedBook[] | null
  countryCode: string
  /** Books already on the home, so a heart tapped there shows up here at once. */
  catalog?: CardBook[]
}

const NONE: SavedBook[] = []

/**
 * «♡ Guardados» (docs/design/filosofica/minimal.jsx, MnSaved). The list lives
 * in the Medusa wishlist; this view only reads the provider's ids, so a heart
 * removed here leaves at once and comes back if the server refuses.
 */
const SavedView = ({ books, countryCode, catalog }: Props) => {
  const { signedIn, state, seed } = useWishlist()
  const listed = books ?? NONE
  // While the provider could not read the ids, the server's list fills them in.
  const [seeded, setSeeded] = useState(false)
  useEffect(() => {
    seed({ saved: listed.map(book => book.id) })
    setSeeded(true)
  }, [listed, seed])

  const view = savedViewState({
    signedIn, books: listed, catalog, savedIds: state.saved, known: state.known || seeded,
  })

  return (
    <section className="mn-grid mn-saved" aria-labelledby="mn-saved-title">
      <div className="vt-row__head">
        <h2 id="mn-saved-title" className="mn-row__title">Mis guardados</h2>
        {view.kind === "books" ? (
          <Link href="/account/saved" className="vt-row__all" data-cursor="Mi cuenta">Ver en mi cuenta →</Link>
        ) : null}
      </div>
      {view.kind === "signed-out" ? (
        <div className="mn-saved__empty">
          <Link href="/account" className="mn-saved__cta" data-cursor="Entrar">Iniciar sesión →</Link>
        </div>
      ) : view.kind === "empty" ? (
        <div className="mn-saved__empty">
          <p>Sin guardados.</p>
        </div>
      ) : (
        <div className="mn-grid__books">
          {view.books.map((book, index) => (
            <BookCard key={book.id} book={book} countryCode={countryCode} index={index} />
          ))}
        </div>
      )}
    </section>
  )
}

export default SavedView

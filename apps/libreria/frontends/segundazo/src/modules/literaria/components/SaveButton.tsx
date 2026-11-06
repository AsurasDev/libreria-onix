"use client"

import { useWishlist, type WishBook } from "../lib/wishlist-store"

type Props = {
  book: WishBook
  /** card: heart over the cover · row: heart at the end of a list row · lg: product page */
  variant?: "card" | "row" | "lg"
}

/** ♡ Guardar: the reader's personal list, to read later. */
const SaveButton = ({ book, variant = "card" }: Props) => {
  const { isSaved, isPending, toggleSave } = useWishlist()
  const saved = isSaved(book.id)
  const pending = isPending(book.id)

  return (
    <button
      type="button"
      className={`save-btn save-btn--${variant}${saved ? " is-on" : ""}`}
      aria-pressed={saved}
      aria-busy={pending}
      // A toggle keeps one name; aria-pressed carries the state.
      aria-label={variant === "lg" ? "Guardar" : `Guardar ${book.title}`}
      data-cursor={saved ? "Guardado" : "Guardar"}
      onClick={(event) => {
        // Cards are stretched links: the heart must not open the book.
        event.preventDefault()
        event.stopPropagation()
        toggleSave(book, event.currentTarget)
      }}
    >
      <span className="save-btn__icon" aria-hidden="true">{saved ? "♥" : "♡"}</span>
      {variant === "lg" && <span className="save-btn__label" aria-hidden="true">{saved ? "Guardado" : "Guardar"}</span>}
    </button>
  )
}

export default SaveButton

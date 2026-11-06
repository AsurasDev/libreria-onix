"use client"

import { useEffect, useId } from "react"
import { INTEREST_COUNT_DISPLAY, INTEREST_ENABLED } from "@lib/wishlist-config"
import { useWishlist, type WishBook } from "../lib/wishlist-store"

type Props = {
  book: WishBook
  variant?: "card" | "row" | "lg"
}

export const readers = (n: number) => `${n} ${n === 1 ? "lector" : "lectores"}`

/**
 * «Me interesa que lo traigan»: a demand signal for imported books. It is not a
 * purchase or a reservation, and it is never offered for local stock.
 */
const InterestButton = ({ book, variant = "row" }: Props) => {
  const { isInterested, isPending, toggleInterest, countFor, requestCounts, register } = useWishlist()
  const countId = useId()
  const allowed = INTEREST_ENABLED && book.origin === "import" && book.interestAllowed === true
  useEffect(() => {
    if (!allowed) return
    register(book)
    requestCounts([book.id])
  }, [allowed, book, register, requestCounts])
  if (!allowed) return null

  const on = isInterested(book.id)
  const pending = isPending("interest", book.id)
  const count = countFor(book.id)
  // "always" and "hover" show every known count, zero included; only "never" hides it.
  const showCount = INTEREST_COUNT_DISPLAY !== "never" && count !== null
  const label = variant === "lg"
    ? on ? "✓ Te interesa que lo traigan" : "Me interesa que lo traigan"
    : on ? "✓ Te interesa" : "+ Me interesa"
  const countText = variant === "lg" ? readers(count ?? 0) : String(count ?? 0)

  return (
    <button
      type="button"
      className={`interest-btn interest-btn--${variant} interest-btn--count-${INTEREST_COUNT_DISPLAY}${on ? " is-on" : ""}`}
      // A toggle keeps one name; aria-pressed carries the state and the count is its description.
      aria-label={variant === "lg" ? "Me interesa que lo traigan" : `Me interesa que traigan ${book.title}`}
      aria-describedby={showCount ? countId : undefined}
      aria-pressed={on}
      aria-busy={pending}
      data-cursor={on ? "Te interesa" : "Me interesa"}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        toggleInterest(book, event.currentTarget)
      }}
    >
      <span className="interest-btn__label" aria-hidden="true">{label}</span>
      {showCount && <span className="interest-btn__count" id={countId}><span aria-hidden="true"> · </span>{countText}</span>}
    </button>
  )
}

export default InterestButton

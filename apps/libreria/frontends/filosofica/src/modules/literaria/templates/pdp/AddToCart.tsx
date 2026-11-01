"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import SaveButton from "../../components/SaveButton"
import OriginTag from "../../components/OriginTag"
import InterestButton from "../../components/InterestButton"
import { toWishBook } from "../../lib/wishlist-store"
import { addToCart } from "@lib/data/cart"
import type { Book } from "../../data/books"
import { bookDelivery } from "../../lib/delivery"
import { fmtCOP } from "../../lib/util"

type Props = { book: Book; countryCode: string }

const AddToCart = ({ book, countryCode }: Props) => {
  const [qty, setQty] = useState(1)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  useEffect(() => {
    if (!added || isPending) return
    const timer = setTimeout(() => setAdded(false), 1600)
    return () => clearTimeout(timer)
  }, [added, isPending])
  // Stable identity: the wishlist buttons register the book and request its count once.
  const wish = useMemo(() => toWishBook(book), [book])
  const delivery = bookDelivery(book, qty)
  const inStock = book.stock > 0
  const canAdd = (inStock || book.allowBackorder) && !!book.variantId

  const handleAdd = () => {
    if (!book.variantId) return
    setError(null)
    setAdded(false)
    startTransition(async () => {
      try {
        await addToCart({ variantId: book.variantId!, quantity: qty, countryCode })
        setAdded(true)
      } catch {
        setError("No se pudo añadir el libro. Intenta de nuevo.")
      }
    })
  }

  return (
    <>
    <div className="pdp__stock" aria-live="polite">
      <span className={`pdp__dot ${delivery.inStock ? "is-in" : "is-out"}`} />
      {delivery.label}
    </div>
    <p className="pdp__delivery" aria-live="polite">{delivery.detail}</p>
    <div className="pdp__actions">
      <div className="qty">
        <button
          type="button"
          onClick={() => { setQty(Math.max(1, qty - 1)); setAdded(false) }}
          data-cursor="–"
          aria-label="Disminuir cantidad"
          disabled={isPending}
        >
          −
        </button>
        <span>{qty}</span>
        <button
          type="button"
          onClick={() => { setQty(Math.min(book.allowBackorder ? 99 : book.stock, qty + 1)); setAdded(false) }}
          data-cursor="+"
          aria-label="Aumentar cantidad"
          disabled={isPending}
        >
          +
        </button>
      </div>
      <button
        type="button"
        className="pdp__add"
        onClick={handleAdd}
        disabled={!canAdd || isPending}
        aria-busy={isPending}
        aria-live="polite"
        data-cursor="Añadir"
      >
        <span>
          {isPending
            ? "Añadiendo…"
            : added
            ? "✓ Añadido a tu bolsa"
            : !book.variantId
            ? "No disponible en línea"
            : `Añadir — ${fmtCOP(book.price * qty)}`}
        </span>
        <span className="arrow">→</span>
      </button>
      {error && (
        <p className="pdp__error" role="alert" style={{ color: "var(--accent)", marginTop: "0.5rem", fontSize: "0.875rem" }}>
          {error}
        </p>
      )}
    </div>
    <div className="pdp__wish">
      <SaveButton book={wish} variant="lg" />
      <OriginTag origin={book.origin} importStage={book.importStage} leadDays={book.leadDays} />
      <InterestButton book={wish} variant="lg" />
    </div>
    </>
  )
}

export default AddToCart

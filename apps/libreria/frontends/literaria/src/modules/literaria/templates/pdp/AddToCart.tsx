"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import ImportPriceReference from "../../components/ImportPriceReference"
import SaveButton from "../../components/SaveButton"
import OriginTag from "../../components/OriginTag"
import InterestButton from "../../components/InterestButton"
import { WISHLIST_MODEL } from "@lib/wishlist-config"
import { toWishBook } from "../../lib/wishlist-store"
import { addToCart } from "@lib/data/cart"
import type { Book } from "../../data/books"
import { bookDelivery } from "../../lib/delivery"
import { fmtCOP } from "../../lib/util"

type Props = { book: Book; countryCode: string }

const AddToCart = ({ book: initialBook, countryCode }: Props) => {
  const [selectedId, setSelectedId] = useState(initialBook.variantId)
  const selected = initialBook.supplyOptions?.find(option => option.variantId === selectedId)
  const book: Book = selected ? { ...initialBook, ...selected, oldPrice: undefined } : initialBook
  const [qty, setQty] = useState(1)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  useEffect(() => {
    if (!added || isPending) return
    // Long enough to read: the nav badge alone is easy to miss.
    const timer = setTimeout(() => setAdded(false), 4000)
    return () => clearTimeout(timer)
  }, [added, isPending])
  // Stable identity: the wishlist buttons register the book and request its count once.
  const wish = useMemo(() => toWishBook(initialBook), [initialBook])
  const delivery = bookDelivery(book, qty)
  const inStock = book.stock > 0
  const canAdd = (inStock || book.allowBackorder) && !!book.variantId && qty > 0 && (book.allowBackorder || qty <= book.stock)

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
    {initialBook.supplyOptions && initialBook.supplyOptions.length > 1 && <fieldset disabled={isPending}>
      <legend>Disponibilidad</legend>
      {initialBook.supplyOptions.map(option => <label key={option.variantId} style={{display:"block", marginBottom:"0.5rem"}}>
        <input type="radio" name={`supply-${initialBook.id}`} value={option.variantId} checked={selectedId === option.variantId}
          onChange={() => { setSelectedId(option.variantId); setQty(1); setAdded(false); setError(null) }} />
        {option.supplyType === "local" ? "Inventario local" : option.supplyOrigin === "import" ? "Celesa · importación" : "Proveedor"}
        {` — ${fmtCOP(option.price)}${!option.stock && !option.allowBackorder ? " · agotado" : ""}`}
      </label>)}
    </fieldset>}
    <div className="pdp__price-row" aria-live="polite"><div>
      {book.oldPrice && <div className="pdp__price-old">{fmtCOP(book.oldPrice)}</div>}
      <div className="pdp__price">{fmtCOP(book.price)}</div>
      <ImportPriceReference book={book} />
      <div className="pdp__price-iva">IVA 0% (libros) · envío gratis &gt; {fmtCOP(150000)}</div>
    </div></div>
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
          onClick={() => { setQty(Math.max(1, Math.min(book.allowBackorder ? 99 : book.stock, qty + 1))); setAdded(false) }}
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
      <OriginTag origin={initialBook.origin} importStage={initialBook.importStage} leadDays={initialBook.leadDays} />
      {/* Model C offers import interest only through the question shown after saving. */}
      {WISHLIST_MODEL === "A" && <InterestButton book={wish} variant="lg" />}
    </div>
    </>
  )
}

export default AddToCart

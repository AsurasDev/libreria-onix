"use client"

import { useState, useTransition } from "react"
import { deleteLineItem, updateLineItem } from "@lib/data/cart"

export const BagItemQty = ({
  lineId,
  quantity,
}: {
  lineId: string
  quantity: number
}) => {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const setQty = (q: number) =>
    startTransition(async () => {
      setError(null)
      try {
        if (q <= 0) await deleteLineItem(lineId)
        else await updateLineItem({ lineId, quantity: q })
      } catch {
        setError("No pudimos actualizar la cantidad. Comprueba la disponibilidad e inténtalo de nuevo.")
      }
    })

  return (
    <div
      className="bag-item__qty"
      style={pending ? { opacity: 0.5 } : undefined}
    >
      <button
        type="button"
        onClick={() => setQty(quantity - 1)}
        disabled={pending}
        aria-label="Restar uno"
        data-cursor="–"
      >
        −
      </button>
      {error && <span role="alert">{error}</span>}
      <span aria-label="Cantidad">{quantity}</span>
      <button
        type="button"
        onClick={() => setQty(quantity + 1)}
        disabled={pending}
        aria-label="Sumar uno"
        data-cursor="+"
      >
        +
      </button>
    </div>
  )
}

export const BagItemRemove = ({ lineId }: { lineId: string }) => {
  const [pending, startTransition] = useTransition()
  return (
    <button
      type="button"
      className="bag-item__remove"
      disabled={pending}
      onClick={() => startTransition(async () => deleteLineItem(lineId))}
      data-cursor="Quitar"
    >
      {pending ? "Quitando…" : "Quitar"}
    </button>
  )
}

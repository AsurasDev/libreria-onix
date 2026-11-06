import type { Book } from "../data/books"

export default function ImportPriceReference({ book }: { book: Book }) {
  const ref = book.originalPriceReference
  if (book.supplyOrigin !== "import" || book.stock > 0 || !book.allowBackorder ||
      !ref || ref.currency !== "EUR" || !Number.isFinite(ref.amount) || ref.amount <= 0 ||
      !Number.isFinite(ref.cop_per_unit) || ref.cop_per_unit <= 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(ref.rate_date)) return null
  const original = new Intl.NumberFormat("es-CO", { style: "currency", currency: ref.currency, currencyDisplay: "code" }).format(ref.amount)
  const rate = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 4 }).format(ref.cop_per_unit)
  const date = ref.rate_date.split("-").reverse().join("/")
  return (
    <div style={{ marginTop: 8, maxWidth: 420 }} data-testid="import-price-reference">
      <div style={{ fontSize: 16 }}>Precio original del libro: {original}</div>
      <p style={{ fontSize: 12, lineHeight: 1.5, marginTop: 4, opacity: 0.75 }}>
        Cambio aplicado: 1 {ref.currency} = {rate} COP · {date}.
        {" "}El precio en pesos incluye los costos de importación.
      </p>
    </div>
  )
}

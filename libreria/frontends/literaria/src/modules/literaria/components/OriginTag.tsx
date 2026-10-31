import type { Book } from "../data/books"
import { LEAD_DAYS } from "../lib/delivery"

type Props = Partial<Pick<Book, "origin" | "importStage" | "leadDays">> & { compact?: boolean }

const days = (n: number) => `${n} ${n === 1 ? "día hábil" : "días hábiles"}`

/** Where the book comes from, with the lead times the store actually quotes. */
export function originLabel({ origin, importStage, leadDays, compact = false }: Props): string | null {
  if (origin === "local") return compact ? "Stock local" : `En stock local · ${days(LEAD_DAYS.localBogota)} en Bogotá`
  if (origin !== "import") return null
  // Arrived, but its local offer is not on sale yet.
  if (importStage === "local") return compact ? "Ya llegó" : "Ya llegó · disponible pronto"
  return compact ? "Importación" : `Importación · ~${days(leadDays && leadDays > 0 ? leadDays : LEAD_DAYS.import)}`
}

const OriginTag = (props: Props) => {
  const label = originLabel(props)
  if (!label) return null
  return (
    <span className={`origin-tag origin-tag--${props.origin}${props.compact ? " origin-tag--compact" : ""}`}>
      <span className="origin-tag__dot" aria-hidden="true" />
      {label}
    </span>
  )
}

export default OriginTag

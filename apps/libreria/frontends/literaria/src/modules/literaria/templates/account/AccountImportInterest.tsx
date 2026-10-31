"use client"

import Link from "next/link"
import { useEffect, useId, useMemo } from "react"
import { INTEREST_COUNT_DISPLAY } from "@lib/wishlist-config"
import OriginTag from "../../components/OriginTag"
import { readers } from "../../components/InterestButton"
import { useWishlist } from "../../lib/wishlist-store"
import { IMPORT_STAGES, stageIndex, type AccountListEntry } from "../../lib/account-lists"
import { ListCover, ListTitle, useListedEntries, wishBookOf } from "./AccountSaved"

const STEPS = [
  "Marcas los libros importados que te gustaría encontrar en stock local.",
  "Con el interés de los lectores decidimos qué traer primero desde Celesa.",
  "Cuando llega, te avisamos por correo y decides si lo compras.",
]

const StageBar = ({ stage }: { stage: AccountListEntry["stage"] }) => {
  const current = stageIndex(stage)
  return (
    <ol className="wl-stage" aria-label={`Etapa: ${IMPORT_STAGES[current].label}`}>
      {IMPORT_STAGES.map((step, i) => (
        <li key={step.stage} className={i < current ? "is-done" : i === current ? "is-current" : ""} aria-current={i === current ? "step" : undefined}>
          <span className="wl-stage__dot" aria-hidden="true" />
          {step.label}
        </li>
      ))}
    </ol>
  )
}

const Row = ({ entry }: { entry: AccountListEntry }) => {
  const { state, countFor, setNotify, toggleInterest, isPending, register } = useWishlist()
  const checkId = useId()
  const book = useMemo(() => wishBookOf(entry), [entry])
  useEffect(() => register(book), [book, register])
  const count = countFor(entry.productId) ?? entry.count
  const notify = state.interest.get(entry.productId) ?? entry.notify

  return (
    <li className="wl-list__item">
      <ListCover entry={entry} />
      <div className="wl-list__body">
        <ListTitle entry={entry} />
        {entry.author && <span className="wl-list__author">{entry.author}</span>}
        <OriginTag origin={entry.origin} importStage={entry.stage} leadDays={entry.leadDays} compact />
        <StageBar stage={entry.stage} />
        {INTEREST_COUNT_DISPLAY !== "never" && count > 0 && (
          <p className="wl-list__count">{readers(count)} {count === 1 ? "interesado" : "interesados"}, contándote.</p>
        )}
        <div className="wl-list__actions">
          <label className="wl-list__check" htmlFor={checkId}>
            <input id={checkId} type="checkbox" checked={notify} onChange={(e) => setNotify(entry.productId, e.target.checked)} />
            Avisarme cuando llegue
          </label>
          <button
            type="button"
            className="wl-list__remove"
            disabled={isPending("interest", entry.productId)}
            onClick={(e) => toggleInterest({ ...book, interestAllowed: true }, e.currentTarget)}
          >
            Quitar mi interés
          </button>
        </div>
      </div>
    </li>
  )
}

type Props = {
  entries: AccountListEntry[]
  prevHref: string | null
  nextHref: string | null
}

/** «Quiero que lo traigan»: the demand signal the reader gave. Not a purchase or a reservation. */
export function AccountImportInterest({ entries, prevHref, nextHref }: Props) {
  const { state } = useWishlist()
  const visible = useListedEntries(entries, "interest")

  return (
    <section className="wl-list" aria-labelledby="wl-interest-title">
      <h2 id="wl-interest-title" className="wl-list__heading">Quiero que lo traigan · {state.interest.size}</h2>
      <p className="wl-list__intro">
        Los libros importados que te gustaría encontrar en stock local. Tu interés nos ayuda a decidir qué traer: no es una compra ni una reserva.
      </p>
      <ol className="wl-steps">
        {STEPS.map((step, i) => <li key={i}><span className="wl-steps__num">{String(i + 1).padStart(2, "0")}</span>{step}</li>)}
      </ol>
      {!visible.length ? (
        <div className="account-empty">
          <p>Aún no has marcado libros. En la ficha de un libro importado, toca «Me interesa que lo traigan».</p>
          <Link href="/coleccion/todos">Explorar el catálogo →</Link>
        </div>
      ) : (
        <ul className="wl-list__items">
          {visible.map(entry => <Row key={entry.productId} entry={entry} />)}
        </ul>
      )}
      {(prevHref || nextHref) && (
        <nav className="wl-list__pages" aria-label="Páginas de la lista">
          {prevHref && <Link href={prevHref}>← Anterior</Link>}
          {nextHref && <Link href={nextHref}>Siguiente →</Link>}
        </nav>
      )}
    </section>
  )
}

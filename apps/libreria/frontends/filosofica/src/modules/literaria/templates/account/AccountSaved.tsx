"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import { addToCart } from "@lib/data/cart"
import SaveButton from "../../components/SaveButton"
import OriginTag from "../../components/OriginTag"
import InterestButton from "../../components/InterestButton"
import { useWishlist, type WishBook } from "../../lib/wishlist-store"
import type { AccountListEntry } from "../../lib/account-lists"
import { fmtCOP } from "../../lib/util"

export const wishBookOf = (entry: AccountListEntry): WishBook => ({
  id: entry.productId, title: entry.title, author: entry.author, coverUrl: entry.coverUrl,
  color: entry.color, fg: entry.fg, origin: entry.origin, importStage: entry.stage, interestAllowed: entry.interestAllowed,
})

export const ListCover = ({ entry }: { entry: AccountListEntry }) => (
  <div className="wl-list__cover" style={{ background: entry.color, color: entry.fg }} aria-hidden="true">
    {entry.coverUrl
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={entry.coverUrl} alt="" loading="lazy" />
      : <span>{entry.title}</span>}
  </div>
)

export const ListTitle = ({ entry }: { entry: AccountListEntry }) => entry.href
  ? <Link href={entry.href} className="wl-list__title" data-cursor="Ver libro">{entry.title}</Link>
  : <span className="wl-list__title">{entry.title}</span>

const AddLocal = ({ variantId, countryCode }: { variantId: string; countryCode: string }) => {
  const [isPending, startTransition] = useTransition()
  const [state, setState] = useState<"idle" | "added" | "error">("idle")
  return (
    <>
      <button
        type="button"
        className="wl-list__add"
        disabled={isPending}
        aria-busy={isPending}
        data-cursor="Añadir"
        onClick={() => startTransition(async () => {
          try {
            await addToCart({ variantId, quantity: 1, countryCode })
            setState("added")
          } catch {
            setState("error")
          }
        })}
      >
        {isPending ? "Añadiendo…" : state === "added" ? "✓ En tu bolsa" : "Añadir a la bolsa"}
      </button>
      {state === "error" && <p className="wl-list__error" role="alert">No se pudo añadir el libro. Intenta de nuevo.</p>}
    </>
  )
}

const SavedRow = ({ entry, countryCode }: { entry: AccountListEntry; countryCode: string }) => {
  // One stable book per entry, so its buttons' effects do not re-run on every render.
  const book = useMemo(() => wishBookOf(entry), [entry])
  return (
    <li className="wl-list__item">
      <ListCover entry={entry} />
      <div className="wl-list__body">
        <ListTitle entry={entry} />
        {entry.author && <span className="wl-list__author">{entry.author}</span>}
        <div className="wl-list__meta">
          {entry.price !== null && <span className="wl-list__price">{fmtCOP(entry.price)}</span>}
          <OriginTag origin={entry.origin} importStage={entry.stage} leadDays={entry.leadDays} compact />
        </div>
        <div className="wl-list__actions">
          {entry.localVariantId && <AddLocal variantId={entry.localVariantId} countryCode={countryCode} />}
          <InterestButton book={book} variant="row" />
        </div>
      </div>
      <SaveButton book={book} variant="row" />
    </li>
  )
}

/**
 * Until the provider has seeded a page's entries (only needed when the reader's
 * ids could not be read), the server's list is shown as it came.
 */
export function useListedEntries(entries: AccountListEntry[], list: "saved" | "interest") {
  const { state, seed, isSaved, isInterested } = useWishlist()
  const seeded = useRef(false)
  useEffect(() => {
    seed(list === "saved"
      ? { saved: entries.map(entry => entry.productId) }
      : { interest: entries.map(entry => ({ product_id: entry.productId, notify: entry.notify })) })
    seeded.current = true
  }, [entries, list, seed])
  const has = list === "saved" ? isSaved : isInterested
  return !state.known && !seeded.current ? entries : entries.filter(entry => has(entry.productId))
}

type Props = {
  entries: AccountListEntry[]
  countryCode: string
  prevHref: string | null
  nextHref: string | null
}

/** «Guardados»: the reader's personal list. A removed book leaves it at once. */
export function AccountSaved({ entries, countryCode, prevHref, nextHref }: Props) {
  const { state } = useWishlist()
  const visible = useListedEntries(entries, "saved")

  return (
    <section className="wl-list" aria-labelledby="wl-saved-title">
      <h2 id="wl-saved-title" className="wl-list__heading">Guardados · {state.saved.size}</h2>
      <p className="wl-list__intro">
        Los libros que marcaste con ♡ para leer después. Es tu lista personal: no cuenta como interés de importación.
      </p>
      {!visible.length ? (
        <div className="account-empty">
          <p>Aún no has guardado libros. Toca ♡ en cualquier libro para tenerlo a mano.</p>
          <Link href="/coleccion/todos">Explorar el catálogo →</Link>
        </div>
      ) : (
        <ul className="wl-list__items">
          {visible.map(entry => <SavedRow key={entry.productId} entry={entry} countryCode={countryCode} />)}
        </ul>
      )}
      {(prevHref || nextHref) && (
        <nav className="wl-list__pages" aria-label="Páginas de guardados">
          {prevHref && <Link href={prevHref}>← Anterior</Link>}
          {nextHref && <Link href={nextHref}>Siguiente →</Link>}
        </nav>
      )}
    </section>
  )
}

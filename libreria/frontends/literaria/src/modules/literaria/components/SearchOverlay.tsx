"use client"

import FrequentSearches, { recordSearch } from "./FrequentSearches"

import CoverArtwork from "./CoverArtwork"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import type { Author, Book, Publisher } from "../data/books"
import { fmtCOP, isbnScore, norm } from "../lib/util"
import { useModal } from "../lib/use-modal"
import { toWishBook } from "../lib/wishlist-store"
import SaveButton from "./SaveButton"

const SEARCH_HINTS = [
  "un autor…",
  "el nombre de un libro…",
  "una ciudad…",
  "un país imaginado…",
  "un planeta…",
  "una palabra suelta…",
  "el año en que naciste…",
  "una editorial pequeña…",
  "lo que sea.",
]



type Props = {
  open: boolean
  onClose: () => void
  initialQuery?: string
}

const SearchOverlay = ({
  open,
  onClose,
  initialQuery = "",
}: Props) => {
  const [data, setData] = useState<{books: Book[]; authors: Author[]; publishers: Publisher[]} | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/catalog-search", {signal: controller.signal})
      .then(response => { if (!response.ok) throw new Error("search"); return response.json() })
      .then(setData)
      .catch(error => { if (error.name !== "AbortError") setFailed(true) })
    return () => controller.abort()
  }, [])
  const { books = [], authors = [], publishers = [] } = data ?? {}
  const { countryCode } = useParams<{ countryCode: string }>()
  const cc = countryCode || "co"
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const [q, setQ] = useState(initialQuery)
  const [hintIdx, setHintIdx] = useState(0)

  // Sync query when overlay opens with a seed
  useEffect(() => {
    if (open) setQ(initialQuery || "")
  }, [open, initialQuery])

  // Rotate hints when no query
  useEffect(() => {
    if (!open || q) return
    const id = setInterval(
      () => setHintIdx((n) => (n + 1) % SEARCH_HINTS.length),
      2200
    )
    return () => clearInterval(id)
  }, [open, q])

  // Modal behaviour: inert background, scroll lock, Tab trap, Esc, focus return.
  useModal(dialogRef, onClose)

  // Initial focus goes to the search field.
  useEffect(() => {
    if (!open) return
    const id = setTimeout(() => inputRef.current?.focus(), 50)
    return () => clearTimeout(id)
  }, [open])

  const term = norm(q.trim())

  // Live search results
  const bookResults = useMemo(() => {
    if (!term) return []
    return books.filter((b) =>
      norm(b.title).includes(term) ||
      isbnScore(b.isbn, q) > 0 ||
      norm(b.isbn).includes(term) ||
      norm(b.author).includes(term) ||
      norm(b.publisher).includes(term) ||
      norm(b.genre).includes(term)
    ).slice(0, 8)
  }, [books, term, q])

  const authorResults = useMemo(() => {
    if (!term) return []
    return authors.filter((a) => norm(a.name).includes(term)).slice(0, 3)
  }, [authors, term])

  const publisherResults = useMemo(() => {
    if (!term) return []
    return publishers.filter((p) => norm(p.name).includes(term)).slice(0, 3)
  }, [publishers, term])

  const totalMatches = bookResults.length + authorResults.length + publisherResults.length

  const go = (value?: string) => {
    const v = (value ?? q).trim()
    if (!v) return
    router.push(`/busqueda?q=${encodeURIComponent(v)}`)
    onClose()
  }

  const selectResult = () => { recordSearch(q); onClose() }

  if (!open) return null

  return (
    <div
      className="search"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Buscar en el catálogo"
      tabIndex={-1}
      onClick={onClose}
    >
      <div className="search__inner" onClick={(e) => e.stopPropagation()}>

        {/* Search header — footer-find vocabulary */}
        <div className="footer-find footer-find--overlay">
          <div className="footer-find__eyebrow">
            <span className="footer-find__eyebrow-mark">↘</span>
            <span>Buscador · nuestro catálogo</span>
            <span className="footer-find__eyebrow-spacer" aria-hidden="true" />
            <button
              type="button"
              className="footer-find__close"
              onClick={onClose}
              aria-label="Cerrar buscador"
              data-cursor="Cerrar"
            >
              Esc · Cerrar
            </button>
          </div>

          <form
            className="footer-find__form"
            onSubmit={(e) => { e.preventDefault(); go() }}
          >
            <span className="footer-find__icon" aria-hidden="true">⌕</span>
            <div className="footer-find__inputwrap">
              <input
                ref={inputRef}
                className="footer-find__input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder=" "
                autoComplete="off"
                aria-label="Busca lo que quieras"
              />
              {!q && (
                <span className="footer-find__ghost" key={hintIdx} aria-hidden="true">
                  <em>{SEARCH_HINTS[hintIdx]}</em>
                </span>
              )}
            </div>
            {q ? (
              <button
                type="button"
                className="footer-find__go"
                onClick={() => { setQ(""); inputRef.current?.focus() }}
                aria-label="Limpiar búsqueda"
                data-cursor="Limpiar"
              >
                Limpiar<span className="dot">.</span>
              </button>
            ) : null}
          </form>

          {!term && (
            <FrequentSearches onSearch={go} />
          )}
        </div>

        {/* Live results */}
        {term && (
          <div className="search__results">
            {authorResults.length > 0 && (
              <div className="search__group">
                <div className="search__group-label">Autores</div>
                {authorResults.map((a) => (
                  <Link
                    key={a.slug}
                    href={`/autor/${a.slug}`}
                    className="search__item search__item--pub"
                    onClick={selectResult}
                  >
                    <span className="search__item-kind">A</span>
                    <span className="search__item-body">
                      <span className="search__item-title">{a.name}</span>
                      <span className="search__item-meta">
                        {[a.country, a.born ? `${a.born}${a.died ? `—${a.died}` : ""}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {publisherResults.length > 0 && (
              <div className="search__group">
                <div className="search__group-label">Editoriales</div>
                {publisherResults.map((p) => (
                  <Link
                    key={p.slug}
                    href={`/editorial/${p.slug}`}
                    className="search__item search__item--pub"
                    onClick={selectResult}
                  >
                    <span className="search__item-kind">E</span>
                    <span className="search__item-body">
                      <span className="search__item-title">{p.name}</span>
                      {p.city ? <span className="search__item-meta">{p.city}</span> : null}
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {bookResults.length > 0 && (
              <div className="search__group">
                <div className="search__group-label">Libros — {bookResults.length}</div>
                {bookResults.map((b) => (
                  // An <article> with a stretched link: the save button cannot live inside an <a>.
                  <article key={b.slug} className="search__item search__item--book">
                    <span
                      className="search__item-cover"
                      style={{ background: b.color, color: b.fg }}
                      aria-hidden="true"
                    >
        <CoverArtwork book={b}>
                      <span>{b.title.split(" ").slice(0, 2).join(" ")}</span>
        </CoverArtwork>
                    </span>
                    <span className="search__item-body">
                      <Link
                        href={`/producto/${b.slug}`}
                        className="search__item-title search__item-link"
                        onClick={selectResult}
                      >
                        {b.title}
                      </Link>
                      <span className="search__item-meta">
                        {[b.author, b.year || null, b.genre].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="search__item-price">{fmtCOP(b.price)}</span>
                    <span className="search__item-wish">
                      <SaveButton book={toWishBook(b)} variant="row" />
                    </span>
                  </article>
                ))}
              </div>
            )}

            {!data && <p role="status">{failed ? "No pudimos cargar las sugerencias. Pulsa Enter para buscar." : "Cargando sugerencias…"}</p>}
            {data && totalMatches === 0 && (
              <div className="search__empty">
                <em>Sin coincidencias.</em> Probá con otro término.
              </div>
            )}

            {totalMatches > 0 && (
              <button
                type="button"
                className="search__all"
                onClick={() => go()}
              >
                Ver todos los resultados para <em>&ldquo;{q}&rdquo;</em>
                <span aria-hidden="true"> →</span>
              </button>
            )}
          </div>
        )}

        <div className="search__foot">
          <span>↵ Ver resultados</span>
          <span>Esc Cerrar</span>
        </div>
      </div>
    </div>
  )
}

export default SearchOverlay
